import { analyzeTseOption, defaultTsePricing, parseTseOptionWatch } from '../domain/tse';
import type { TseOptionContract } from '../domain/tse';
import { assets, assetSymbols, assetTseCodes } from '../domain/types';
import type { Asset, Bar, Board, Book, Contract, Histories, Range, Ticker } from '../domain/types';
import { cloudMarketGet } from './cloud';
import type { Credentials } from './cloud';

export const DEFAULT_TSE_RELAY = 'http://localhost:8787';
export const TSETMC_DIRECT_BASE = 'https://cdn.tsetmc.com';

const RELAY_STORAGE_KEY = 'option-bot.v1.tse-relay';
const TIMEOUT_MS = 13000;

export const ranges: Record<Range, { label: string; days: number }> = {
  '1w': { label: '۱ هفته', days: 10 },
  '1m': { label: '۱ ماه', days: 35 },
  '3m': { label: '۳ ماه', days: 95 },
  '6m': { label: '۶ ماه', days: 190 },
  '1y': { label: '۱ سال', days: 370 },
};

export type TseConnectionMode = 'relay' | 'direct';

export interface TseFeedConfig {
  mode: TseConnectionMode;
  relayUrl: string;
}

export function loadTseConfig(): TseFeedConfig {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(RELAY_STORAGE_KEY) : null;
    if (!raw) return { mode: 'relay', relayUrl: DEFAULT_TSE_RELAY };
    const parsed = JSON.parse(raw) as Partial<TseFeedConfig>;
    return {
      mode: parsed.mode === 'direct' ? 'direct' : 'relay',
      relayUrl:
        typeof parsed.relayUrl === 'string' && parsed.relayUrl.trim()
          ? parsed.relayUrl.trim().replace(/\/+$/, '')
          : DEFAULT_TSE_RELAY,
    };
  } catch {
    return { mode: 'relay', relayUrl: DEFAULT_TSE_RELAY };
  }
}

export function saveTseConfig(cfg: TseFeedConfig) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      RELAY_STORAGE_KEY,
      JSON.stringify({
        mode: cfg.mode,
        relayUrl: cfg.relayUrl.trim().replace(/\/+$/, '') || DEFAULT_TSE_RELAY,
      }),
    );
  } catch {
    // ignore storage quota / private mode errors
  }
}

export function validateRelayUrl(raw: string): string | null {
  const clean = raw.trim().replace(/\/+$/, '');
  if (!clean) return 'نشانی رلهٔ بورس ایران را وارد کنید.';
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    return 'نشانی رله معتبر نیست (مثلاً http://localhost:8787 یا https://relay.example.com).';
  }
  const isLocal =
    parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
    return 'برای نشانی غیرمحلی فقط HTTPS مجاز است؛ برای سیستم شخصی http://localhost:8787 قابل استفاده است.';
  }
  return null;
}

function resolveBase(config: TseFeedConfig) {
  const base =
    config.mode === 'direct'
      ? TSETMC_DIRECT_BASE
      : config.relayUrl.trim().replace(/\/+$/, '') || DEFAULT_TSE_RELAY;
  if (config.mode === 'relay') {
    const validation = validateRelayUrl(base);
    if (validation) throw new Error(validation);
  }
  return base;
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`پاسخ سرویس بورس با کد ${res.status} برگردانده شد.`);
    }
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error('پاسخ دریافتی JSON معتبر نبود (ممکن است دسترسی به TSETMC محدود شده باشد).');
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('پاسخ‌دهی TSETMC بیش از حد طول کشید (Timeout).');
    }
    if (err instanceof Error) throw err;
    throw new Error('خطای ناشناخته در ارتباط با منبع دادهٔ بورس ایران.');
  } finally {
    clearTimeout(timer);
  }
}

export interface TseWatchSnapshot {
  contracts: TseOptionContract[];
  at: number;
  source: string;
  flows: Array<{ flow: 1 | 2; count: number; error?: string }>;
}

/**
 * Fetches live Iran TSE + IFB option chains from TSETMC (via local/Iranian relay or direct).
 * Never returns invented or synthetic prices.
 */
