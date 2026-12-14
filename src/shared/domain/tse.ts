import { blackScholes, round } from './calc';
import type { OptionKind } from './types';

export type TseAssetType = 'stock' | 'etf';
export type TsePriceBasis = 'executable' | 'last' | 'close';
export type TseMoneyness = 'ITM' | 'ATM' | 'OTM';

export interface TseOptionContract {
  insCode: string;
  symbol: string;
  name: string;
  kind: OptionKind;
  underlyingInsCode: string;
  underlyingSymbol: string;
  underlyingPrice: number;
  underlyingClose: number;
  strike: number;
  contractSize: number;
  contractSizeVerified: boolean;
  expiryDate: string; // YYYY-MM-DD or Jalali string from source
  daysToExpiry: number;
  bid: number;
  bidQty: number;
  ask: number;
  askQty: number;
  last: number;
  close: number;
  volume: number;
  value: number;
  trades: number;
  openInterest: number;
  flow: 1 | 2; // 1 = TSE بورس تهران, 2 = IFB فرابورس
  at: number;
}

export interface TseFeeSchedule {
  optionTradeRate: number; // 0.00103 (0.103% buyer & seller, tax-exempt)
  optionExerciseRate: number; // 0.0005 (0.05% on strike * contractSize)
  stockBuyRate: number; // 0.003712
  stockSellRate: number; // 0.0088 (includes 0.5% seller tax)
  etfBuyRate: number; // 0.00116
  etfSellRate: number; // 0.0011875
}

export const defaultTseFees: TseFeeSchedule = {
  optionTradeRate: 0.00103,
  optionExerciseRate: 0.0005,
  stockBuyRate: 0.003712,
  stockSellRate: 0.0088,
  etfBuyRate: 0.00116,
  etfSellRate: 0.0011875,
};

// SEO Directive 122/179244 (Mordad 1404 / July 2025) — Tehran Stock Exchange & IFB Options Margin
export interface TseMarginParams {
  a: number; // 0.20 (20% of underlying base price S)
  b: number; // 0.10 (10% of strike K)
  minRatio: number; // 0.70 (70% call-margin threshold)
  roundStep: number; // 10,000 IRR ceiling step
}

export const defaultTseMargin: TseMarginParams = {
  a: 0.2,
  b: 0.1,
  minRatio: 0.7,
  roundStep: 10000,
};

export interface TsePricingParams {
  riskFreeRate: number; // e.g. 0.32 (32% annual Iran risk-free / Akhzah rate)
  historicalVol: number; // fallback vol for theoretical BS price (e.g. 0.55)
  priceBasis: TsePriceBasis;
  fees: TseFeeSchedule;
  margin: TseMarginParams;
}

export const defaultTsePricing: TsePricingParams = {
  riskFreeRate: 0.32,
  historicalVol: 0.55,
  priceBasis: 'executable',
  fees: defaultTseFees,
  margin: defaultTseMargin,
};

export const ceilToStep = (value: number, step: number) => {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (!Number.isFinite(step) || step <= 0) return Math.ceil(value);
  return Math.ceil(value / step) * step;
};

export const rialsToToman = (rials: number) => Math.round(rials / 10);

export function moneyness(kind: OptionKind, spot: number, strike: number, atmBandPct = 2): TseMoneyness {
  if (!Number.isFinite(spot) || !Number.isFinite(strike) || spot <= 0 || strike <= 0) return 'OTM';
  const diffPct = (Math.abs(spot - strike) / spot) * 100;
  if (diffPct <= atmBandPct) return 'ATM';
  return (kind === 'call' ? spot > strike : spot < strike) ? 'ITM' : 'OTM';
}

export function optionTradeFee(
  pricePerShare: number,
  contractSize: number,
  contracts = 1,
  fees = defaultTseFees,
) {
  if (pricePerShare <= 0 || contractSize <= 0 || contracts <= 0) return 0;
  return Math.round(pricePerShare * contractSize * contracts * fees.optionTradeRate);
}

