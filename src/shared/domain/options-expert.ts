import type { Bar, OptionKind } from './types';
import type { TseOptionContract } from './tse';
import { analyzeTseOption, calculateCoveredCall, calculateTseMargin, defaultTsePricing, summarizeTseChain } from './tse';
import { expirationPnl } from './option-payoff';
import type { PayoffLeg } from './option-payoff';
import { computeTechnicals, historicalVolatilityPct } from './technical';
import type { SymbolAnalysis } from './symbol-analysis';
import { round } from './calc';

/**
 * "Options expert" engine: scans every underlying that has a live option chain and
 * proposes concrete, priced multi-leg strategies (Iran TSE rules only).
 * Paper-analysis only — every leg uses executable bid/ask, nothing is routed to a broker.
 * Fail-closed: unverified contract size, crossed/wide/stale quotes are never recommended.
 */

export type ExpertStrategyId =
  | 'long-call'
  | 'long-put'
  | 'covered-call'
  | 'short-put'
  | 'call-spread'
  | 'put-spread'
  | 'long-straddle'
  | 'short-strangle'
  | 'long-strangle'
  | 'iron-condor'
  | 'call-butterfly'
  | 'collar'
  | 'risk-reversal';

export interface ExpertLeg {
  qty: number;
  symbol: string;
  kind: OptionKind;
  strike: number;
  expiryDate: string;
  daysToExpiry: number;
  side: 'buy' | 'sell';
  executablePrice: number; // ask for buys, bid for sells
  bid: number;
  ask: number;
}

export interface ExpertRecommendation {
  id: ExpertStrategyId;
  titleFa: string;
  directionFa: string;
  underlyingSymbol: string;
  spot: number;
  legs: ExpertLeg[];
  /** Buy premiums minus sell premiums, per share (negative = net credit received). */
  netDebitPerShare: number;
  netDebitPerContract: number;
  contractSize: number;
  maxLossPerContract: number;
  maxProfitPerContract: number;
  breakevens: number[];
  marginPerContract: number | null;
  score: number; // 0-100
  reasonsFa: string[];
  risksFa: string[];
  netDeltaPerShare: number;
  netThetaPerShare: number;
}

export interface ExpertUnderlyingReport {
  underlyingSymbol: string;
  spot: number;
  trendFa: SymbolAnalysis['trendFa'];
  analysisScore: number | null;
  hvPct: number | null;
  atmIvPct: number | null;
  ivVsHv: number | null;
  pcrOi: number | null;
  maxPainStrike: number | null;
  contractsConsidered: number;
  recommendations: ExpertRecommendation[];
}

export interface ExpertOptions {
  now?: number;
  /** Reject legs whose (ask-bid)/mid exceeds this percent. */
  maxSpreadPct?: number;
  minDaysToExpiry?: number;
  /** Quote freshness tolerance (ms). Contracts with at<=0 skip the check. */
  freshTtlMs?: number;
  riskFreeRate?: number;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const fmt1 = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : n.toFixed(1));
const fmt2 = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : n.toFixed(2));

interface Legged {
  contract: TseOptionContract;
  side: 'buy' | 'sell';
  price: number;
  qty?: number;
}

function spreadPctOf(c: TseOptionContract): number | null {
  if (!(c.bid > 0) || !(c.ask >= c.bid)) return null;
  const mid = (c.bid + c.ask) / 2;
  return mid > 0 ? ((c.ask - c.bid) / mid) * 100 : null;
}

function eligible(c: TseOptionContract, now: number, o: Required<Omit<ExpertOptions, 'now'>>): boolean {
  if (!c.contractSizeVerified || !Number.isSafeInteger(c.contractSize) || c.contractSize <= 0) return false;
  if (!(c.bid > 0) || !(c.ask >= c.bid) || !(c.strike > 0)) return false;
  if (c.daysToExpiry < o.minDaysToExpiry) return false;
  const sp = spreadPctOf(c);
  if (sp === null || sp > o.maxSpreadPct) return false;
  if (c.at > 0 && (now - c.at > o.freshTtlMs || c.at - now > 5000)) return false;
  return true;
}

