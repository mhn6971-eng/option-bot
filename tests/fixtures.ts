// Isolated arithmetic examples only; nothing in the production app imports test data.
import type { Bar, Board, Book, Contract, Position, Trade } from '../src/shared/domain/types';
import { initialData } from '../src/shared/domain/seed';
import { execute } from '../src/shared/domain/engine';
export const now = Date.UTC(2026, 11, 12, 12, 0);
export const contract: Contract = {
  symbol: 'BTC_USDC-18DEC26-100-C',
  asset: 'BTC',
  kind: 'call',
  strike: 100,
  expiry: Date.UTC(2026, 11, 18, 8),
  at: now,
  lot: 1,
  bid: 9,
  ask: 10,
  mark: 9.5,
  iv: 25,
  interest: 100,
  volume: 30,
};
const ticker = { at: now, price: 100, change: 0, high: 110, low: 90, volume: 30 };
export const board: Board = {
  at: now,
  tickers: {
    BTC: { asset: 'BTC', ...ticker },
    ETH: { asset: 'ETH', ...ticker },
    SOL: { asset: 'SOL', ...ticker },
    XRP: { asset: 'XRP', ...ticker },
    AVAX: { asset: 'AVAX', ...ticker },
  },
  contracts: [contract],
};
export const book: Book = {
  at: now,
  symbol: contract.symbol,
  bids: [[9, 1000]],
  asks: [[10, 1000]],
  underlying: 100,
  iv: 25,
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
  exit: 8,
  exitFee: 0.016,
  closedAt: now,
  closingOrderId: 'close1',
  reason: 'تست',
};
export const sell = { side: 'sell', symbol: buy.symbol, reason: 'خروج', positionId: 'op1' } as const;
export function series(closes: number[], end = now): Bar[] {
  return closes.map((c, i) => ({ t: end - (closes.length - i) * 300000, h: c, l: c, c, o: c, v: 10 }));
}