export function optionExerciseFee(
  strike: number,
  contractSize: number,
  contracts = 1,
  fees = defaultTseFees,
) {
  if (strike <= 0 || contractSize <= 0 || contracts <= 0) return 0;
  return Math.round(strike * contractSize * contracts * fees.optionExerciseRate);
}

export function underlyingTradeFee(
  pricePerShare: number,
  shares: number,
  side: 'buy' | 'sell',
  assetType: TseAssetType = 'stock',
  fees = defaultTseFees,
) {
  if (pricePerShare <= 0 || shares <= 0) return 0;
  const rate =
    assetType === 'etf'
      ? side === 'buy'
        ? fees.etfBuyRate
        : fees.etfSellRate
      : side === 'buy'
        ? fees.stockBuyRate
        : fees.stockSellRate;
  return Math.round(pricePerShare * shares * rate);
}

export interface TseMarginResult {
  otmDeduction: number; // D in IRR per contract
  branch1: number; // (P*N) + (A*S*N) - D
  branch2: number; // (P*N) + (B*K*N)
  initialPerContract: number; // rounded up to roundStep
  requiredPerContract: number; // based on closing price Pc
  minimumPerContract: number; // 70% call-margin threshold
  totalInitial: number;
  totalRequired: number;
  totalMinimum: number;
  exempt: boolean;
}

/**
 * Exact Iran SEO 1404 margin formula for short option positions:
 * D_call = max(K - S, 0) * N, D_put = max(S - K, 0) * N
 * Margin = max((P * N) + (A * S * N) - D, (P * N) + (B * K * N))
 * Covered Call (short call backed by owned underlying shares) is exempt (0 cash margin).
 */
export function calculateTseMargin(input: {
  kind: OptionKind;
  spot: number;
  strike: number;
  premium: number; // P0 (initial sale price per share)
  closingPremium?: number; // Pc (end-of-day closing price per share)
  contractSize: number;
  contracts?: number;
  covered?: boolean;
  params?: TseMarginParams;
}): TseMarginResult {
  const {
    kind,
    spot,
    strike,
    premium,
    closingPremium = premium,
    contractSize,
    contracts = 1,
    covered = false,
    params = defaultTseMargin,
  } = input;
  if (covered && kind === 'call') {
    return {
      otmDeduction: 0,
      branch1: 0,
      branch2: 0,
      initialPerContract: 0,
      requiredPerContract: 0,
      minimumPerContract: 0,
      totalInitial: 0,
      totalRequired: 0,
      totalMinimum: 0,
      exempt: true,
    };
  }
  const n = Math.max(0, contractSize);
  const qty = Math.max(0, contracts);
  const otmPerShare = kind === 'call' ? Math.max(strike - spot, 0) : Math.max(spot - strike, 0);
  const otmDeduction = otmPerShare * n;
  const branch1 = premium * n + params.a * spot * n - otmDeduction;
  const branch2 = premium * n + params.b * strike * n;
  const initialPerContract = ceilToStep(Math.max(branch1, branch2, 0), params.roundStep);

  const reqBranch1 = closingPremium * n + params.a * spot * n - otmDeduction;
  const reqBranch2 = closingPremium * n + params.b * strike * n;
  const requiredPerContract = ceilToStep(Math.max(reqBranch1, reqBranch2, 0), params.roundStep);
  const minimumPerContract = ceilToStep(requiredPerContract * params.minRatio, params.roundStep);

  return {
    otmDeduction: Math.round(otmDeduction),
    branch1: Math.round(branch1),
    branch2: Math.round(branch2),
    initialPerContract,
    requiredPerContract,
    minimumPerContract,
    totalInitial: initialPerContract * qty,
    totalRequired: requiredPerContract * qty,
    totalMinimum: minimumPerContract * qty,
    exempt: false,
  };
}

const cdf = (x: number) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const p =
    1 -
    (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)) *
      t *
      (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? p : 1 - p;
};

/**
 * Implied volatility solver (hybrid Newton-Raphson with safe bisection fallback).
 * Returns annual IV as decimal (e.g. 0.62 for 62%) or null if outside no-arbitrage bounds.
 */
