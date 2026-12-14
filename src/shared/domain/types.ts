import { z } from 'zod';

export const assets = ['AHROM', 'FOLD', 'FMLI', 'KHODRO', 'SHASTA', 'AYAR'] as const;
export type Asset = (typeof assets)[number];

export const assetSymbols: Record<Asset, string> = {
  AHROM: 'اهرم',
  FOLD: 'فولاد',
  FMLI: 'فملی',
  KHODRO: 'خودرو',
  SHASTA: 'شستا',
  AYAR: 'عیار',
};

export const assetNames: Record<Asset, string> = {
  AHROM: 'صندوق اهرم',
  FOLD: 'فولاد مبارکه',
  FMLI: 'ملی مس',
  KHODRO: 'ایران خودرو',
  SHASTA: 'شستا',
  AYAR: 'صندوق طلای عیار',
};

export const assetTseCodes: Record<Asset, string> = {
  AHROM: '17914401175772326',
  FOLD: '46348559193224090',
  FMLI: '35425587644337450',
  KHODRO: '65883838195688438',
  SHASTA: '2400322364771558',
  AYAR: '24921276268356994',
};

export type OptionKind = 'call' | 'put';
export type Range = '1w' | '1m' | '3m' | '6m' | '1y';
export type Bar = { t: number; o: number; h: number; l: number; c: number; v: number };

export interface Ticker {
  asset: Asset;
  at: number;
  price: number;
  change: number | null;
  high: number | null;
  low: number | null;
  volume: number;
}

export interface Contract {
  symbol: string;
  asset: Asset;
  kind: OptionKind;
  strike: number;
  expiry: number;
  at: number;
  lot: number; // contractSize (e.g. 1000 shares per Iran TSE contract)
  lotVerified: boolean; // true only when the source explicitly provides contractSize
  bid: number | null;
  bidQty: number; // option-contract count at the best bid from TSETMC
  ask: number | null;
  askQty: number; // option-contract count at the best ask from TSETMC
  mark: number | null;
  iv: number | null;
  volume: number;
  interest: number;
  insCode?: string;
}

export interface Board {
  at: number;
  tickers: Record<Asset, Ticker>;
  contracts: Contract[];
}

export type Histories = Partial<Record<Asset, Bar[]>>;
export type Level = [number, number];

export interface Book {
  at: number;
  symbol: string;
  bids: Level[];
  asks: Level[];
  underlying: number;
  iv: number | null;
  greeks: Record<'delta' | 'gamma' | 'theta' | 'vega' | 'rho', number> | null;
}

export type FeedState = 'loading' | 'live' | 'offline';
export const strategies = ['ma', 'breakout', 'iv'] as const;
export type StrategyId = (typeof strategies)[number];
export const strategyNames = {
  ma: 'تقاطع میانگین‌ها',
  breakout: 'شکست سطوح',
  iv: 'نوسان ضمنی',
  manual: 'دستی',
};

export const riskSchema = z.object({
  maxDailyLoss: z.number().min(1).max(1e14),
  maxTrade: z.number().min(1).max(1e14),
  stop: z.number().min(0.1).max(99.99),
  take: z.number().min(0.1).max(1000),
  maxOpen: z.int().min(1).max(50),
  maxStreak: z.int().min(1).max(50),
});
export type RiskLimits = z.infer<typeof riskSchema>;

export const strategySchema = z
  .object({
    id: z.enum(strategies),
    enabled: z.boolean(),
    asset: z.enum(assets),
    lots: z.int().min(1).max(10000),
    fast: z.int().min(2).max(99),
    slow: z.int().min(3).max(150),
    lookback: z.int().min(2).max(150),
    minIV: z.number().min(0).max(999),
    maxIV: z.number().min(1).max(1000),
    minDays: z.int().min(0).max(365),
    maxDays: z.int().min(1).max(730),
  })
  .refine(p => p.fast < p.slow && p.minIV < p.maxIV && p.minDays < p.maxDays);
export type StrategyParams = z.infer<typeof strategySchema>;

const id = z.string().min(1).max(128);
const text = z.string().trim().min(1).max(500);
const at = z.int().positive().max(8.64e15);
const positive = z.number().positive().max(1e14);
const amount = z.number().min(0).max(1e14);
const instrument = z.string().trim().min(2).max(48);
const strategy = z.enum([...strategies, 'manual']);

const positionSchema = z.object({
  id,
  symbol: instrument,
  asset: z.enum(assets),
  kind: z.enum(['call', 'put']),
  strike: positive,
  expiry: at,
  openedAt: at,
  entry: positive,
  quantity: positive,
  entryFee: amount,
  strategy,
  stop: riskSchema.shape.stop,
  take: riskSchema.shape.take,
  signalId: id.optional(),
});
export type Position = z.infer<typeof positionSchema>;

const tradeSchema = positionSchema.extend({
  closedAt: at,
  exit: amount,
  exitFee: amount,
  reason: text,
  closingOrderId: id,
});
export type Trade = z.infer<typeof tradeSchema>;

const orderSchema = z.object({
  id,
  at,
  symbol: instrument,
  strategy,
  side: z.enum(['buy', 'sell', 'settle']),
  status: z.enum(['filled', 'rejected']),
  price: amount.nullable(),
  fee: amount,
  quantity: amount,
  reason: text,
  positionId: id.optional(),
  signalId: id.optional(),
});
export type Order = z.infer<typeof orderSchema>;

const signalSchema = z.object({
  id,
  at,
  strategy: z.enum(strategies),
  symbol: instrument,
  reason: text,
  asset: z.enum(assets),
  action: z.enum(['call', 'put', 'exit']),
  price: positive,
  candleAt: at,
  lots: z.int().positive(),
});
export type Signal = z.infer<typeof signalSchema>;

const eventSchema = z.object({
  id,
  at,
  kind: z.enum(['risk', 'system', 'error', 'config']),
  message: text,
});
export type LogEvent = z.infer<typeof eventSchema>;

export const dataSchema = z
  .object({
    version: z.literal(1),
    capital: z.number().min(1000).max(1e14),
    feePct: z.number().min(0).max(5),
    risk: riskSchema,
    strategies: z
      .array(strategySchema)
      .length(3)
      .refine(a => new Set(a.map(s => s.id)).size === 3),
    signals: z.array(signalSchema),
    orders: z.array(orderSchema),
    positions: z.array(positionSchema).max(50),
    trades: z.array(tradeSchema),
    events: z.array(eventSchema),
  })
  .refine(
    d =>
      d.risk.maxDailyLoss <= d.capital &&
      d.risk.maxTrade <= d.capital &&
      new Set(d.positions.map(p => p.symbol)).size === d.positions.length &&
      d.positions.every(p => p.openedAt < p.expiry) &&
      d.trades.every(t => t.closedAt >= t.openedAt),
  );
export type AppData = z.infer<typeof dataSchema>;

export const displaySchema = z.object({
  unit: z.enum(['IRR', 'IRT']),
});
export type Display = z.infer<typeof displaySchema>;

export const envelopeSchema = z.object({
  data: dataSchema,
  revision: z.int().nonnegative(),
  dirty: z.boolean(),
});
export type Envelope = z.infer<typeof envelopeSchema>;
export type ActionResult = { ok: boolean; message: string };