export async function fetchTseOptionWatch(
  config: TseFeedConfig = loadTseConfig(),
  flows: (1 | 2)[] = [1, 2],
): Promise<TseWatchSnapshot> {
  const base = resolveBase(config);
  const settled = await Promise.allSettled(
    flows.map(async flow => {
      const url = `${base}/api/Instrument/GetInstrumentOptionMarketWatch/${flow}`;
      const json = await fetchJson(url);
      return parseTseOptionWatch(json, Date.now(), flow);
    }),
  );

  const contracts: TseOptionContract[] = [];
  const flowResults = settled.map((item, index) => {
    const flow = flows[index];
    if (item.status === 'rejected') {
      const error = item.reason instanceof Error ? item.reason.message : 'خطای ارتباط';
      return { flow, count: 0, error };
    }
    contracts.push(...item.value);
    return item.value.length > 0
      ? { flow, count: item.value.length }
      : { flow, count: 0, error: 'پاسخ رسید، اما قرارداد قابل‌خواندن نداشت.' };
  });

  if (contracts.length === 0) {
    const detail = flowResults.find(result => result.error)?.error ?? 'هیچ قراردادی دریافت نشد.';
    if (config.mode === 'relay') {
      throw new Error(
        `اتصال به رلهٔ بورس ایران (${base}) برقرار نشد. دستور node scripts/tse-relay.mjs را روی سیستم خودتان در ایران اجرا کنید. (${detail})`,
      );
    }
    throw new Error(
      `دریافت مستقیم از TSETMC ناموفق بود (محدودیت CORS یا آی‌پی خارج از ایران). از حالت «رلهٔ محلی ایران» استفاده کنید. (${detail})`,
    );
  }

  // Stamp receipt time only after every request has settled; TSETMC payloads do not expose a
  // trustworthy per-quote timestamp, so this is transport freshness, not exchange-event time.
  const receivedAt = Date.now();
  for (const contract of contracts) contract.at = receivedAt;
  return {
    contracts,
    at: receivedAt,
    source: config.mode === 'relay' ? `رلهٔ بورس (${base})` : 'TSETMC مستقیم',
    flows: flowResults,
  };
}

export function emptyTseBoard(at = 0): Board {
  const tickers = Object.fromEntries(
    assets.map(asset => [
      asset,
      { asset, at, price: 0, change: null, high: null, low: null, volume: 0 } satisfies Ticker,
    ]),
  ) as Record<Asset, Ticker>;
  return { at, tickers, contracts: [] };
}

const normalizeFa = (s: string) =>
  s
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function matchAsset(underlyingSymbol: string, underlyingInsCode?: string): Asset | null {
  if (underlyingInsCode) {
    for (const a of assets) {
      if (assetTseCodes[a] === underlyingInsCode) return a;
    }
  }
  const norm = normalizeFa(underlyingSymbol);
  for (const a of assets) {
    const sym = normalizeFa(assetSymbols[a]);
    if (norm === sym || norm.includes(sym)) return a;
  }
  return null;
}