function expiryKey(c: TseOptionContract): string {
  return c.expiryDate || `d${c.daysToExpiry}`;
}

/** Expiry bucket nearest to ~30 days, preferring 14-60 days (enough time value, not dead theta). */
function chooseExpiry(contracts: TseOptionContract[]): string | null {
  const byKey = new Map<string, number>();
  for (const c of contracts) byKey.set(expiryKey(c), c.daysToExpiry);
  const entries = [...byKey.entries()];
  if (!entries.length) return null;
  const sweet = entries.filter(([, d]) => d >= 14 && d <= 60);
  const pool = sweet.length ? sweet : entries;
  return pool.sort((a, b) => Math.abs(a[1] - 30) - Math.abs(b[1] - 30))[0][0];
}

function pick(
  contracts: TseOptionContract[],
  kind: OptionKind,
  targetStrike: number,
  expiry: string,
): TseOptionContract | null {
  const pool = contracts.filter(c => c.kind === kind && expiryKey(c) === expiry);
  if (!pool.length) return null;
  return [...pool].sort(
    (a, b) =>
      Math.abs(a.strike - targetStrike) - Math.abs(b.strike - targetStrike) ||
      (b.volume + b.openInterest) - (a.volume + a.openInterest),
  )[0];
}

function liquidityScore(legs: Legged[]): number {
  let score = 0;
  for (const leg of legs) {
    const sp = spreadPctOf(leg.contract) ?? 100;
    score += clamp(1 - sp / 20, 0, 1) * 14;
    score += clamp(Math.log10(leg.contract.openInterest + leg.contract.volume + 1) / 4, 0, 1) * 6;
  }
  return clamp(score / Math.max(1, legs.length), 0, 20);
}

function expiryScore(days: number): number {
  if (days >= 21 && days <= 45) return 15;
  if (days >= 14 && days <= 60) return 11;
  if (days >= 7) return 5;
  return 0;
}

function buildRecommendation(args: {
  id: ExpertStrategyId;
  titleFa: string;
  directionFa: string;
  underlyingSymbol: string;
  spot: number;
  legged: Legged[];
  scoreBase: number;
  reasonsFa: string[];
  risksFa: string[];
  marginPerContract: number | null;
  riskFreeRate: number;
}): ExpertRecommendation | null {
  const { legged, spot } = args;
  if (!legged.length) return null;
  const size = legged[0].contract.contractSize;
  if (!legged.every(l => l.contract.contractSize === size)) return null;

  const legs: ExpertLeg[] = legged.map(l => ({
    qty: l.qty ?? 1,
    symbol: l.contract.symbol,
    kind: l.contract.kind,
    strike: l.contract.strike,
    expiryDate: l.contract.expiryDate,
    daysToExpiry: l.contract.daysToExpiry,
    side: l.side,
    executablePrice: l.price,
    bid: l.contract.bid,
    ask: l.contract.ask,
  }));
  const netDebitPerShare = round(
    legged.reduce((a, l) => a + (l.side === 'buy' ? 1 : -1) * (l.qty ?? 1) * l.price, 0),
  );

  const payoffLegs: PayoffLeg[] = legged.map(l => ({
    instrument: l.contract.kind,
    side: l.side === 'buy' ? 'long' : 'short',
    quantity: l.qty ?? 1,
    strike: l.contract.strike,
    entryPrice: l.price,
    multiplier: size,
  }));
  // Scan expiry P/L on a grid wide enough to expose tails of short-premium structures.
  const grid: number[] = [];
  const top = spot * 3;
  for (let i = 0; i <= 60; i++) grid.push((top * i) / 60);
  const pnls = grid.map(p => expirationPnl(payoffLegs, p));
  const maxProfitPerContract = Math.round(Math.max(...pnls));
  const maxLossPerContract = Math.round(Math.min(...pnls));
  const breakevens: number[] = [];
  for (let i = 1; i < grid.length; i++) {
    if ((pnls[i - 1] < 0 && pnls[i] >= 0) || (pnls[i - 1] > 0 && pnls[i] <= 0)) {
      const span = pnls[i] - pnls[i - 1];
      const x = span === 0 ? grid[i] : grid[i - 1] + ((grid[i] - grid[i - 1]) * -pnls[i - 1]) / span;
      breakevens.push(Math.round(x));
    }
  }

  let netDelta = 0;
  let netTheta = 0;
  for (const l of legged) {
    const an = analyzeTseOption(l.contract, { ...defaultTsePricing, riskFreeRate: args.riskFreeRate });
    const dir = (l.side === 'buy' ? 1 : -1) * (l.qty ?? 1);
    netDelta += dir * an.delta;
    netTheta += dir * an.theta;
  }

  return {
    id: args.id,
    titleFa: args.titleFa,
    directionFa: args.directionFa,
    underlyingSymbol: args.underlyingSymbol,
    spot,
    legs,
    netDebitPerShare,
    netDebitPerContract: round(netDebitPerShare * size),
    contractSize: size,
    maxLossPerContract,
    maxProfitPerContract,
    breakevens,
    marginPerContract: args.marginPerContract === null ? null : Math.round(args.marginPerContract),
    score: Math.round(clamp(args.scoreBase, 0, 100)),
    reasonsFa: args.reasonsFa,
    risksFa: args.risksFa,
    netDeltaPerShare: round(netDelta),
    netThetaPerShare: round(netTheta),
  };
}

