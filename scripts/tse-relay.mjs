// Lightweight local relay + optional Supabase Cloud pusher for Iran TSE (TSETMC) public option feeds.
// Run on an Iranian PC or VPS:
//   Local relay only:         node scripts/tse-relay.mjs
//   Local + Supabase Cloud:   node scripts/tse-relay.mjs --push-cloud
// Only allows an explicit allowlist of read-only TSETMC endpoints — never accepts open URLs.
import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const PORT = Number(process.env.TSE_RELAY_PORT || 8787);
const HOST = process.env.TSE_RELAY_HOST || '127.0.0.1';
const UPSTREAM = 'https://cdn.tsetmc.com';
const CACHE_TTL_MS = 3000;
const TIMEOUT_MS = 12000;
const PUSH_CLOUD = process.argv.includes('--push-cloud');
const PUSH_ONCE = process.argv.includes('--once');
const SYNC_INTERVAL_MS = Math.max(15000, Number(process.env.SYNC_INTERVAL_SEC || 30) * 1000);

const BASE_ASSETS = {
  AHROM: '17914401175772326',
  FOLD: '46348559193224090',
  FMLI: '35425587644337450',
  KHODRO: '65883838195688438',
  SHASTA: '2400322364771558',
  AYAR: '24921276268356994',
};

const ALLOWED_ORIGINS = new Set([
  'https://mhn6971-eng.github.io',
  'http://localhost:4173',
  'http://localhost:8081',
  'http://127.0.0.1:4173',
  'http://127.0.0.1:8081',
]);

const ALLOWLIST = [
  /^\/api\/Instrument\/GetInstrumentOptionMarketWatch\/[012]$/,
  /^\/api\/Instrument\/GetInstrumentInfo\/\d{5,20}$/,
  /^\/api\/ClosingPrice\/GetClosingPriceDailyList\/\d{5,20}\/\d{1,4}$/,
  /^\/api\/ClosingPrice\/GetClosingPriceInfo\/\d{5,20}$/,
  /^\/api\/ClosingPrice\/GetMarketWatch(\?.*)?$/,
  // Read-only endpoints used by the local expert bot (scripts/bot.ts) when BOT_TSETMC_BASE
  // points at this relay instead of cdn.tsetmc.com directly.
  /^\/api\/Instrument\/GetInstrumentSearch\/[^/]+$/,
  /^\/api\/Instrument\/GetInstrumentIdentity\/\d{5,20}$/,
  /^\/api\/ClosingPrice\/GetPriceAdjustList\/\d{5,20}$/,
  /^\/api\/ClientType\/GetClientType\/\d{5,20}\/\d+\/\d+$/,
  /^\/api\/ClientType\/GetClientTypeHistory\/\d{5,20}\/\d{8}$/,
  /^\/api\/Msg\/GetMsgByInsCode\/\d{5,20}$/,
  /^\/api\/Codal\/GetPreparedDataByInsCode\/\d+\/\d{5,20}$/,
];

const TSE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  Referer: 'https://tsetmc.com/',
  Origin: 'https://tsetmc.com',
};

const cache = new Map();

function loadCloudConfig() {
  const file = path.resolve(process.cwd(), '.tse-cloud.local.json');
  let disk = {};
  if (existsSync(file)) {
    try {
      disk = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      disk = {};
    }
  }
  return {
    url: (process.env.OPTION_CLOUD_URL || disk.url || 'https://nkcwstdzmtczmnumxhlx.supabase.co').replace(
      /\/+$/,
      '',
    ),
    key: process.env.OPTION_CLOUD_KEY || disk.key || 'sb_publishable_usAaViATxlPzEoEe00UEXA_76AfLWWa',
    token: (process.env.OPTION_SYNC_TOKEN || disk.token || '').trim(),
  };
}

async function fetchTseJson(endpoint) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${UPSTREAM}${endpoint}`, {
      method: 'GET',
      headers: TSE_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`TSETMC HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function pushSnapshot(cfg, channel, payload) {
  const res = await fetch(`${cfg.url}/functions/v1/market-sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: cfg.key,
      'x-sync-token': cfg.token,
    },
    body: JSON.stringify({
      channel,
      payload,
      source: 'iran-pc-relay',
      capturedAt: Date.now(),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Cloud sync HTTP ${res.status}`);
  return await res.json();
}

let lastHistoryPush = 0;

