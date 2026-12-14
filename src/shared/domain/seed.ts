import { strategies } from './types';
import type { AppData, Display, Envelope } from './types';

// User-editable simulation settings, never a funded account or a fabricated history.
export function initialData(): AppData {
  return {
    version: 1,
    capital: 10000,
    feePct: 0.1,
    risk: { maxDailyLoss: 300, maxTrade: 1000, maxOpen: 5, stop: 25, take: 50, maxStreak: 3 },
    strategies: strategies.map(id => ({
      id,
      enabled: id === 'ma',
      asset: 'BTC',
      lots: 1,
      fast: 9,
      slow: 21,
      lookback: 20,
      minIV: 30,
      maxIV: 75,
      minDays: 2,
      maxDays: 30,
    })),
    signals: [],
    orders: [],
    positions: [],
    trades: [],
    events: [],
  };
}
export const initialEnvelope = (): Envelope => ({ data: initialData(), revision: 0, dirty: false });
export const defaultDisplay: Display = { unit: 'USDC', rials: 0 };
