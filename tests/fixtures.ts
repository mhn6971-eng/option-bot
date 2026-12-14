// Isolated Iran TSE arithmetic examples only; nothing in the production app imports test data.
import type { Bar, Board, Book, Contract, Position, Trade } from '../src/shared/domain/types';
import { initialData } from '../src/shared/domain/seed';
import { execute } from '../src/shared/domain/engine';

export const now = Date.UTC(2026, 11, 12, 12, 0);
export const contract: Contract = {
  symbol: 'ضهرم1218',
  asset: 'AHROM',
  kind: 'call',
  strike: 25000,
  expiry: Date.UTC(2026, 11, 18, 8),
  at: now,
  lot: 1000,
  lotVerified: true,
  bid: 900,
  bidQty: 100000,
  ask: 1000,
  askQty: 100000,
  mark: 950,
  iv: 55,
  interest: 1000,
  volume: 300,
};
const ticker = { at: now, price: 25000, change: 0, high: 26000, low: 24000, volume: 300 };
export const board: Board = {
  at: now,
  tickers: {
    AHROM: { asset: 'AHROM', ...ticker },
    FOLD: { asset: 'FOLD', ...ticker },
    FMLI: { asset: 'FMLI', ...ticker },
    KHODRO: { asset: 'KHODRO', ...ticker },
    SHASTA: { asset: 'SHASTA', ...ticker },
    AYAR: { asset: 'AYAR', ...ticker },
  },
  contracts: [contract],
};
export const book: Book = {
  at: now,
  symbol: contract.symbol,
  bids: [[900, 100000]],
  asks: [[1000, 100000]],
  underlying: 25000,
  iv: 55,
  greeks: null,
};
export const buy = {
  side: 'buy',
  symbol: contract.symbol,
  reason: 'آزمایش',
  strategy: 'manual',
  lots: 2,
} as const;
export const initial = initialData();
export const opened = execute(initial, board, buy, book, now, 'op1').data;
export const position: Position = opened.positions[0];
export const trade: Trade = {
  ...position,
  exit: 800,
  exitFee: 1648,
  closedAt: now,
  closingOrderId: 'close1',
  reason: 'تست',
};
export const sell = { side: 'sell', symbol: buy.symbol, reason: 'خروج', positionId: 'op1' } as const;
export function series(closes: number[], end = now): Bar[] {
  return closes.map((c, i) => ({ t: end - (closes.length - i) * 300000, h: c, l: c, c, o: c, v: 10 }));
}