async function syncOnceToCloud(cfg) {
  const [tse, ifb] = await Promise.allSettled([
    fetchTseJson('/api/Instrument/GetInstrumentOptionMarketWatch/1'),
    fetchTseJson('/api/Instrument/GetInstrumentOptionMarketWatch/2'),
  ]);
  const combined = [];
  for (const r of [tse, ifb]) {
    if (r.status === 'fulfilled' && r.value) {
      const list = Array.isArray(r.value)
        ? r.value
        : Array.isArray(r.value.instrumentOptMarketWatch)
          ? r.value.instrumentOptMarketWatch
          : [];
      combined.push(...list);
    }
  }
  if (!combined.length) {
    console.warn(`[cloud-sync] No option contracts fetched from TSETMC at ${new Date().toISOString()}`);
    return;
  }
  await pushSnapshot(cfg, 'tse-watch', { instrumentOptMarketWatch: combined });
  console.log(
    `[cloud-sync] Pushed ${combined.length} Iran TSE option rows to Supabase (${new Date().toLocaleTimeString('fa-IR')})`,
  );

  // Sync daily histories every 5 minutes
  if (Date.now() - lastHistoryPush > 300000) {
    const histories = {};
    for (const [asset, insCode] of Object.entries(BASE_ASSETS)) {
      try {
        histories[asset] = await fetchTseJson(`/api/ClosingPrice/GetClosingPriceDailyList/${insCode}/0`);
      } catch {
        // skip single failure
      }
    }
    if (Object.keys(histories).length > 0) {
      await pushSnapshot(cfg, 'tse-history', histories);
      lastHistoryPush = Date.now();
      console.log(
        `[cloud-sync] Pushed daily histories (${Object.keys(histories).length} assets) to Supabase`,
      );
    }
  }
}

function corsHeaders(req) {
  const origin = req.headers.origin || '';
  const allow =
    ALLOWED_ORIGINS.has(origin) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
      ? origin
      : 'https://mhn6971-eng.github.io';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Allow-Private-Network': 'true',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
}

const server = http.createServer(async (req, res) => {
  const headers = corsHeaders(req);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, headers);
    res.end();
    return;
  }
  if (req.method !== 'GET' || !req.url) {
    res.writeHead(405, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }

  if (req.url === '/health') {
    res.writeHead(200, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'option-bot-tse-relay',
        upstream: UPSTREAM,
        pushCloud: PUSH_CLOUD,
        at: Date.now(),
      }),
    );
    return;
  }

  if (!ALLOWLIST.some(pattern => pattern.test(req.url))) {
    res.writeHead(403, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Endpoint not in read-only TSETMC allowlist' }));
    return;
  }

  const cached = cache.get(req.url);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    res.writeHead(200, {
      ...headers,
      'Content-Type': 'application/json; charset=utf-8',
      'X-Cache': 'HIT',
    });
    res.end(cached.body);
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const upstreamRes = await fetch(`${UPSTREAM}${req.url}`, {
      method: 'GET',
      headers: TSE_HEADERS,
      signal: controller.signal,
    });

    const body = await upstreamRes.text();
    if (!upstreamRes.ok) {
      res.writeHead(upstreamRes.status, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, status: upstreamRes.status, error: 'Upstream TSETMC error' }));
      return;
    }

    cache.set(req.url, { at: Date.now(), body });
    if (cache.size > 60) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }

    res.writeHead(200, {
      ...headers,
      'Content-Type': 'application/json; charset=utf-8',
      'X-Cache': 'MISS',
    });
    res.end(body);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upstream fetch failed';
    res.writeHead(502, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: message }));
  } finally {
    clearTimeout(timer);
  }
});

if (PUSH_ONCE) {
  const cfg = loadCloudConfig();
  if (!cfg.token) {
    console.error('Missing OPTION_SYNC_TOKEN (set env var or .tse-cloud.local.json).');
    process.exit(1);
  }
  syncOnceToCloud(cfg)
    .then(() => process.exit(0))
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
} else {
  server.listen(PORT, HOST, () => {
    console.log(`Option Bot TSE Relay listening on http://${HOST}:${PORT}`);
    console.log('Allowed web origins: https://mhn6971-eng.github.io and http://localhost:*');
    if (PUSH_CLOUD) {
      const cfg = loadCloudConfig();
      if (!cfg.token) {
        console.warn(
          '[cloud-sync] Warning: OPTION_SYNC_TOKEN not set; create .tse-cloud.local.json or set OPTION_SYNC_TOKEN to push live TSETMC data to Supabase.',
        );
      } else {
        console.log(
          `[cloud-sync] Enabled -> pushing TSETMC snapshots to ${cfg.url} every ${SYNC_INTERVAL_MS / 1000}s`,
        );
        const tick = () => syncOnceToCloud(cfg).catch(e => console.warn('[cloud-sync]', e.message));
        void tick();
        setInterval(tick, SYNC_INTERVAL_MS);
      }
    }
    console.log('Press Ctrl+C to stop.');
  });
}