export function impliedVolatility(
  kind: OptionKind,
  spot: number,
  strike: number,
  years: number,
  rate: number,
  marketPrice: number,
): number | null {
  if (
    ![spot, strike, years, rate, marketPrice].every(Number.isFinite) ||
    spot <= 0 ||
    strike <= 0 ||
    years <= 0 ||
    marketPrice <= 0
  )
    return null;

  const discountedStrike = strike * Math.exp(-rate * years);
  const lowerBound =
    kind === 'call' ? Math.max(0, spot - discountedStrike) : Math.max(0, discountedStrike - spot);
  const upperBound = kind === 'call' ? spot : discountedStrike;
  if (marketPrice <= lowerBound + 1e-9 || marketPrice >= upperBound - 1e-9) return null;

  let low = 0.005;
  let high = 5.0;
  let sigma = 0.5;
  const tol = Math.max(1e-6, marketPrice * 1e-6);

  for (let i = 0; i < 60; i++) {
    const out = blackScholes(kind, spot, strike, years, sigma, rate);
    const diff = out.price - marketPrice;
    if (Math.abs(diff) <= tol) return round(sigma);

    if (diff > 0) high = Math.min(high, sigma);
    else low = Math.max(low, sigma);

    const vegaRaw = out.vega * 100; // blackScholes returns vega per 1% (0.01)
    const next = vegaRaw > 1e-8 ? sigma - diff / vegaRaw : (low + high) / 2;
    sigma = next > low && next < high ? next : (low + high) / 2;
    if (high - low < 1e-6) return round((low + high) / 2);
  }
  return round((low + high) / 2);
}

/**
 * Risk-neutral probability that a long option finishes above its breakeven at expiry.
 */
export function probabilityOfProfit(
  kind: OptionKind,
  spot: number,
  breakeven: number,
  years: number,
  vol: number,
  rate: number,
): number | null {
  if (
    ![spot, breakeven, years, vol, rate].every(Number.isFinite) ||
    spot <= 0 ||
    breakeven <= 0 ||
    years <= 0 ||
    vol <= 0
  )
    return null;
  const d2 = (Math.log(spot / breakeven) + (rate - (vol * vol) / 2) * years) / (vol * Math.sqrt(years));
  const prob = kind === 'call' ? cdf(d2) : cdf(-d2);
  return round(prob * 100);
}

export function selectMarketPrice(
  contract: Pick<TseOptionContract, 'bid' | 'ask' | 'last' | 'close'>,
  basis: TsePriceBasis,
  side: 'buy' | 'sell' = 'buy',
): number {
  if (basis === 'executable') {
    const preferred = side === 'buy' ? contract.ask : contract.bid;
    if (preferred > 0) return preferred;
    return contract.last > 0 ? contract.last : contract.close;
  }
  if (basis === 'last') return contract.last > 0 ? contract.last : contract.close;
  return contract.close > 0 ? contract.close : contract.last;
}

export interface TseOptionAnalytics {
  marketPrice: number;
  moneyness: TseMoneyness;
  intrinsic: number;
  timeValue: number;
  breakeven: number;
  breakevenPct: number;
  spreadPct: number | null;
  leverage: number | null;
  effectiveLeverage: number | null;
  iv: number | null; // decimal e.g. 0.58
  ivPct: number | null; // e.g. 58.0
  theoryPrice: number;
  bubblePct: number | null; // (market - theory) / theory * 100
  delta: number;
  gamma: number;
  theta: number; // IRR per share per calendar day
  vega: number; // IRR per share per +1% vol
  rho: number; // IRR per share per +1% rate
  pop: number | null; // Probability of Profit %
  margin: TseMarginResult;
  deltaEquivalentOi: number; // |delta| * openInterest (SEO Aban 1405 same-risk cap)
}

