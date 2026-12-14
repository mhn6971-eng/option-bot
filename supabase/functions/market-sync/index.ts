// Read-only market snapshots for signed-in app users; only an ACL manager may publish relay data.
import { z } from 'zod';

const access = z.object({
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  role: z.enum(['member', 'manager', 'accountant']),
  account: z.string().regex(/^[A-Za-z0-9_-]{1,60}$/),
  accounts: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,60}$/)).optional(),
});
const acl = z.array(access).parse(JSON.parse(Deno.env.get('OPTION_SYNC_ACL') || '[]'));
const origins = (Deno.env.get('OPTION_ALLOWED_ORIGINS') || '')
  .split(',')
  .map(value => value.trim())
  .filter(Boolean);
const base = Deno.env.get('SUPABASE_URL') || '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const channelSchema = z.enum(['tse-watch', 'tse-history']);
const writeSchema = z
  .object({
    channel: channelSchema,
    payload: z.unknown().refine(value => value !== null && typeof value === 'object'),
    source: z.string().trim().min(1).max(120),
    capturedAt: z.number().int().positive().safe(),
  })
  .strict();
const dbHeaders = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

async function digest(value: string) {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(raw), byte => byte.toString(16).padStart(2, '0')).join('');
}
function constantTimeEqual(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < 64; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

Deno.serve(async req => {
  const origin = req.headers.get('origin') ?? '';
  if (origin && !origins.includes(origin)) return new Response(null, { status: 403 });
  const headers = {
    ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'apikey,x-sync-token,content-type',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });

  try {
    if (!base || !serviceKey) return reply({ error: 'server configuration' }, 503);
    const token = req.headers.get('x-sync-token') ?? '';
    if (token.length < 24 || token.length > 256 || !req.headers.get('apikey'))
      return reply({ error: 'unauthorized' }, 401);
    const tokenHash = await digest(token);
    const user = acl.find(candidate => constantTimeEqual(candidate.digest, tokenHash));
    if (!user) return reply({ error: 'unauthorized' }, 401);

    const url = new URL(req.url);
    if (req.method === 'GET') {
      const requested = url.searchParams.get('channel') ?? 'all';
      if (requested !== 'all' && !channelSchema.safeParse(requested).success)
        return reply({ error: 'invalid channel' }, 400);
      const query = new URLSearchParams({
        select: 'channel,payload,source,captured_at,updated_at',
        order: 'channel.asc',
      });
      if (requested !== 'all') query.set('channel', `eq.${requested}`);
      const response = await fetch(`${base}/rest/v1/option_bot_market_snapshots?${query}`, {
        headers: dbHeaders,
        signal: AbortSignal.timeout(9000),
      });
      if (!response.ok) return reply({ error: 'database read failed' }, 502);
      const snapshots = await response.json();
      return reply({ snapshots: Array.isArray(snapshots) ? snapshots : [] });
    }

    if (req.method !== 'POST') return reply({ error: 'method not allowed' }, 405);
    if (user.role !== 'manager') return reply({ error: 'manager role required' }, 403);
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > 5_000_000) return reply({ error: 'payload too large' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply({ error: 'invalid JSON' }, 400);
    }
    const parsed = writeSchema.safeParse(body);
    if (!parsed.success) return reply({ error: 'invalid snapshot' }, 400);
    const snapshot = parsed.data;
    const response = await fetch(
      `${base}/rest/v1/option_bot_market_snapshots?on_conflict=channel`,
      {
        method: 'POST',
        headers: { ...dbHeaders, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          channel: snapshot.channel,
          payload: snapshot.payload,
          source: snapshot.source,
          captured_at: snapshot.capturedAt,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(9000),
      },
    );
    if (!response.ok) return reply({ error: 'database write failed' }, 502);
    return reply({ ok: true });
  } catch {
    return reply({ error: 'unavailable' }, 503);
  }
});