export function analyzeUnderlyingForExpert(input: {
  underlyingSymbol: string;
  spot: number;
  contracts: TseOptionContract[];
  bars?: Bar[];
  analysis?: SymbolAnalysis | null;
  options?: ExpertOptions;
}): ExpertUnderlyingReport {
  const o: Required<Omit<ExpertOptions, 'now'>> = {
    maxSpreadPct: input.options?.maxSpreadPct ?? 18,
    minDaysToExpiry: input.options?.minDaysToExpiry ?? 7,
    freshTtlMs: input.options?.freshTtlMs ?? 300000,
    riskFreeRate: input.options?.riskFreeRate ?? defaultTsePricing.riskFreeRate,
  };
  const now = input.options?.now ?? Date.now();
  const spot = input.spot > 0 ? input.spot : (input.contracts[0]?.underlyingPrice ?? 0);
  const chain = summarizeTseChain(input.contracts);
  const clean = input.contracts.filter(c => eligible(c, now, o));

  const bars = input.bars ?? [];
  const hvPct = bars.length >= 21 ? historicalVolatilityPct(bars, 60) ?? historicalVolatilityPct(bars, 20) : null;
  const tech = bars.length >= 60 ? computeTechnicals(bars) : null;
  const trendFa: SymbolAnalysis['trendFa'] =
    input.analysis?.trendFa ??
    (tech
      ? tech.sma200 !== null && tech.lastClose < tech.sma200
        ? 'نزولی'
        : tech.sma50 !== null && tech.lastClose > tech.sma50
          ? 'صعودی'
          : 'خنثی'
      : 'نامشخص');
  const analysisScore = input.analysis?.score ?? null;

  const expiry = chooseExpiry(clean);
  const recs: ExpertRecommendation[] = [];
  let atmIvPct: number | null = null;

  if (expiry && spot > 0) {
    const atmCall = pick(clean, 'call', spot, expiry);
    const atmPut = pick(clean, 'put', spot, expiry);
    const ivs = [atmCall, atmPut]
      .filter((c): c is TseOptionContract => c !== null)
      .map(c => analyzeTseOption(c, { ...defaultTsePricing, riskFreeRate: o.riskFreeRate }).ivPct)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    atmIvPct = ivs.length ? round(ivs.reduce((a, b) => a + b, 0) / ivs.length) : null;
    const ivVsHv = atmIvPct !== null && hvPct && hvPct > 0 ? round(atmIvPct / hvPct) : null;

    const bullish = trendFa === 'صعودی' || (analysisScore !== null && analysisScore >= 58);
    const bearish = trendFa === 'نزولی' || (analysisScore !== null && analysisScore <= 38);
    const trendAlign = bullish || bearish ? 30 : 10;
    const ivCheapScore =
      ivVsHv === null ? 8 : ivVsHv <= 0.9 ? 20 : ivVsHv <= 1.1 ? 14 : ivVsHv <= 1.3 ? 7 : 2;
    const ivRichScore =
      ivVsHv === null ? 8 : ivVsHv >= 1.35 ? 20 : ivVsHv >= 1.15 ? 14 : ivVsHv >= 1.0 ? 8 : 2;

    const daysOf = (c: TseOptionContract | null) => c?.daysToExpiry ?? 0;
    const mk = (
      id: ExpertStrategyId,
      titleFa: string,
      directionFa: string,
      legged: Legged[],
      scoreBase: number,
      reasonsFa: string[],
      risksFa: string[],
      marginPerContract: number | null,
    ) => {
      const r = buildRecommendation({
        id,
        titleFa,
        directionFa,
        underlyingSymbol: input.underlyingSymbol,
        spot,
        legged,
        scoreBase,
        reasonsFa,
        risksFa,
        marginPerContract,
        riskFreeRate: o.riskFreeRate,
      });
      if (r) recs.push(r);
    };

    // 1) Long premium, directional
    if (bullish) {
      for (const mult of [1.0, 1.05]) {
        const c = pick(clean, 'call', spot * mult, expiry);
        if (!c) continue;
        const legged: Legged[] = [{ contract: c, side: 'buy', price: c.ask }];
        mk(
          'long-call',
          'خرید اختیار خرید (Long Call)',
          'صعودی',
          legged,
          trendAlign + ivCheapScore + liquidityScore(legged) + expiryScore(daysOf(c)) + (mult === 1 ? 12 : 9),
          [
            `جهت روند ${trendFa} با خرید کال هم‌جهت است`,
            `IV ضمنی ATM ≈ ${fmt1(atmIvPct)}٪ در برابر HV ${fmt1(hvPct)}٪ (نسبت ${fmt2(ivVsHv)})`,
            `اسپرد ${spreadPctOf(c)?.toFixed(1) ?? '—'}٪؛ استراتژی تک‌پایه با حداکثر زیان مشخص`,
          ],
          ['افت زمانی و سقوط قیمت پایه: حداکثر زیان هر قرارداد ≈ پرمیوم پرداختی + کارمزد', 'IV بالاتر از HV، خرید پریمیوم را گران می‌کند'],
          null,
        );
      }
    }
    if (bearish) {
      for (const mult of [1.0, 0.95]) {
        const c = pick(clean, 'put', spot * mult, expiry);
        if (!c) continue;
        const legged: Legged[] = [{ contract: c, side: 'buy', price: c.ask }];
        mk(
          'long-put',
          'خرید اختیار فروش (Long Put)',
          'نزولی',
          legged,
          trendAlign + ivCheapScore + liquidityScore(legged) + expiryScore(daysOf(c)) + (mult === 1 ? 12 : 9),
          [
            `جهت روند ${trendFa} با خرید پوت هم‌جهت است`,
            `IV ضمنی ATM ≈ ${fmt1(atmIvPct)}٪ در برابر HV ${fmt1(hvPct)}٪ (نسبت ${fmt2(ivVsHv)})`,
            `اسپرد ${spreadPctOf(c)?.toFixed(1) ?? '—'}٪؛ حداکثر زیان = پرمیوم + کارمزد`,
          ],
          ['افت زمانی در صورت خنثی ماندن قیمت، ارزش پوت را می‌خورد', 'IV بالاتر از HV، خرید پریمیوم را گران می‌کند'],
          null,
        );
      }
    }

    // 2) Defined-risk spreads when premium is expensive
    if (bullish && ivVsHv !== null && ivVsHv > 1.05) {
      const buy = pick(clean, 'call', spot, expiry);
      const sell = pick(clean, 'call', spot * 1.1, expiry);
      if (buy && sell && sell.strike > buy.strike) {
        const legged: Legged[] = [
          { contract: buy, side: 'buy', price: buy.ask },
          { contract: sell, side: 'sell', price: sell.bid },
        ];
        mk(
          'call-spread',
          'اسپرد صعودی کال (Bull Call Spread)',
          'صعودی محدود',
          legged,
          trendAlign + ivRichScore + liquidityScore(legged) + expiryScore(daysOf(buy)) + 8,
          [`IV نسبت به HV گران است (${ivVsHv}×)؛ فروش کال بالاتر هزینه را کم می‌کند`, 'ریسک و سود هر دو محدود و از پیش مشخص‌اند'],
          ['سود به سقف اسپرد محدود است', 'در نوسان کم، هر دو پا بی‌ارزش می‌شوند'],
          null,
        );
      }
    }
    if (bearish && ivVsHv !== null && ivVsHv > 1.05) {
      const buy = pick(clean, 'put', spot, expiry);
      const sell = pick(clean, 'put', spot * 0.9, expiry);
      if (buy && sell && sell.strike < buy.strike) {
        const legged: Legged[] = [
          { contract: buy, side: 'buy', price: buy.ask },
          { contract: sell, side: 'sell', price: sell.bid },
        ];
        mk(
          'put-spread',
          'اسپرد نزولی پوت (Bear Put Spread)',
          'نزولی محدود',
          legged,
          trendAlign + ivRichScore + liquidityScore(legged) + expiryScore(daysOf(buy)) + 8,
          [`IV نسبت به HV گران است (${ivVsHv}×)؛ فروش پوت پایین‌تر هزینه را کم می‌کند`, 'ریسک و سود محدود'],
          ['سود به سقف اسپرد محدود است'],
          null,
        );
      }
    }

    // 3) Premium selling (only when not fighting the trend)
    if (!bearish) {
      const c = pick(clean, 'call', spot * 1.05, expiry);
      if (c && c.daysToExpiry >= 14) {
        const legged: Legged[] = [{ contract: c, side: 'sell', price: c.bid }];
        const cc = calculateCoveredCall({
          spot,
          strike: c.strike,
          callPremium: c.bid,
          daysToExpiry: c.daysToExpiry,
          contractSize: c.contractSize,
          riskFreeRate: o.riskFreeRate,
        });
        mk(
          'covered-call',
          'فروش کال پوششی (Covered Call)',
          'خنثی تا صعودی ملایم',
          legged,
          ivRichScore + liquidityScore(legged) + expiryScore(c.daysToExpiry) + 18 + (cc.annualizedReturnPct > o.riskFreeRate * 100 ? 10 : 0),
          [
            `دریافت پرمیوم ${c.bid} ریال به ازای هر سهم؛ محافظت نزولی در صورت اعمال نشدن ≈ ${fmt1(cc.downsideProtectionPct)}%`,
            `بازده سالانه‌شده در صورت اعمال ≈ ${fmt1(cc.annualizedReturnPct)}% (قبل از کسر ریسک سقوط سهم)`,
            'وجه تضمین نقدی کال پوششی طبق مقررات ۱۴۰۴ صفر است (نیازمند نگهداری سهام پایه)',
          ],
          ['فعلاً فقط اگر سهام پایه را دارید؛ در صورت رشد شدید قیمت، سود سهم به استرایک محدود می‌شود', 'پرمیوم دریافتی افت شدید قیمت را پوشش نمی‌دهد'],
          0,
        );
      }
    }
    if (!bearish) {
      const c = pick(clean, 'put', spot * 0.95, expiry);
      if (c && c.daysToExpiry >= 14) {
        const legged: Legged[] = [{ contract: c, side: 'sell', price: c.bid }];
        const margin = calculateTseMargin({
          kind: 'put',
          spot,
          strike: c.strike,
          premium: c.bid,
          closingPremium: c.close > 0 ? c.close : c.bid,
          contractSize: c.contractSize,
        });
        const an = analyzeTseOption(c, { ...defaultTsePricing, riskFreeRate: o.riskFreeRate });
        mk(
          'short-put',
          'فروش اختیار فروش با وجه تضمین (Short Put)',
          'خنثی تا صعودی ملایم',
          legged,
          ivRichScore + liquidityScore(legged) + expiryScore(c.daysToExpiry) + 12 + (an.pop !== null && an.pop >= 70 ? 10 : 0),
          [
            `پرمیوم دریافتی ${c.bid} ریال؛ احتمال سود ریسک‌خنثی (POP) ≈ ${fmt1(an.pop)}٪`,
            `وجه تضمین اولیه هر قرارداد ≈ ${margin.initialPerContract} ریال (فرمول سازمان بورس ۱۴۰۴)`,
          ],
          ['در افت شدید قیمت پایه زیان می‌تواند چند برابر پرمیوم شود؛ وجه تضمین و کال‌مارجین ۷۰٪ را جدی بگیرید'],
          margin.initialPerContract,
        );
      }
    }

    // 4) Volatility structures
    if (ivVsHv !== null && ivVsHv <= 0.9) {
      const call = pick(clean, 'call', spot, expiry);
      const put = pick(clean, 'put', spot, expiry);
      if (call && put && call.strike === put.strike) {
        const legged: Legged[] = [
          { contract: call, side: 'buy', price: call.ask },
          { contract: put, side: 'buy', price: put.ask },
        ];
        mk(
          'long-straddle',
          'استرادل خرید (Long Straddle)',
          'نوسانی (بدون جهت)',
          legged,
          ivCheapScore + liquidityScore(legged) + expiryScore(daysOf(call)) + 16,
          [`IV (${fmt1(atmIvPct)}٪) پایین‌تر از HV (${fmt1(hvPct)}٪) است؛ نوسان بزرگ می‌تواند هزینه استرادل را جبران کند`, 'جهت حرکت مهم نیست، بزرگی حرکت مهم است'],
          ['اگر قیمت تا سررسید نزدیک استرایک بماند، کل پرمیوم دو پا از دست می‌رود (تتای بالا)'],
          null,
        );
      }
    }
    if (ivVsHv !== null && ivVsHv >= 1.3 && trendFa === 'خنثی') {
      const call = pick(clean, 'call', spot * 1.07, expiry);
      const put = pick(clean, 'put', spot * 0.93, expiry);
      if (call && put) {
        const legged: Legged[] = [
          { contract: call, side: 'sell', price: call.bid },
          { contract: put, side: 'sell', price: put.bid },
        ];
        const m1 = calculateTseMargin({ kind: 'call', spot, strike: call.strike, premium: call.bid, contractSize: call.contractSize });
        const m2 = calculateTseMargin({ kind: 'put', spot, strike: put.strike, premium: put.bid, contractSize: put.contractSize });
        mk(
          'short-strangle',
          'استرنگل فروش (Short Strangle) — پرریسک',
          'خنثی (فروش نوسان)',
          legged,
          clamp(ivRichScore + liquidityScore(legged) + expiryScore(daysOf(call)) - 12, 0, 70),
          [`IV ${fmt2(ivVsHv)} برابر HV است؛ بازار برای نوسان آینده بیش‌ازحد قیمت گذاشته (به فرض مدل)`],
          [
            'ریسک نامحدود در جهت حرکت شدید؛ حداکثر زیان جدول محدود به بازه بررسی است، زیان واقعی می‌تواند بزرگ‌تر باشد',
            'نیازمند وجه تضمین دو پا و پایش روزانه؛ برای شروع گزینهٔ مناسبی نیست',
          ],
          m1.initialPerContract + m2.initialPerContract,
        );
      }
    }

    // 5) Cheaper long-volatility: long strangle (neutral, IV not rich)
    if (ivVsHv !== null && ivVsHv <= 0.95 && trendFa === 'خنثی') {
      const call = pick(clean, 'call', spot * 1.07, expiry);
      const put = pick(clean, 'put', spot * 0.93, expiry);
      if (call && put) {
        const legged: Legged[] = [
          { contract: call, side: 'buy', price: call.ask },
          { contract: put, side: 'buy', price: put.ask },
        ];
        mk(
          'long-strangle',
          'استرنگل خرید (Long Strangle)',
          'نوسانی (بدون جهت)',
          legged,
          ivCheapScore + liquidityScore(legged) + expiryScore(daysOf(call)) + 14,
          [`IV (${fmt1(atmIvPct)}٪) کمتر یا نزدیک HV (${fmt1(hvPct)}٪) است؛ حرکت بزرگ لازم است، جهت نه`, 'ارزان‌تر از استرادل چون هر دو پا OTM هستند'],
          ['اگر قیمت بین دو استرایک بماند، هر دو پرمیوم می‌سوزند'],
          null,
        );
      }
    }

    // 6) Iron condor: defined-risk premium selling in a range (IV rich, neutral)
    if (ivVsHv !== null && ivVsHv >= 1.15 && trendFa === 'خنثی') {
      const sellPut = pick(clean, 'put', spot * 0.95, expiry);
      const buyPut = pick(clean, 'put', spot * 0.88, expiry);
      const sellCall = pick(clean, 'call', spot * 1.05, expiry);
      const buyCall = pick(clean, 'call', spot * 1.12, expiry);
      if (
        sellPut && buyPut && sellCall && buyCall &&
        buyPut.strike < sellPut.strike && sellCall.strike < buyCall.strike
      ) {
        const legged: Legged[] = [
          { contract: buyPut, side: 'buy', price: buyPut.ask },
          { contract: sellPut, side: 'sell', price: sellPut.bid },
          { contract: sellCall, side: 'sell', price: sellCall.bid },
          { contract: buyCall, side: 'buy', price: buyCall.ask },
        ];
        const creditPerShare = sellPut.bid + sellCall.bid - buyPut.ask - buyCall.ask;
        const width = Math.max(buyCall.strike - sellCall.strike, sellPut.strike - buyPut.strike);
        mk(
          'iron-condor',
          'آیرون کندور (Iron Condor)',
          'خنثی — فروش نوسان با ریسک محدود',
          legged,
          clamp(ivRichScore + liquidityScore(legged) + expiryScore(daysOf(sellCall)) + 14, 0, 88),
          [
            `IV ${fmt2(ivVsHv)} برابر HV است؛ بال‌های خریداری‌شده ریسک استرنگل فروش را محدود می‌کنند`,
            `دریافتی خالص تقریبی هر سهم ${Math.round(creditPerShare)} ریال؛ پهنای اسپرد ${Math.round(width)} ریال`,
          ],
          ['در خروج قیمت از بازه، زیان تا سقف اسپرد می‌رسد', 'چهار پا یعنی کارمزد و لغزش بیشتر؛ هر چهار پا باید نقدشونده باشند'],
          Math.max(0, Math.round(width * sellCall.contractSize - creditPerShare * sellCall.contractSize)),
        );
      }
    }

    // 7) Call butterfly: pin to the middle strike (neutral)
    if (trendFa === 'خنثی' && ivVsHv !== null && ivVsHv >= 1.0) {
      const low = pick(clean, 'call', spot * 0.95, expiry);
      const mid = pick(clean, 'call', spot, expiry);
      const high = pick(clean, 'call', spot * 1.05, expiry);
      if (low && mid && high && low.strike < mid.strike && mid.strike < high.strike) {
        const legged: Legged[] = [
          { contract: low, side: 'buy', price: low.ask },
          { contract: mid, side: 'sell', price: mid.bid, qty: 2 },
          { contract: high, side: 'buy', price: high.ask },
        ];
        mk(
          'call-butterfly',
          'باترفلای کال (Call Butterfly)',
          'خنثی — سنجاق روی استرایک میانی',
          legged,
          clamp(ivRichScore + liquidityScore(legged) + expiryScore(daysOf(mid)) + 8, 0, 85),
          ['سود ماکزیمم وقتی قیمت سررسید نزدیک استرایک میانی باشد؛ ریسک محدود به بدهی خالص'],
          ['ناحیهٔ سود باریک است؛ حرکت متوسط قیمت هم می‌تواند ترکیب را بی‌ارزش کند'],
          null,
        );
      }
    }

    // 8) Collar legs for current holders (long put + short call, shares assumed held)
    if (!bearish && ivVsHv !== null && ivVsHv >= 1.0) {
      const put = pick(clean, 'put', spot * 0.95, expiry);
      const call = pick(clean, 'call', spot * 1.05, expiry);
      if (put && call) {
        const legged: Legged[] = [
          { contract: put, side: 'buy', price: put.ask },
          { contract: call, side: 'sell', price: call.bid },
        ];
        const m = calculateTseMargin({ kind: 'call', spot, strike: call.strike, premium: call.bid, contractSize: call.contractSize, covered: true });
        mk(
          'collar',
          'کالر (Collar) — فقط اگر سهم پایه را دارید',
          'خنثی',
          legged,
          clamp(ivRichScore + liquidityScore(legged) + expiryScore(daysOf(call)) + 6, 0, 82),
          ['خرید پوت کف می‌سازد و فروش کال هزینهٔ پوت را کم می‌کند؛ سود هم‌زمان سقف می‌گیرد'],
          ['بدون مالکیت سهام پایه، کال فروخته‌شده پوشش ندارد و این ترکیب کالر نیست'],
          m.initialPerContract,
        );
      }
    }

    // 9) Bullish risk reversal (cheap directional when not euphoric)
    if (bullish && ivVsHv !== null && ivVsHv <= 1.15) {
      const call = pick(clean, 'call', spot * 1.05, expiry);
      const put = pick(clean, 'put', spot * 0.95, expiry);
      if (call && put) {
        const legged: Legged[] = [
          { contract: call, side: 'buy', price: call.ask },
          { contract: put, side: 'sell', price: put.bid },
        ];
        const m = calculateTseMargin({ kind: 'put', spot, strike: put.strike, premium: put.bid, contractSize: put.contractSize });
        mk(
          'risk-reversal',
          'ریسک‌ریورسال صعودی (Risk Reversal)',
          'صعودی',
          legged,
          clamp(trendAlign + ivCheapScore - 4 + liquidityScore(legged) + expiryScore(daysOf(call)), 0, 88),
          ['کال صعودی با فروش پوت پایین‌تر تأمین مالی می‌شود؛ در بسیاری از قیمت‌ها بدهی خالص کم یا اعتباری است'],
          ['در افت شدید، فروش پوت تعهد خرید در استرایک می‌سازد — زیان می‌تواند چند برابر دریافتی باشد'],
          m.initialPerContract,
        );
      }
    }
  }

  const dedup = new Map<string, ExpertRecommendation>();
  for (const r of recs) {
    const key = r.legs.map(l => `${l.side}x${l.qty}:${l.symbol}`).sort().join('|');
    const prev = dedup.get(key);
    if (!prev || r.score > prev.score) dedup.set(key, r);
  }

  return {
    underlyingSymbol: input.underlyingSymbol,
    spot,
    trendFa,
    analysisScore,
    hvPct,
    atmIvPct,
    ivVsHv: atmIvPct !== null && hvPct && hvPct > 0 ? round(atmIvPct / hvPct) : null,
    pcrOi: chain.pcrOi,
    maxPainStrike: chain.maxPainStrike,
    contractsConsidered: clean.length,
    recommendations: [...dedup.values()].sort((a, b) => b.score - a.score),
  };
}

export function rankExpertRecommendations(
  reports: ExpertUnderlyingReport[],
  top = 10,
): ExpertRecommendation[] {
  return reports
    .flatMap(r => r.recommendations)
    .sort((a, b) => b.score - a.score || b.underlyingSymbol.localeCompare(a.underlyingSymbol, 'fa'))
    .slice(0, Math.max(1, top));
}