export function analyzeTseOption(
  contract: TseOptionContract,
  params: TsePricingParams = defaultTsePricing,
): TseOptionAnalytics {
  const spot = contract.underlyingPrice > 0 ? contract.underlyingPrice : contract.underlyingClose;
  const marketPrice = selectMarketPrice(contract, params.priceBasis, 'buy');
  const years = Math.max(contract.daysToExpiry, 0) / 365;
  const state = moneyness(contract.kind, spot, contract.strike);
  const intr = Math.max(0, contract.kind === 'call' ? spot - contract.strike : contract.strike - spot);
  const tv = Math.max(0, marketPrice - intr);
  const feePerShare = marketPrice * params.fees.optionTradeRate;
  const breakeven =
    contract.kind === 'call'
      ? contract.strike + marketPrice + feePerShare
      : Math.max(0, contract.strike - marketPrice - feePerShare);
  const breakevenPct = spot > 0 ? ((breakeven - spot) / spot) * 100 : 0;

  const spreadPct =
    contract.bid > 0 && contract.ask > 0 && contract.ask >= contract.bid
      ? ((contract.ask - contract.bid) / contract.ask) * 100
      : null;

  const iv =
    years > 0 && marketPrice > 0
      ? impliedVolatility(contract.kind, spot, contract.strike, years, params.riskFreeRate, marketPrice)
      : null;

  // Theoretical price uses historicalVol; Greeks use IV when available so sensitivities match live market
  const theory = blackScholes(
    contract.kind,
    spot,
    contract.strike,
    years,
    params.historicalVol,
    params.riskFreeRate,
  );
  const greeks =
    iv !== null ? blackScholes(contract.kind, spot, contract.strike, years, iv, params.riskFreeRate) : theory;

  const bubblePct =
    theory.price > 0 && marketPrice > 0 ? ((marketPrice - theory.price) / theory.price) * 100 : null;
  const leverage = marketPrice > 0 && spot > 0 ? spot / marketPrice : null;
  const effectiveLeverage = leverage !== null ? Math.abs(greeks.delta) * leverage : null;
  const pop = probabilityOfProfit(
    contract.kind,
    spot,
    breakeven,
    years,
    iv ?? params.historicalVol,
    params.riskFreeRate,
  );

  const sellPremium = contract.bid > 0 ? contract.bid : marketPrice;
  const margin = calculateTseMargin({
    kind: contract.kind,
    spot: contract.underlyingClose > 0 ? contract.underlyingClose : spot,
    strike: contract.strike,
    premium: sellPremium,
    closingPremium: contract.close > 0 ? contract.close : sellPremium,
    contractSize: contract.contractSize,
    contracts: 1,
    params: params.margin,
  });

  return {
    marketPrice,
    moneyness: state,
    intrinsic: Math.round(intr),
    timeValue: Math.round(tv),
    breakeven: Math.round(breakeven),
    breakevenPct: round(breakevenPct),
    spreadPct: spreadPct === null ? null : round(spreadPct),
    leverage: leverage === null ? null : round(leverage),
    effectiveLeverage: effectiveLeverage === null ? null : round(effectiveLeverage),
    iv,
    ivPct: iv === null ? null : round(iv * 100),
    theoryPrice: Math.round(theory.price),
    bubblePct: bubblePct === null ? null : round(bubblePct),
    delta: round(greeks.delta),
    gamma: round(greeks.gamma),
    theta: round(greeks.theta),
    vega: round(greeks.vega),
    rho: round(greeks.rho),
    pop,
    margin,
    deltaEquivalentOi: Math.round(Math.abs(greeks.delta) * contract.openInterest),
  };
}

export interface CoveredCallResult {
  shares: number;
  stockCostWithFee: number;
  callProceedsNet: number;
  netCapital: number; // total cash committed in IRR
  breakeven: number; // per share
  downsideProtectionPct: number;
  profitIfExercised: number;
  returnIfExercisedPct: number;
  monthlyReturnPct: number;
  annualizedReturnPct: number;
  profitIfFlat: number;
  returnIfFlatPct: number;
  cashMarginRequired: 0;
  vsRiskFreeSpreadPct: number; // annualizedReturnPct - riskFreeRate*100
}

