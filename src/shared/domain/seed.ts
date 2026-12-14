import { strategies } from './types';
import type { AppData, Display, Envelope } from './types';

// User-editable Iran TSE paper trading defaults (values in IRR — 1B IRR = 100M Toman).
export function initialData(): AppData {
  return {
    version: 1,
    capital: 1_000_000_000,
    feePct: 0.103,
    risk: {
      maxDailyLoss: 30_000_000,
      maxTrade: 100_000_000,
      maxOpen: 5,
      stop: 25,
      take: 50,
      maxStreak: 3,
    },
    strategies: strategies.map(id => ({
      id,
      enabled: id === 'ma',
      asset: 'AHROM',
      lots: 1,
      fast: 9,
      slow: 21,
      lookback: 20,
      minIV: 30,
      maxIV: 85,
      minDays: 3,
      maxDays: 60,
    })),
    signals: [],
    orders: [],
    positions: [],
    trades: [],
    events: [],
  };
}

export const initialEnvelope = (): Envelope => ({ data: initialData(), revision: 0, dirty: false });
export const defaultDisplay: Display = { unit: 'IRT' };
