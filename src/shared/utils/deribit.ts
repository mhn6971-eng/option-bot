import { z } from 'zod';
import { assets } from '../domain/types';
import type { Asset, Bar, Board, Book, Contract, Histories, Range, Ticker } from '../domain/types';

// A public-only, keyless data adapter. No private methods, signatures, account or order API.
const base = 'https://www.deribit.com/api/v2/';
type Method =
  | 'get_instruments'
  | 'get_book_summary_by_currency'
  | 'get_tradingview_chart_data'
  | 'get_order_book'
  | 'get_delivery_prices';
async function read(method: Method, params: Record<string, string | number | boolean>): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 13000);
  try {
    const query = new URLSearchParams(
      Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
    );
    // JSON-RPC for candles: the HTTP GET tradingview endpoint is not CORS-enabled.
    const rpc = method === 'get_tradingview_chart_data';
    const res = await fetch(rpc ? base : `${base}public/${method}?${query}`, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
      cache: 'no-store',
      ...(rpc
        ? {
            method: 'POST',
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: `public/${method}`, params }),
          }
        : {}),
    });
    if (!res.ok) throw new Error('پاسخ سرویس بازار معتبر نیست.');
    const data = await res.json();
    if (data.error || !data.result || data.testnet !== false) throw new Error('دادهٔ بازار دریافت نشد.');
    return data.result;
  } finally {
    clearTimeout(timeout);
  }
}
const pos = z.number().positive();
const nonneg = z.number().nonnegative();
const item = z.object({
  instrument_name: z.string(),
  base_currency: z.enum(assets),
  quote_currency: z.literal('USDC'),
  creation_timestamp: z.int().positive(),
  volume: nonneg,
});
const future = item.extend({
  last: pos,
  price_change: z.number().nullable(),
  high: pos.nullable(),
  low: pos.nullable(),
});
const opt = item.extend({
  bid_price: pos.nullable(),
  ask_price: pos.nullable(),
  mark_price: nonneg.nullable(),
  mark_iv: nonneg.nullable(),
  open_interest: nonneg,
});
const meta = z.object({
  instrument_name: z.string(),
  strike: pos,
  option_type: z.enum(['call', 'put']),
  expiration_timestamp: z.int().positive(),
  min_trade_amount: pos,
  is_active: z.literal(true),
  state: z.literal('open'),
  instrument_type: z.literal('linear'),
  settlement_currency: z.literal('USDC'),
});
type Meta = z.infer<typeof meta>;
const list = z.array(z.unknown()).max(20000);
let instruments: { fetchedAt: number; byId: Map<string, Meta> } | undefined;
async function getContracts() {
  if (instruments && Date.now() - instruments.fetchedAt < 900_000) return instruments.byId;
  const records = list.parse(
    await read('get_instruments', { currency: 'USDC', kind: 'option', expired: false }),
  );
  const byId = new Map<string, Meta>();
  for (const row of records) {
    const m = meta.safeParse(row);
    if (m.success) byId.set(m.data.instrument_name, m.data);
  }
  if (!byId.size) throw new Error('فهرست قراردادها خالی است.');
  instruments = { fetchedAt: Date.now(), byId };
  return byId;
}
export async function readBoard(): Promise<Board> {
  const [metaById, futures, options] = await Promise.all([
    getContracts(),
    read('get_book_summary_by_currency', { currency: 'USDC', kind: 'future' }),
    read('get_book_summary_by_currency', { currency: 'USDC', kind: 'option' }),
  ]);
  const tickers = {} as Record<Asset, Ticker>;
  for (const row of list.parse(futures)) {
    const parsed = future.safeParse(row);
    if (!parsed.success) continue;
    const r = parsed.data;
    if (r.instrument_name !== `${r.base_currency}_USDC-PERPETUAL`) continue;
    tickers[r.base_currency] = {
      asset: r.base_currency,
      at: r.creation_timestamp,
      price: r.last,
      change: r.price_change,
      high: r.high,
      low: r.low,
      volume: r.volume,
    };
  }
  const contracts: Contract[] = [];
  for (const row of list.parse(options)) {
    const parsed = opt.safeParse(row);
    if (!parsed.success) continue;
    const r = parsed.data,
      m = metaById.get(r.instrument_name);
    if (
      !m ||
      !r.instrument_name.startsWith(`${r.base_currency}_USDC-`) ||
      m.expiration_timestamp <= r.creation_timestamp
    )
      continue;
    contracts.push({
      symbol: r.instrument_name,
      asset: r.base_currency,
      kind: m.option_type,
      strike: m.strike,
      expiry: m.expiration_timestamp,
      at: r.creation_timestamp,
      lot: m.min_trade_amount,
      bid: r.bid_price,
      ask: r.ask_price,
      mark: r.mark_price,
      iv: r.mark_iv,
      volume: r.volume,
      interest: r.open_interest,
    });
  }
  if (assets.some(a => !tickers[a]) || !contracts.length) throw new Error('دادهٔ بازار ناقص است.');
  const at = Math.min(...Object.values(tickers).map(t => t.at), ...contracts.map(c => c.at));
  return { tickers, contracts, at };
}
const candleSchema = z.object({
  status: z.literal('ok'),
  ticks: z.array(z.int().positive()).nonempty(),
  open: z.array(pos),
  high: z.array(pos),
  low: z.array(pos),
  close: z.array(pos),
  volume: z.array(nonneg),
});
export function parseHistory(value: unknown): Bar[] {
  const { ticks, open, high, low, close, volume } = candleSchema.parse(value);
  if ([open, high, low, close, volume].some(col => col.length !== ticks.length))
    throw new Error('تاریخچه ناقص است.');
  return ticks.map((t, i) => {
    if (
      (i > 0 && t <= ticks[i - 1]) ||
      low[i] > Math.min(open[i], close[i]) ||
      high[i] < Math.max(open[i], close[i])
    )
      throw new Error('کندل نامعتبر است.');
    return { t, o: open[i], h: high[i], l: low[i], c: close[i], v: volume[i] };
  });
}
export const ranges: Record<Range, { minutes: number; resolution: number; label: string }> = {
  '1h': { minutes: 60, resolution: 1, label: '۱ ساعت' },
  '4h': { minutes: 240, resolution: 3, label: '۴ ساعت' },
  '1d': { minutes: 1440, resolution: 5, label: '۱ روز' },
  '1w': { minutes: 10080, resolution: 60, label: '۱ هفته' },
  '1m': { minutes: 43200, resolution: 180, label: '۱ ماه' },
};
export async function readHistory(asset: Asset, range: Range = '1d', end = Date.now()): Promise<Bar[]> {
  const { minutes, resolution } = ranges[range];
  const rows = await read('get_tradingview_chart_data', {
    instrument_name: `${asset}_USDC-PERPETUAL`,
    start_timestamp: end - minutes * 60000,
    end_timestamp: end,
    resolution: String(resolution),
  });
  return parseHistory(rows);
}
export async function readHistories(end = Date.now()): Promise<Histories> {
  const entries = await Promise.all(
    assets.map(async asset => [asset, await readHistory(asset, '1d', end)] as const),
  );
  return Object.fromEntries(entries);
}
const level = z.tuple([pos, pos]);
const bookSchema = z.object({
  timestamp: z.int().positive(),
  instrument_name: z.string(),
  state: z.literal('open'),
  bids: z.array(level),
  asks: z.array(level),
  underlying_price: pos,
  mark_iv: nonneg.nullable(),
  greeks: z
    .object({ delta: z.number(), gamma: z.number(), vega: z.number(), theta: z.number(), rho: z.number() })
    .nullish(),
});
export async function readBook(symbol: string): Promise<Book> {
  const b = bookSchema.parse(await read('get_order_book', { instrument_name: symbol, depth: 5 }));
  if (b.instrument_name !== symbol) throw new Error('نماد قرارداد یکسان نیست.');
  return {
    symbol,
    at: b.timestamp,
    asks: b.asks,
    bids: b.bids,
    underlying: b.underlying_price,
    iv: b.mark_iv,
    greeks: b.greeks ?? null,
  };
}
export async function delivery(asset: Asset, expiry: number) {
  const date = new Date(expiry).toISOString().slice(0, 10);
  const result = z
    .object({ data: z.array(z.object({ date: z.string(), delivery_price: pos })) })
    .parse(await read('get_delivery_prices', { index_name: `${asset.toLowerCase()}_usdc`, count: 1000 }));
  return result.data.find(d => d.date === date)?.delivery_price ?? null;
}
