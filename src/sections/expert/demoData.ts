import type { Bar } from '@/shared/domain/types';
import { assets, assetNames, assetSymbols, assetTseCodes } from '@/shared/domain/types';
import type { Asset } from '@/shared/domain/types';
import type { TseOptionContract } from '@/shared/domain/tse';

/**
 * Clearly-labelled DEMO dataset for the expert page / strategy builder.
 * Used only when the user toggles «داده نمایشی»; live mode never touches this.
 * Deterministic (seeded) so the page is testable offline.
 */

export interface DemoAsset {
  asset: Asset;
  symbolFa: string;
  nameFa: string;
  insCode: string;
  spot: number;
  bars: Bar[];
  contracts: TseOptionContract[];
}

const PREFIX: Record<Asset, string> = {
  AHROM: 'ضهرم',
  FOLD: 'ضفلا',
  FMLI: 'ضملی',
  KHODRO: 'ضخود',
  SHASTA: 'ضشتا',
  AYAR: 'ضعیار',
};

const CONFIG: Record<Asset, { endPrice: number; driftPct: number; volPct: number; seed: number }> = {
  AHROM: { endPrice: 35000, driftPct: 0.3, volPct: 1.2, seed: 5 },
  FOLD: { endPrice: 4200, driftPct: 0.35, volPct: 1.0, seed: 11 },
  FMLI: { endPrice: 6800, driftPct: 0.15, volPct: 1.1, seed: 41 },
  KHODRO: { endPrice: 3100, driftPct: -0.18, volPct: 1.6, seed: 23 },
  SHASTA: { endPrice: 2600, driftPct: 0, volPct: 0.7, seed: 30 },
  AYAR: { endPrice: 148000, driftPct: 0.1, volPct: 0.6, seed: 17 },
};

function seeded(seed: number) {
  let s = seed * 7919 + 13;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

function demoBars(asset: Asset, now: number): Bar[] {
  const cfg = CONFIG[asset];
  const rand = seeded(cfg.seed);
  const days = 300;
  const out: Bar[] = [];
  let price = cfg.endPrice / Math.pow(1 + cfg.driftPct / 100, days);
  const start = now - days * 86400000;
  for (let i = 0; i < days; i++) {
    const open = price;
    price = Math.max(10, price * (1 + (cfg.driftPct + (rand() - 0.5) * 2 * cfg.volPct) / 100));
    out.push({
      t: start + i * 86400000,
      o: Math.round(open),
      h: Math.round(Math.max(open, price) * 1.008),
      l: Math.round(Math.min(open, price) * 0.992),
      c: Math.round(price),
      v: Math.round(1000000 * (0.6 + rand())),
    });
  }
  return out;
}

function demoContracts(asset: Asset, spot: number, now: number): TseOptionContract[] {
  const rand = seeded(CONFIG[asset].seed + 100);
  const out: TseOptionContract[] = [];
  for (const daysToExpiry of [18, 45]) {
    const expiryDate = new Date(now + daysToExpiry * 86400000).toISOString().slice(0, 10);
    for (const kind of ['call', 'put'] as const) {
      for (const m of [0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15]) {
        const strike = Math.round((spot * m) / 10) * 10;
        const intrinsic = kind === 'call' ? Math.max(0, spot - strike) : Math.max(0, strike - spot);
        const timeValue = Math.max(
          spot * 0.004,
          spot * 0.055 * Math.pow(daysToExpiry / 30, 0.7) * Math.exp(-Math.abs(m - 1) * 10),
        );
        const premium = Math.max(5, Math.round(intrinsic + timeValue));
        const volume = Math.round(200 + rand() * 1800);
        out.push({
          insCode: `${asset}-${kind}-${strike}-${daysToExpiry}`,
          symbol: `${PREFIX[asset]}${strike}`,
          name: `${PREFIX[asset]}${strike}`,
          kind,
          underlyingInsCode: assetTseCodes[asset],
          underlyingSymbol: assetSymbols[asset],
          underlyingPrice: spot,
          underlyingClose: spot,
          strike,
          contractSize: 1000,
          contractSizeVerified: true,
          expiryDate,
          daysToExpiry,
          bid: Math.max(1, Math.round(premium * 0.94)),
          bidQty: Math.round(2000 + rand() * 6000),
          ask: Math.round(premium * 1.06),
          askQty: Math.round(2000 + rand() * 6000),
          last: premium,
          close: premium,
          volume,
          value: premium * volume * 1000,
          trades: Math.round(10 + rand() * 80),
          openInterest: Math.round(1000 + rand() * 12000),
          flow: 1,
          at: now,
        });
      }
    }
  }
  return out;
}

export function generateDemoData(now: number): DemoAsset[] {
  return assets.map(asset => {
    const bars = demoBars(asset, now);
    const spot = bars[bars.length - 1].c;
    return {
      asset,
      symbolFa: assetSymbols[asset],
      nameFa: assetNames[asset],
      insCode: assetTseCodes[asset],
      spot,
      bars,
      contracts: demoContracts(asset, spot, now),
    };
  });
}