export function calculateCoveredCall(input: {
  spot: number;
  strike: number;
  callPremium: number; // sell price (bid) per share
  daysToExpiry: number;
  contractSize: number;
  contracts?: number;
  assetType?: TseAssetType;
  riskFreeRate?: number;
  fees?: TseFeeSchedule;
}): CoveredCallResult {
  const {
    spot,
    strike,
    callPremium,
    daysToExpiry,
    contractSize,
    contracts = 1,
    assetType = 'stock',
    riskFreeRate = defaultTsePricing.riskFreeRate,
    fees = defaultTseFees,
  } = input;
  const shares = contractSize * contracts;
  const stockGross = spot * shares;
  const stockBuyFee = underlyingTradeFee(spot, shares, 'buy', assetType, fees);
  const stockCostWithFee = stockGross + stockBuyFee;

  const callGross = callPremium * shares;
  const callSellFee = optionTradeFee(callPremium, contractSize, contracts, fees);
  const callProceedsNet = callGross - callSellFee;

  const netCapital = Math.max(1, stockCostWithFee - callProceedsNet);
  const breakeven = netCapital / shares;
  const downsideProtectionPct = spot > 0 ? ((spot - breakeven) / spot) * 100 : 0;

  // If exercised at expiry (S_T >= K): seller delivers shares at K and pays exercise fee (+ stock sell tax if physical)
  const exerciseFee = optionExerciseFee(strike, contractSize, contracts, fees);
  const deliveryTax = assetType === 'stock' ? Math.round(strike * shares * 0.005) : 0;
  const exercisedProceeds = strike * shares - exerciseFee - deliveryTax;
  const profitIfExercised = exercisedProceeds - netCapital;
  const returnIfExercisedPct = (profitIfExercised / netCapital) * 100;

  const days = Math.max(daysToExpiry, 1);
  const monthlyReturnPct = (returnIfExercisedPct / days) * 30;
  const annualizedReturnPct = (returnIfExercisedPct / days) * 365;

  // If spot stays flat at expiry: if spot >= strike it gets exercised; otherwise call expires worthless & shares remain worth spot
  const profitIfFlat =
    spot >= strike
      ? profitIfExercised
      : spot * shares - underlyingTradeFee(spot, shares, 'sell', assetType, fees) - netCapital;
  const returnIfFlatPct = (profitIfFlat / netCapital) * 100;

  return {
    shares,
    stockCostWithFee: Math.round(stockCostWithFee),
    callProceedsNet: Math.round(callProceedsNet),
    netCapital: Math.round(netCapital),
    breakeven: Math.round(breakeven),
    downsideProtectionPct: round(downsideProtectionPct),
    profitIfExercised: Math.round(profitIfExercised),
    returnIfExercisedPct: round(returnIfExercisedPct),
    monthlyReturnPct: round(monthlyReturnPct),
    annualizedReturnPct: round(annualizedReturnPct),
    profitIfFlat: Math.round(profitIfFlat),
    returnIfFlatPct: round(returnIfFlatPct),
    cashMarginRequired: 0,
    vsRiskFreeSpreadPct: round(annualizedReturnPct - riskFreeRate * 100),
  };
}

export interface TseChainRow {
  strike: number;
  call: TseOptionContract | null;
  put: TseOptionContract | null;
}

export function buildOptionChain(
  contracts: TseOptionContract[],
  underlyingSymbol: string,
  expiryDate?: string,
): TseChainRow[] {
  const filtered = contracts.filter(
    c => c.underlyingSymbol === underlyingSymbol && (!expiryDate || c.expiryDate === expiryDate),
  );
  const map = new Map<number, TseChainRow>();
  for (const c of filtered) {
    const existing = map.get(c.strike) ?? { strike: c.strike, call: null, put: null };
    if (c.kind === 'call') existing.call = c;
    else existing.put = c;
    map.set(c.strike, existing);
  }
  return [...map.values()].sort((a, b) => a.strike - b.strike);
}

export interface TseChainSummary {
  totalContracts: number;
  callValue: number;
  putValue: number;
  pcrValue: number | null; // Put-to-Call Ratio by traded value
  callOi: number;
  putOi: number;
  pcrOi: number | null; // Put-to-Call Ratio by open interest
  maxPainStrike: number | null;
}

