import type { Bar } from './types';
import { round } from './calc';

/**
 * Pure technical indicators over DAILY bars (OHLCV from TSETMC closing-price history).
 * Everything here is deterministic arithmetic on supplied bars — no invented data.
 * Missing/insufficient input yields null, never a fabricated value.
 */

export const closesOf = (bars: Bar[]): number[] => bars.map(b => b.c).filter(Number.isFinite);

export function sma(values: number[], period: number): number | null {
  if (period < 1 || values.length < period) return null;
  const slice = values.slice(-period);
  const sum = slice.reduce((a, b) => a + b, 0);
  return Number.isFinite(sum) ? round(sum / period) : null;
}

export function emaSeries(values: number[], period: number): number[] {
  if (period < 1 || !values.length) return [];
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    prev = i === 0 ? v : v * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

export function ema(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const s = emaSeries(values, period);
  return s.length ? round(s[s.length - 1]) : null;
}

/** Wilder RSI over closes. Returns 0-100 or null when there is not enough data. */
export function rsi(values: number[], period = 14): number | null {
  if (period < 2 || values.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d > 0) gains += d;
    else losses -= d;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
  }
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  return round(100 - 100 / (1 + avgGain / avgLoss));
}

export interface MacdResult {
  macd: number;
  signal: number;
  histogram: number;
  histogramPrev: number;
}

export function macd(values: number[], fast = 12, slow = 26, signalPeriod = 9): MacdResult | null {
  if (values.length < slow + signalPeriod) return null;
  const fastE = emaSeries(values, fast);
  const slowE = emaSeries(values, slow);
  const line = values.map((_, i) => fastE[i] - slowE[i]);
  const signalLine = emaSeries(line, signalPeriod);
  const last = line.length - 1;
  return {
    macd: round(line[last]),
    signal: round(signalLine[last]),
    histogram: round(line[last] - signalLine[last]),
    histogramPrev: round(line[last - 1] - signalLine[last - 1]),
  };
}

/** Simple True Range average (ATR) over the last `period` daily bars, in price units. */
export function atr(bars: Bar[], period = 14): number | null {
  if (bars.length < period + 1) return null;
  const trs: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const { h, l } = bars[i];
    const prevClose = bars[i - 1].c;
    trs.push(Math.max(h - l, Math.abs(h - prevClose), Math.abs(l - prevClose)));
  }
  const slice = trs.slice(-period);
  return round(slice.reduce((a, b) => a + b, 0) / period);
}

export interface ReturnWindow {
  days: number;
  pct: number;
}

/** Percent return of the last close vs the close `days` bars earlier (trading days). */
export function returnPct(bars: Bar[], days: number): number | null {
  if (days < 1 || bars.length <= days) return null;
  const now = bars[bars.length - 1].c;
  const then = bars[bars.length - 1 - days].c;
  if (!(then > 0) || !Number.isFinite(now)) return null;
  return round(((now - then) / then) * 100);
}

/**
 * Annualized historical volatility (%) from log returns of the last `window` bars.
 * Iran TSE has ~240 trading days/year; 240 is used consistently.
 */
export function historicalVolatilityPct(bars: Bar[], window = 60): number | null {
  const closes = closesOf(bars);
  if (window < 5 || closes.length < window + 1) return null;
  const rets: number[] = [];
  for (let i = closes.length - window; i < closes.length; i++) {
    if (closes[i - 1] > 0 && closes[i] > 0) rets.push(Math.log(closes[i] / closes[i - 1]));
  }
  if (rets.length < 5) return null;
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1);
  return round(Math.sqrt(variance) * Math.sqrt(240) * 100);
}

/** Worst peak-to-trough drawdown (%) inside the window, and drawdown of last close from window high. */
export function drawdowns(bars: Bar[], window = 250): { maxDrawdownPct: number; fromHighPct: number } | null {
  const slice = bars.slice(-window);
  if (slice.length < 2) return null;
  let peak = -Infinity;
  let maxDd = 0;
  for (const b of slice) {
    peak = Math.max(peak, b.c);
    if (peak > 0) maxDd = Math.min(maxDd, ((b.c - peak) / peak) * 100);
  }
  const high = Math.max(...slice.map(b => b.c));
  const last = slice[slice.length - 1].c;
  return {
    maxDrawdownPct: round(maxDd),
    fromHighPct: high > 0 ? round(((last - high) / high) * 100) : 0,
  };
}

export interface SrLevel {
  price: number;
  touches: number;
}