function parseExpiryMs(expiryDate: string, daysToExpiry: number, now: number): number {
  if (/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
    const parsed = Date.parse(`${expiryDate}T09:00:00Z`);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return now + Math.max(1, daysToExpiry) * 86400000;
}

export function buildBoardFromTseContracts(raw: TseOptionContract[], now = Date.now()): Board {
  const board = emptyTseBoard(now);
  const contracts: Contract[] = [];
  const volumeByAsset: Record<Asset, number> = {
    AHROM: 0,
    FOLD: 0,
    FMLI: 0,
    KHODRO: 0,
    SHASTA: 0,
    AYAR: 0,
  };

  for (const item of raw) {
    const asset = matchAsset(item.underlyingSymbol, item.underlyingInsCode);
    if (!asset) continue;

    volumeByAsset[asset] += item.volume;
    const spot = item.underlyingPrice > 0 ? item.underlyingPrice : item.underlyingClose;
    const prev = item.underlyingClose > 0 ? item.underlyingClose : spot;
    if (spot > 0 && board.tickers[asset].price === 0) {
      board.tickers[asset] = {
        asset,
        at: now,
        price: spot,
        change: prev > 0 ? ((spot - prev) / prev) * 100 : null,
        high: null,
        low: null,
        volume: 0,
      };
    }

    const an = analyzeTseOption(item, defaultTsePricing);
    contracts.push({
      symbol: item.symbol,
      asset,
      kind: item.kind,
      strike: item.strike,
      expiry: parseExpiryMs(item.expiryDate, item.daysToExpiry, now),
      at: item.at || now,
      lot: item.contractSize,
      lotVerified: item.contractSizeVerified,
      bid: item.bid > 0 ? item.bid : null,
      bidQty: item.bidQty,
      ask: item.ask > 0 ? item.ask : null,
      askQty: item.askQty,
      mark: item.last > 0 ? item.last : item.close > 0 ? item.close : null,
      iv: an.ivPct,
      volume: item.volume,
      interest: item.openInterest,
      insCode: item.insCode,
    });
  }

  for (const a of assets) board.tickers[a].volume = volumeByAsset[a];
  board.contracts = contracts;
  return board;
}

export async function readBoard(config: TseFeedConfig = loadTseConfig()): Promise<{
  board: Board;
  raw: TseOptionContract[];
  source: string;
}> {
  const snap = await fetchTseOptionWatch(config);
  const failedFlows = snap.flows.filter(flow => flow.error);
  if (failedFlows.length > 0) {
    throw new Error(
      `دریافت تابلوی کامل بورس ناموفق بود؛ جریان‌های ${failedFlows.map(f => f.flow).join('، ')} ناقص‌اند. سفارش آزمایشی تا دریافت کامل داده متوقف است.`,
    );
  }
  return {
    board: buildBoardFromTseContracts(snap.contracts, snap.at),
    raw: snap.contracts,
    source: snap.source,
  };
}

/**
 * Validates and converts TSETMC `GetClosingPriceDailyList` rows into OHLCV bars.
 * Rejects malformed, negative-volume, or impossible OHLC bars (fail-closed).
 */
export function parseHistory(payload: unknown): Bar[] {
  const root =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(root?.closingPriceDaily)
      ? root.closingPriceDaily
      : null;
  if (!rows) throw new Error('پاسخ تاریخچهٔ بورس معتبر نیست.');

  const bars: Bar[] = [];
  for (const item of rows) {
    if (!item || typeof item !== 'object') throw new Error('رکورد تاریخچه معتبر نیست.');
    const r = item as Record<string, unknown>;
    const dEven = String(r.dEven ?? r.date ?? '');
    if (!/^\d{8}$/.test(dEven)) throw new Error('تاریخ کندل بورس معتبر نیست.');
    const t = Date.parse(`${dEven.slice(0, 4)}-${dEven.slice(4, 6)}-${dEven.slice(6, 8)}T09:00:00Z`);
    const o = Number(r.priceFirst ?? r.o ?? 0);
    const h = Number(r.priceMax ?? r.h ?? 0);
    const l = Number(r.priceMin ?? r.l ?? 0);
    const c = Number(r.pDrCotVal ?? r.pClosing ?? r.c ?? 0);
    const v = Number(r.qTotTran5J ?? r.v ?? 0);
    if (
      ![t, o, h, l, c, v].every(Number.isFinite) ||
      o <= 0 ||
      h <= 0 ||
      l <= 0 ||
      c <= 0 ||
      v < 0 ||
      h < Math.max(o, c) ||
      l > Math.min(o, c) ||
      l > h
    ) {
      throw new Error('کندل تاریخچه دارای مقدار غیرمجاز است.');
    }
    bars.push({ t, o, h, l, c, v });
  }
  return bars.sort((a, b) => a.t - b.t);
}

export async function readHistory(
  asset: Asset,
  range: Range = '1m',
  config: TseFeedConfig = loadTseConfig(),
): Promise<Bar[]> {
  const base = resolveBase(config);
  const insCode = assetTseCodes[asset];
  const json = await fetchJson(`${base}/api/ClosingPrice/GetClosingPriceDailyList/${insCode}/0`);
  const all = parseHistory(json);
  const cutoff = Date.now() - ranges[range].days * 86400000;
  return all.filter(b => b.t >= cutoff);
}

export async function readHistories(config: TseFeedConfig = loadTseConfig()): Promise<Histories> {
  const out: Histories = {};
  const settled = await Promise.allSettled(
    assets.map(async a => [a, await readHistory(a, '1m', config)] as const),
  );
  for (const item of settled) {
    if (item.status === 'fulfilled' && item.value[1].length > 0) {
      out[item.value[0]] = item.value[1];
    }
  }
  return out;
}

export async function readBook(symbol: string, board: Board): Promise<Book> {
  const c = board.contracts.find(q => q.symbol === symbol);
  if (!c) throw new Error('قرارداد در تابلوی زندهٔ بورس یافت نشد.');
  const spot = board.tickers[c.asset]?.price || 0;
  if (spot <= 0) throw new Error('قیمت دارایی پایه در دسترس نیست.');
  // TSETMC quantity is in option contracts; the paper engine stores underlying-share units.
  const bidDepth = c.bidQty * c.lot;
  const askDepth = c.askQty * c.lot;
  const days = Math.max(0, (c.expiry - Date.now()) / 86400000);
  const an = analyzeTseOption(
    {
      insCode: c.insCode ?? c.symbol,
      symbol: c.symbol,
      name: c.symbol,
      kind: c.kind,
      underlyingInsCode: assetTseCodes[c.asset],
      underlyingSymbol: assetSymbols[c.asset],
      underlyingPrice: spot,
      underlyingClose: spot,
      strike: c.strike,
      contractSize: c.lot,
      contractSizeVerified: c.lotVerified,
      expiryDate: '',
      daysToExpiry: days,
      bid: c.bid ?? 0,
      bidQty: bidDepth,
      ask: c.ask ?? 0,
      askQty: askDepth,
      last: c.mark ?? 0,
      close: c.mark ?? 0,
      volume: c.volume,
      value: 0,
      trades: 0,
      openInterest: c.interest,
      flow: 1,
      at: c.at,
    },
    defaultTsePricing,
  );
  return {
    at: c.at,
    symbol: c.symbol,
    bids: c.bid && Number.isSafeInteger(bidDepth) && bidDepth > 0 ? [[c.bid, bidDepth]] : [],
    asks: c.ask && Number.isSafeInteger(askDepth) && askDepth > 0 ? [[c.ask, askDepth]] : [],
    underlying: spot,
    iv: an.ivPct,
    greeks: {
      delta: an.delta,
      gamma: an.gamma,
      theta: an.theta,
      vega: an.vega,
      rho: an.rho,
    },
  };
}

export async function readCloudMarket(credentials: Credentials): Promise<{
  board: Board;
  raw: TseOptionContract[];
  histories: Histories;
  source: string;
  at: number;
} | null> {
  const { watch, history } = await cloudMarketGet(credentials);
  if (!watch || !watch.payload) return null;
  const capturedAt = watch.captured_at || Date.now();
  const raw = parseTseOptionWatch(watch.payload, capturedAt, 1);
  if (!raw.length) return null;
  const board = buildBoardFromTseContracts(raw, capturedAt);
  const histories: Histories = {};
  if (history?.payload && typeof history.payload === 'object' && !Array.isArray(history.payload)) {
    const map = history.payload as Record<string, unknown>;
    for (const a of assets) {
      if (map[a]) {
        try {
          histories[a] = parseHistory(map[a]);
        } catch {
          // skip malformed individual history
        }
      }
    }
  }
  return {
    board,
    raw,
    histories,
    source: `همگام‌سازی ابری (${watch.source || 'Supabase'})`,
    at: capturedAt,
  };
}

export async function delivery(
  asset: Asset,
  expiry: number,
  config: TseFeedConfig = loadTseConfig(),
): Promise<number | null> {
  try {
    const bars = await readHistory(asset, '1m', config);
    const match = bars.find(b => Math.abs(b.t - expiry) <= 86400000);
    return match ? match.c : null;
  } catch {
    return null;
  }
}