/**
 * Computes Put-Call Ratios and Max Pain strike (the expiry price minimizing total option payout).
 */
export function summarizeTseChain(contracts: TseOptionContract[]): TseChainSummary {
  let callValue = 0;
  let putValue = 0;
  let callOi = 0;
  let putOi = 0;
  const strikes = new Set<number>();

  for (const c of contracts) {
    strikes.add(c.strike);
    if (c.kind === 'call') {
      callValue += c.value;
      callOi += c.openInterest;
    } else {
      putValue += c.value;
      putOi += c.openInterest;
    }
  }

  let maxPainStrike: number | null = null;
  let minPayout = Infinity;
  if (callOi + putOi > 0 && strikes.size > 0) {
    for (const candidate of [...strikes].sort((a, b) => a - b)) {
      let payout = 0;
      for (const c of contracts) {
        if (c.openInterest <= 0) continue;
        const intr =
          c.kind === 'call' ? Math.max(0, candidate - c.strike) : Math.max(0, c.strike - candidate);
        payout += intr * c.openInterest * c.contractSize;
      }
      if (payout < minPayout) {
        minPayout = payout;
        maxPainStrike = candidate;
      }
    }
  }

  return {
    totalContracts: contracts.length,
    callValue,
    putValue,
    pcrValue: callValue > 0 ? round(putValue / callValue) : null,
    callOi,
    putOi,
    pcrOi: callOi > 0 ? round(putOi / callOi) : null,
    maxPainStrike,
  };
}

export function tseSessionStatus(now: number): {
  open: boolean;
  phase: 'preopen' | 'open' | 'closed';
  label: string;
} {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tehran',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map(p => [p.type, p.value]),
  );
  const weekday = parts.weekday;
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const isWorkday = weekday !== 'Thu' && weekday !== 'Fri';
  if (!isWorkday) return { open: false, phase: 'closed', label: 'تعطیلات پایان هفتهٔ بورس' };
  if (minutes >= 525 && minutes < 540)
    return { open: false, phase: 'preopen', label: 'پیش‌گشایش (۰۸:۴۵ تا ۰۹:۰۰)' };
  if (minutes >= 540 && minutes < 750)
    return { open: true, phase: 'open', label: 'بازار بورس ایران باز است' };
  return { open: false, phase: 'closed', label: 'خارج از ساعت معاملات (۰۹:۰۰ تا ۱۲:۳۰)' };
}

const numField = (row: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  }
  return 0;
};