/** Swing-based support/resistance zones from the last `lookback` bars. */
export function supportResistance(
  bars: Bar[],
  lookback = 120,
): { supports: SrLevel[]; resistances: SrLevel[] } {
  const slice = bars.slice(-lookback);
  const swingHighs: number[] = [];
  const swingLows: number[] = [];
  for (let i = 1; i < slice.length - 1; i++) {
    if (slice[i].h > slice[i - 1].h && slice[i].h >= slice[i + 1].h) swingHighs.push(slice[i].h);
    if (slice[i].l < slice[i - 1].l && slice[i].l <= slice[i + 1].l) swingLows.push(slice[i].l);
  }
  const cluster = (levels: number[]): SrLevel[] => {
    const sorted = [...levels].sort((a, b) => a - b);
    const out: SrLevel[] = [];
    for (const p of sorted) {
      const prev = out[out.length - 1];
      if (prev && Math.abs(p - prev.price) / prev.price <= 0.005) prev.touches += 1;
      else out.push({ price: round(p), touches: 1 });
    }
    return out.sort((a, b) => b.touches - a.touches || a.price - b.price);
  };
  const last = slice[slice.length - 1]?.c ?? 0;
  return {
    supports: cluster(swingLows.filter(p => p < last)).slice(0, 3),
    resistances: cluster(swingHighs.filter(p => p > last)).slice(0, 3),
  };
}

/** Volume ratio: mean volume of last `recent` bars vs mean of the prior window. 1 = normal. */
export function volumeRatio(bars: Bar[], recent = 5, baseline = 60): number | null {
  if (bars.length < recent + 5) return null;
  const vols = bars.map(b => b.v).filter(Number.isFinite);
  if (vols.length < recent + 5) return null;
  const recentMean = vols.slice(-recent).reduce((a, b) => a + b, 0) / recent;
  const baseSlice = vols.slice(-(recent + baseline), -recent);
  if (!baseSlice.length) return null;
  const baseMean = baseSlice.reduce((a, b) => a + b, 0) / baseSlice.length;
  if (!(baseMean > 0)) return null;
  return round(recentMean / baseMean);
}

export interface TechnicalSnapshot {
  bars: number;
  lastClose: number;
  lastAt: number;
  sma20: number | null;
  sma50: number | null;
  sma200: number | null;
  ema12: number | null;
  rsi14: number | null;
  macd: MacdResult | null;
  atr14: number | null;
  atrPct: number | null;
  hv20Pct: number | null;
  hv60Pct: number | null;
  returns: { d5: number | null; d21: number | null; d63: number | null; d126: number | null; d252: number | null };
  maxDrawdown250Pct: number | null;
  from52wHighPct: number | null;
  high250: number | null;
  low250: number | null;
  volumeRatio5: number | null;
  supports: SrLevel[];
  resistances: SrLevel[];
}

export function computeTechnicals(bars: Bar[]): TechnicalSnapshot | null {
  const sorted = [...bars]
    .filter(b => Number.isFinite(b.c) && b.c > 0 && Number.isFinite(b.t))
    .sort((a, b) => a.t - b.t);
  if (sorted.length < 2) return null;
  const closes = closesOf(sorted);
  const last = sorted[sorted.length - 1];
  const atr14 = atr(sorted);
  const dd = drawdowns(sorted);
  const sr = supportResistance(sorted);
  const slice250 = sorted.slice(-250);
  const high250 = Math.max(...slice250.map(b => b.c));
  return {
    bars: sorted.length,
    lastClose: last.c,
    lastAt: last.t,
    sma20: sma(closes, 20),
    sma50: sma(closes, 50),
    sma200: sma(closes, 200),
    ema12: ema(closes, 12),
    rsi14: rsi(closes),
    macd: macd(closes),
    atr14,
    atrPct: atr14 !== null && last.c > 0 ? round((atr14 / last.c) * 100) : null,
    hv20Pct: historicalVolatilityPct(sorted, 20),
    hv60Pct: historicalVolatilityPct(sorted, 60),
    returns: {
      d5: returnPct(sorted, 5),
      d21: returnPct(sorted, 21),
      d63: returnPct(sorted, 63),
      d126: returnPct(sorted, 126),
      d252: returnPct(sorted, 252),
    },
    maxDrawdown250Pct: dd?.maxDrawdownPct ?? null,
    from52wHighPct: dd?.fromHighPct ?? null,
    high250: round(high250),
    low250: round(Math.min(...slice250.map(b => b.c))),
    volumeRatio5: volumeRatio(sorted),
    supports: sr.supports,
    resistances: sr.resistances,
  };
}