const strField = (row: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) {
    const v = row[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return '';
};

const formatTseDate = (raw: string) => {
  const clean = raw.replace(/[^0-9/-]/g, '');
  if (/^\d{8}$/.test(clean)) return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
  return raw.trim();
};

/**
 * Parses official TSETMC `GetInstrumentOptionMarketWatch` JSON payload into validated contracts.
 * Handles both paired horizontal rows (`_C` / `_P`) and flat rows. Never invents prices.
 */
export function parseTseOptionWatch(
  payload: unknown,
  now = Date.now(),
  flow: 1 | 2 = 1,
): TseOptionContract[] {
  const root =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(root?.instrumentOptMarketWatch)
      ? root.instrumentOptMarketWatch
      : Array.isArray(root?.data)
        ? root.data
        : null;
  if (!list) return [];

  const result: TseOptionContract[] = [];
  const seen = new Set<string>();

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;

    const strike = numField(r, 'strikePrice', 'StrikePrice', 'strike');
    const reportedContractSize = numField(r, 'contractSize', 'ContractSize', 'cSize');
    const contractSizeVerified = Number.isSafeInteger(reportedContractSize) && reportedContractSize > 0;
    // Keep a documented legacy fallback for analytics only; trading rejects unverified sizes.
    const contractSize = contractSizeVerified ? reportedContractSize : 1000;
    const daysToExpiry = Math.max(0, Math.round(numField(r, 'remainedDay', 'RemainedDay', 'daysToExpiry')));
    const expiryDate = formatTseDate(strField(r, 'endDate', 'EndDate', 'expiryDate', 'beginDate'));
    const underlyingInsCode = strField(r, 'uaInsCode', 'UAInsCode', 'insCode_UA', 'underlyingInsCode');
    const underlyingSymbol = strField(
      r,
      'lval30_UA',
      'lVal18AFC_UA',
      'uaSymbol',
      'underlyingSymbol',
      'lVal18AFC_U',
    ).replace(/\s+/g, ' ');
    const underlyingPrice = numField(
      r,
      'pDrCotVal_UA',
      'uaLastPrice',
      'underlyingPrice',
      'pClosing_UA',
      'uaClosePrice',
    );
    const underlyingClose = numField(r, 'pClosing_UA', 'uaClosePrice', 'underlyingClose') || underlyingPrice;

    if (strike <= 0 || underlyingPrice <= 0 || !underlyingSymbol) continue;

    const pushLeg = (kind: OptionKind, suffix: '_C' | '_P' | '') => {
      const insCode = strField(
        r,
        `insCode${suffix}`,
        `InsCode${suffix}`,
        suffix === '_C' ? 'insCodeC' : suffix === '_P' ? 'insCodeP' : 'insCode',
      );
      const symbol = strField(
        r,
        `lVal18AFC${suffix}`,
        `lval18AFC${suffix}`,
        suffix === '_C' ? 'symbolC' : suffix === '_P' ? 'symbolP' : 'symbol',
      );
      if (!symbol) return;
      const key = `${insCode || symbol}:${kind}`;
      if (seen.has(key)) return;
      seen.add(key);

      const name = strField(r, `lVal30${suffix}`, `lval30${suffix}`, `name${suffix}`) || symbol;
      const bid = Math.max(
        0,
        numField(r, `pMeDem${suffix}`, `bid${suffix}`, `pMeDem${suffix.replace('_', '')}`),
      );
      const bidQty = Math.max(0, numField(r, `qTitMeDem${suffix}`, `bidQty${suffix}`));
      const ask = Math.max(
        0,
        numField(r, `pMeOf${suffix}`, `ask${suffix}`, `pMeOf${suffix.replace('_', '')}`),
      );
      const askQty = Math.max(0, numField(r, `qTitMeOf${suffix}`, `askQty${suffix}`));
      const last = Math.max(0, numField(r, `pDrCotVal${suffix}`, `last${suffix}`));
      const close = Math.max(0, numField(r, `pClosing${suffix}`, `close${suffix}`));
      const volume = Math.max(0, numField(r, `qTotTran5J${suffix}`, `volume${suffix}`));
      const value = Math.max(0, numField(r, `qTotCap${suffix}`, `value${suffix}`));
      const trades = Math.max(0, numField(r, `zTotTran${suffix}`, `trades${suffix}`));
      const openInterest = Math.max(0, numField(r, `oP${suffix}`, `buyOP${suffix}`, `openInterest${suffix}`));

      result.push({
        insCode: insCode || symbol,
        symbol,
        name,
        kind,
        underlyingInsCode,
        underlyingSymbol,
        underlyingPrice,
        underlyingClose,
        strike,
        contractSize,
        contractSizeVerified,
        expiryDate,
        daysToExpiry,
        bid,
        bidQty,
        ask,
        askQty,
        last,
        close,
        volume,
        value,
        trades,
        openInterest,
        flow,
        at: now,
      });
    };

    const hasPaired =
      Boolean(strField(r, 'lVal18AFC_C', 'lval18AFC_C', 'insCode_C')) ||
      Boolean(strField(r, 'lVal18AFC_P', 'lval18AFC_P', 'insCode_P'));

    if (hasPaired) {
      pushLeg('call', '_C');
      pushLeg('put', '_P');
    } else {
      const sym = strField(r, 'lVal18AFC', 'symbol');
      const explicitKind = strField(r, 'kind', 'type').toLowerCase();
      const kind: OptionKind = explicitKind === 'put' || sym.startsWith('ط') ? 'put' : 'call';
      pushLeg(kind, '');
    }
  }

  return result;
}
