import type { OptionKind } from './types';
import type { TseOptionContract } from './tse';
import { analyzeTseOption, calculateTseMargin, defaultTsePricing } from './tse';
import { blackScholes } from './calc';
import { expirationPnl } from './option-payoff';
import type { PayoffLeg } from './option-payoff';
import { round } from './calc';

/**
 * Strategy Builder engine (OptionsVue / OpenBull style):
 * pick a template, an underlying chain, a reference strike and lots — get priced legs,
 * expiry payoff curve, breakevens, margin estimate, net Greeks and an approximate POP.
 * Educational/paper analysis only; executable bid/ask prices, no broker routing.
 * Multi-expiry templates (calendar/diagonal) are valued at the NEAR expiry with the far
 * legs repriced by Black-Scholes — labelled as such, never as terminal expiry payoff.
 */

export type BuilderBias = 'bullish' | 'bearish' | 'neutral' | 'volatility';
export const builderBiasFa: Record<BuilderBias, string> = {
  bullish: 'صعودی ↑',
  bearish: 'نزولی ↓',
  neutral: 'رنج ↔',
  volatility: 'نوسانی ↕',
};

export interface BuilderLegSpec {
  kind: OptionKind | 'underlying';
  side: 'buy' | 'sell';
  /** Strike target as % offset from the anchor strike (0 = ATM anchor). Ignored for underlying. */
  strikeOffsetPct?: number;
  /** Force exactly the anchor strike on this leg (straddles/synthetics). */
  sameStrike?: boolean;
  qty?: number;
  expiry?: 'near' | 'far';
}

export interface BuilderTemplate {
  id: string;
  titleFa: string;
  englishName: string;
  bias: BuilderBias;
  riskFa: string;
  definedRisk: boolean;
  descFa: string;
  legs: BuilderLegSpec[];
}

const L = (
  kind: OptionKind | 'underlying',
  side: 'buy' | 'sell',
  strikeOffsetPct = 0,
  extra: Partial<BuilderLegSpec> = {},
): BuilderLegSpec => ({ kind, side, strikeOffsetPct, ...extra });

export const STRATEGY_BUILDER_TEMPLATES: BuilderTemplate[] = [
  { id: 'long-call', titleFa: 'خرید کال', englishName: 'Long Call', bias: 'bullish', riskFa: 'زیان محدود به پرمیوم', definedRisk: true, descFa: 'رشد محسوس قیمت پایه پیش از سررسید.', legs: [L('call', 'buy')] },
  { id: 'long-put', titleFa: 'خرید پوت', englishName: 'Long Put', bias: 'bearish', riskFa: 'زیان محدود به پرمیوم', definedRisk: true, descFa: 'افت قیمت پایه یا پوشش نزولی.', legs: [L('put', 'buy')] },
  { id: 'covered-call', titleFa: 'کال پوشیده', englishName: 'Covered Call', bias: 'neutral', riskFa: 'ریسک افت سهم (با پرمیوم جبران جزئی)', definedRisk: false, descFa: 'مالک سهم هستید و کال بالاتر از قیمت را می‌فروشید؛ پرمیوم، هزینهٔ سهم را کم می‌کند.', legs: [L('underlying', 'buy'), L('call', 'sell', 5)] },
  { id: 'short-put', titleFa: 'فروش پوت با وثیقه', englishName: 'Short Put', bias: 'bullish', riskFa: 'ریسک قابل‌توجه تا استرایک', definedRisk: false, descFa: 'پرمیوم می‌گیرید و متعهد می‌شوید در قیمت اعمال خریدار سهم شوید.', legs: [L('put', 'sell', -5)] },
  { id: 'protective-put', titleFa: 'پوت حفاظتی', englishName: 'Protective Put', bias: 'bullish', riskFa: 'هزینهٔ بیمه؛ کف زیان مشخص', definedRisk: true, descFa: 'سهم دارید و با خرید پوت پایین‌تر، زیان نزولی را کف‌گذاری می‌کنید.', legs: [L('underlying', 'buy'), L('put', 'buy', -5)] },
  { id: 'collar', titleFa: 'کالر', englishName: 'Collar', bias: 'neutral', riskFa: 'سود و زیان هر دو محدود', definedRisk: true, descFa: 'سهم + خرید پوت پایین + فروش کال بالا؛ زیان و سود هم‌زمان محدود می‌شوند.', legs: [L('underlying', 'buy'), L('put', 'buy', -5), L('call', 'sell', 5)] },
  { id: 'bull-call-spread', titleFa: 'اسپرد صعودی کال', englishName: 'Bull Call Spread', bias: 'bullish', riskFa: 'ریسک و سود محدود', definedRisk: true, descFa: 'خرید کال ATM و فروش کال بالاتر؛ رشد محدود با هزینهٔ کمتر.', legs: [L('call', 'buy', 0), L('call', 'sell', 10)] },
  { id: 'bear-put-spread', titleFa: 'اسپرد نزولی پوت', englishName: 'Bear Put Spread', bias: 'bearish', riskFa: 'ریسک و سود محدود', definedRisk: true, descFa: 'خرید پوت ATM و فروش پوت پایین‌تر؛ افت محدود با هزینهٔ کمتر.', legs: [L('put', 'buy', 0), L('put', 'sell', -10)] },
  { id: 'bull-put-spread', titleFa: 'اسپرد اعتباری صعودی پوت', englishName: 'Bull Put Spread', bias: 'bullish', riskFa: 'ریسک محدود (اختلاف استرایک منهای دریافتی)', definedRisk: true, descFa: 'فروش پوت و خرید پوت پایین‌تر؛ دریافتی خالص در صورت ثبات/رشد.', legs: [L('put', 'sell', 0), L('put', 'buy', -10)] },
  { id: 'bear-call-spread', titleFa: 'اسپرد اعتباری نزولی کال', englishName: 'Bear Call Spread', bias: 'bearish', riskFa: 'ریسک محدود (اختلاف استرایک منهای دریافتی)', definedRisk: true, descFa: 'فروش کال و خرید کال بالاتر؛ دریافتی خالص در صورت ثبات/افت.', legs: [L('call', 'sell', 0), L('call', 'buy', 10)] },
  { id: 'long-straddle', titleFa: 'استرادل خرید', englishName: 'Long Straddle', bias: 'volatility', riskFa: 'زیان محدود به مجموع پرمیوم‌ها', definedRisk: true, descFa: 'خرید هم‌زمان کال و پوت ATM؛ حرکت بزرگ در هر جهت.', legs: [L('call', 'buy', 0, { sameStrike: true }), L('put', 'buy', 0, { sameStrike: true })] },
  { id: 'short-straddle', titleFa: 'استرادل فروش', englishName: 'Short Straddle', bias: 'neutral', riskFa: 'ریسک نامحدود — پرریسک', definedRisk: false, descFa: 'فروش کال و پوت ATM؛ فقط وقتی IV بسیار گران است و ریسک را می‌پذیرید.', legs: [L('call', 'sell', 0, { sameStrike: true }), L('put', 'sell', 0, { sameStrike: true })] },
  { id: 'long-strangle', titleFa: 'استرنگل خرید', englishName: 'Long Strangle', bias: 'volatility', riskFa: 'زیان محدود به پرمیوم‌ها', definedRisk: true, descFa: 'خرید کال و پوت خارج از پول؛ ارزان‌تر از استرادل برای حرکت بزرگ.', legs: [L('call', 'buy', 7), L('put', 'buy', -7)] },
  { id: 'short-strangle', titleFa: 'استرنگل فروش', englishName: 'Short Strangle', bias: 'neutral', riskFa: 'ریسک نامحدود — پرریسک', definedRisk: false, descFa: 'فروش کال و پوت OTM؛ دریافتی در بازار آرام، زیان بزرگ در حرکت شدید.', legs: [L('call', 'sell', 7), L('put', 'sell', -7)] },
  { id: 'call-butterfly', titleFa: 'باترفلای کال', englishName: 'Long Call Butterfly', bias: 'neutral', riskFa: 'ریسک محدود، سود محدود در مرکز', definedRisk: true, descFa: 'خرید کال پایین، فروش ۲ کال میانی، خرید کال بالا؛ سود وقتی قیمت نزدیک استرایک میانی می‌ایستد.', legs: [L('call', 'buy', -5), L('call', 'sell', 0, { qty: 2 }), L('call', 'buy', 5)] },
  { id: 'put-butterfly', titleFa: 'باترفلای پوت', englishName: 'Long Put Butterfly', bias: 'neutral', riskFa: 'ریسک محدود، سود محدود در مرکز', definedRisk: true, descFa: 'نسخهٔ پوت باترفلای با همان منطق سنجاق‌شدن روی استرایک میانی.', legs: [L('put', 'buy', 5), L('put', 'sell', 0, { qty: 2 }), L('put', 'buy', -5)] },
  { id: 'iron-condor', titleFa: 'آیرون کندور', englishName: 'Iron Condor', bias: 'neutral', riskFa: 'ریسک محدود (بال‌های خریداری‌شده)', definedRisk: true, descFa: 'فروش استرنگل داخلی + خرید بال‌های بیرونی؛ دریافتی در بازار رنج با ریسک محدود.', legs: [L('put', 'buy', -12), L('put', 'sell', -5), L('call', 'sell', 5), L('call', 'buy', 12)] },
  { id: 'iron-butterfly', titleFa: 'آیرون باترفلای', englishName: 'Iron Butterfly', bias: 'neutral', riskFa: 'ریسک محدود، سود محدود در مرکز', definedRisk: true, descFa: 'فروش استرادل ATM + خرید بال‌های دو طرف؛ سود در سنجاق روی ATM.', legs: [L('put', 'buy', -10), L('put', 'sell', 0, { sameStrike: true }), L('call', 'sell', 0, { sameStrike: true }), L('call', 'buy', 10)] },
  { id: 'call-calendar', titleFa: 'تقویمی کال', englishName: 'Call Calendar Spread', bias: 'neutral', riskFa: 'ریسک محدود به بدهی خالص', definedRisk: true, descFa: 'فروش کال نزدیک ATM و خرید کال دورتر با همان استرایک؛ سود از افت زمانی سریع‌ترِ نزدیک.', legs: [L('call', 'sell', 0, { expiry: 'near', sameStrike: true }), L('call', 'buy', 0, { expiry: 'far', sameStrike: true })] },
  { id: 'put-calendar', titleFa: 'تقویمی پوت', englishName: 'Put Calendar Spread', bias: 'neutral', riskFa: 'ریسک محدود به بدهی خالص', definedRisk: true, descFa: 'نسخهٔ پوت تقویمی با همان منطق اختلاف سررسید.', legs: [L('put', 'sell', 0, { expiry: 'near', sameStrike: true }), L('put', 'buy', 0, { expiry: 'far', sameStrike: true })] },
  { id: 'call-diagonal', titleFa: 'مورب کال صعودی', englishName: 'Bullish Call Diagonal', bias: 'bullish', riskFa: 'ریسک محدود به بدهی خالص', definedRisk: true, descFa: 'فروش کال نزدیک ATM و خرید کال دورتر بالاتر؛ جهت ملایم صعودی با افت زمانی.', legs: [L('call', 'sell', 0, { expiry: 'near', sameStrike: true }), L('call', 'buy', 7, { expiry: 'far' })] },
  { id: 'bull-risk-reversal', titleFa: 'ریسک‌ریورسال صعودی', englishName: 'Bullish Risk Reversal', bias: 'bullish', riskFa: 'ریسک نزولی تا استرایک پوت فروخته‌شده', definedRisk: false, descFa: 'خرید کال OTM و فروش پوت OTM؛ دید صعودی با هزینهٔ کم — در افت شدید تعهد خرید دارید.', legs: [L('call', 'buy', 5), L('put', 'sell', -5)] },
  { id: 'bear-risk-reversal', titleFa: 'ریسک‌ریورسال نزولی', englishName: 'Bearish Risk Reversal', bias: 'bearish', riskFa: 'ریسک نامحدود در رشد شدید', definedRisk: false, descFa: 'خرید پوت OTM و فروش کال OTM؛ دید نزولی ارزان با ریسک رشد.', legs: [L('put', 'buy', -5), L('call', 'sell', 5)] },
  { id: 'synthetic-long', titleFa: 'سهام سنتتیک صعودی', englishName: 'Synthetic Long Stock', bias: 'bullish', riskFa: 'همان ریسک مالکیت سهم (با وجه تضمین پوت)', definedRisk: false, descFa: 'خرید کال و فروش پوت هم‌استرایک؛ رفتار اقتصادی نزدیک به مالکیت سهم بدون خرید آنی.', legs: [L('call', 'buy', 0, { sameStrike: true }), L('put', 'sell', 0, { sameStrike: true })] },
  { id: 'synthetic-short', titleFa: 'سهام سنتتیک نزولی', englishName: 'Synthetic Short Stock', bias: 'bearish', riskFa: 'ریسک نامحدود در رشد', definedRisk: false, descFa: 'فروش کال و خرید پوت هم‌استرایک؛ تصویر اقتصادی فروش استقراضی.', legs: [L('call', 'sell', 0, { sameStrike: true }), L('put', 'buy', 0, { sameStrike: true })] },
  { id: 'strap', titleFa: 'استرپ', englishName: 'Strap', bias: 'volatility', riskFa: 'زیان محدود به پرمیوم‌ها', definedRisk: true, descFa: 'خرید ۲ کال + ۱ پوت ATM؛ حرکت شدید با سوگیری صعودی.', legs: [L('call', 'buy', 0, { sameStrike: true, qty: 2 }), L('put', 'buy', 0, { sameStrike: true })] },
  { id: 'strip', titleFa: 'استریپ', englishName: 'Strip', bias: 'volatility', riskFa: 'زیان محدود به پرمیوم‌ها', definedRisk: true, descFa: 'خرید ۱ کال + ۲ پوت ATM؛ حرکت شدید با سوگیری نزولی.', legs: [L('call', 'buy', 0, { sameStrike: true }), L('put', 'buy', 0, { sameStrike: true, qty: 2 })] },
  { id: 'jade-lizard', titleFa: 'جید لیزارد', englishName: 'Jade Lizard', bias: 'bullish', riskFa: 'ریسک نزولیِ فروش پوت', definedRisk: false, descFa: 'فروش پوت + فروش استرنگل بالا با خرید کال دور؛ دریافتی بالا بدون ریسک رشد نامحدود.', legs: [L('put', 'sell', 0, { sameStrike: true }), L('call', 'sell', 5), L('call', 'buy', 15)] },
];

export const templateById = (id: string) => STRATEGY_BUILDER_TEMPLATES.find(t => t.id === id) ?? null;

export interface ExpiryBucket {
  key: string;
  expiryDate: string;
  daysToExpiry: number;
  strikes: number[];
}

const expiryKeyOf = (c: TseOptionContract) => c.expiryDate || `d${c.daysToExpiry}`;

export function expiryBuckets(contracts: TseOptionContract[]): ExpiryBucket[] {
  const map = new Map<string, ExpiryBucket>();
  for (const c of contracts) {
    const key = expiryKeyOf(c);
    const cur = map.get(key);
    if (!cur) map.set(key, { key, expiryDate: c.expiryDate, daysToExpiry: c.daysToExpiry, strikes: [c.strike] });
    else {
      cur.daysToExpiry = Math.min(cur.daysToExpiry, c.daysToExpiry);
      if (!cur.strikes.includes(c.strike)) cur.strikes.push(c.strike);
    }
  }
  return [...map.values()]
    .map(b => ({ ...b, strikes: [...new Set(b.strikes)].sort((a, b2) => a - b2) }))
    .sort((a, b) => a.daysToExpiry - b.daysToExpiry);
}

export function nearestAnchorStrike(contracts: TseOptionContract[], spot: number, expiryKey?: string): number | null {
  const pool = contracts.filter(c => !expiryKey || expiryKeyOf(c) === expiryKey);
  if (!pool.length || !(spot > 0)) return null;
  const strikes = [...new Set(pool.map(c => c.strike))].sort((a, b) => Math.abs(a - spot) - Math.abs(b - spot));
  return strikes[0] ?? null;
}

export interface BuilderResolvedLeg {
  symbol: string;
  kind: OptionKind | 'underlying';
  strike: number;
  expiryDate: string;
  daysToExpiry: number;
  side: 'buy' | 'sell';
  qty: number;
  executablePrice: number;
  bid: number;
  ask: number;
}

export interface BuilderSummary {
  templateId: string;
  titleFa: string;
  underlyingSymbol: string;
  spot: number;
  anchorStrike: number;
  legs: BuilderResolvedLeg[];
  contractSize: number;
  lots: number;
  /** Per one strategy unit (before lots). Positive = cash paid (debit). */
  netDebitPerShare: number;
  netDebitPerContract: number;
  maxProfitPerContract: number;
  maxLossPerContract: number;
  breakevens: number[];
  profitUnlimited: boolean;
  lossUnlimited: boolean;
  marginPerContract: number;
  netDeltaPerShare: number;
  netThetaPerShare: number;
  netVegaPerShare: number;
  popPct: number | null;
  payoffBasisFa: string;
  payoffPoints: { price: number; pnlPerContract: number }[];
}

export type BuilderResult = { ok: true; summary: BuilderSummary } | { ok: false; errorFa: string };

export interface BuilderOptions {
  spot?: number;
  now?: number;
  anchorStrike?: number;
  expiryKey?: string;
  lots?: number;
  maxSpreadPct?: number;
  freshTtlMs?: number;
  riskFreeRate?: number;
}

const spreadPctOf = (c: TseOptionContract) =>
  c.bid > 0 && c.ask >= c.bid ? ((c.ask - c.bid) / ((c.bid + c.ask) / 2)) * 100 : null;

function pickLeg(
  clean: TseOptionContract[],
  kind: OptionKind,
  bucketKey: string,
  targetStrike: number,
  exact?: boolean,
): TseOptionContract | null {
  const pool = clean.filter(c => c.kind === kind && expiryKeyOf(c) === bucketKey && (!exact || c.strike === targetStrike));
  if (!pool.length) return null;
  return [...pool].sort(
    (a, b) => Math.abs(a.strike - targetStrike) - Math.abs(b.strike - targetStrike) || b.volume + b.openInterest - (a.volume + a.openInterest),
  )[0];
}

/** Theoretical mini payoff shape (per share) for template gallery icons — spot=100, anchor=100. */
export function templateMiniPayoff(template: BuilderTemplate, points = 33): number[] {
  const spot = 100;
  const legs: PayoffLeg[] = [];
  for (const spec of template.legs) {
    const qty = spec.qty ?? 1;
    if (spec.kind === 'underlying') {
      legs.push({ instrument: 'underlying', side: spec.side === 'buy' ? 'long' : 'short', quantity: qty, strike: 0, entryPrice: spot, multiplier: 1 });
      continue;
    }
    const strike = spec.sameStrike ? spot : spot * (1 + (spec.strikeOffsetPct ?? 0) / 100);
    const intrinsic = spec.kind === 'call' ? Math.max(0, spot - strike) : Math.max(0, strike - spot);
    const premium = intrinsic + 4 * Math.exp(-Math.abs(strike - spot) / 18) + 0.6;
    legs.push({ instrument: spec.kind, side: spec.side === 'buy' ? 'long' : 'short', quantity: qty, strike, entryPrice: premium, multiplier: 1 });
  }
  const out: number[] = [];
  for (let i = 0; i < points; i++) {
    const price = 45 + (i * 115) / (points - 1);
    try {
      out.push(expirationPnl(legs, price));
    } catch {
      out.push(0);
    }
  }
  return out;
}

export function buildBuilderStrategy(
  contracts: TseOptionContract[],
  templateId: string,
  opts: BuilderOptions = {},
): BuilderResult {
  const template = templateById(templateId);
  if (!template) return { ok: false, errorFa: 'قالب استراتژی پیدا نشد.' };
  const now = opts.now ?? Date.now();
  const maxSpreadPct = opts.maxSpreadPct ?? 20;
  const freshTtlMs = opts.freshTtlMs ?? 300000;
  const rate = opts.riskFreeRate ?? defaultTsePricing.riskFreeRate;
  const lots = Math.max(1, Math.min(10000, Math.floor(opts.lots ?? 1) || 1));
  const spot =
    opts.spot && opts.spot > 0 ? opts.spot : (contracts.find(c => c.underlyingPrice > 0)?.underlyingPrice ?? 0);
  if (!(spot > 0)) return { ok: false, errorFa: 'قیمت پایه در دسترس نیست؛ زنجیرهٔ زنده لازم است.' };

  const clean = contracts.filter(c => {
    if (!c.contractSizeVerified || !Number.isSafeInteger(c.contractSize) || c.contractSize <= 0) return false;
    if (!(c.bid > 0) || !(c.ask >= c.bid) || !(c.strike > 0) || c.daysToExpiry < 1) return false;
    const sp = spreadPctOf(c);
    if (sp === null || sp > maxSpreadPct) return false;
    if (c.at > 0 && (now - c.at > freshTtlMs || c.at - now > 5000)) return false;
    return true;
  });
  if (!clean.length) return { ok: false, errorFa: 'قرارداد نقدشونده و تازه‌ای در زنجیره نیست (اسپرد/تازگی/تأیید اندازه قرارداد رد شد).' };

  const buckets = expiryBuckets(clean);
  const near =
    buckets.find(b => b.key === opts.expiryKey) ??
    [...buckets].sort((a, b) => Math.abs(a.daysToExpiry - 30) - Math.abs(b.daysToExpiry - 30))[0] ??
    null;
  if (!near) return { ok: false, errorFa: 'سررسید فعالی پیدا نشد.' };
  const far = buckets.find(b => b.daysToExpiry >= near.daysToExpiry + 10) ?? null;
  const needsFar = template.legs.some(l => l.expiry === 'far');
  if (needsFar && !far) return { ok: false, errorFa: 'برای استراتژی دوسرسیده (تقویمی/مورب) سررسید دوردست کافی در زنجیره نیست.' };

  const anchor =
    opts.anchorStrike && clean.some(c => c.strike === opts.anchorStrike && expiryKeyOf(c) === near.key)
      ? opts.anchorStrike
      : nearestAnchorStrike(clean, spot, near.key);
  if (!anchor) return { ok: false, errorFa: 'استرایک مرجع پیدا نشد.' };

  const size = clean[0].contractSize;
  const resolved: { leg: BuilderResolvedLeg; contract: TseOptionContract | null; iv: number | null }[] = [];
  for (const spec of template.legs) {
    const qty = spec.qty ?? 1;
    if (spec.kind === 'underlying') {
      resolved.push({
        leg: {
          symbol: 'دارایی پایه',
          kind: 'underlying',
          strike: 0,
          expiryDate: near.expiryDate,
          daysToExpiry: near.daysToExpiry,
          side: spec.side,
          qty,
          executablePrice: Math.round(spot),
          bid: Math.round(spot),
          ask: Math.round(spot),
        },
        contract: null,
        iv: null,
      });
      continue;
    }
    const bucket = spec.expiry === 'far' ? (far as ExpiryBucket) : near;
    const target = spec.sameStrike ? anchor : anchor * (1 + (spec.strikeOffsetPct ?? 0) / 100);
    const c = pickLeg(clean, spec.kind, bucket.key, target, spec.sameStrike);
    if (!c) {
      return {
        ok: false,
        errorFa: `پای ${spec.kind === 'call' ? 'خرید' : 'فروش'} با استرایک نزدیک ${Math.round(target)} در سررسید انتخاب‌شده نقدشونده نیست.`,
      };
    }
    resolved.push({
      leg: {
        symbol: c.symbol,
        kind: c.kind,
        strike: c.strike,
        expiryDate: c.expiryDate,
        daysToExpiry: c.daysToExpiry,
        side: spec.side,
        qty,
        executablePrice: spec.side === 'buy' ? c.ask : c.bid,
        bid: c.bid,
        ask: c.ask,
      },
      contract: c,
      iv: analyzeTseOption(c, { ...defaultTsePricing, riskFreeRate: rate }).iv,
    });
  }

  const netDebitPerShare = round(
    resolved.reduce((a, r) => a + (r.leg.side === 'buy' ? 1 : -1) * r.leg.qty * r.leg.executablePrice, 0),
  );
  const multiExpiry = needsFar;

  const payoffAt = (finalPrice: number): number => {
    if (!multiExpiry) {
      const legs: PayoffLeg[] = resolved.map(r => ({
        instrument: r.leg.kind,
        side: r.leg.side === 'buy' ? 'long' : 'short',
        quantity: r.leg.qty,
        strike: r.leg.strike,
        entryPrice: r.leg.executablePrice,
        multiplier: r.leg.kind === 'underlying' ? size : size,
      }));
      return expirationPnl(legs, finalPrice);
    }
    // Value at NEAR expiry: near legs settle intrinsically, far legs are repriced (Black-Scholes).
    let total = 0;
    for (const r of resolved) {
      const dir = r.leg.side === 'buy' ? 1 : -1;
      if (r.leg.kind === 'underlying') {
        total += dir * r.leg.qty * size * (finalPrice - r.leg.executablePrice);
        continue;
      }
      const isFar = far !== null && expiryKeyOf(r.contract as TseOptionContract) === far.key;
      if (!isFar) {
        const intr = r.leg.kind === 'call' ? Math.max(0, finalPrice - r.leg.strike) : Math.max(0, r.leg.strike - finalPrice);
        total += dir * r.leg.qty * size * (intr - r.leg.executablePrice);
      } else {
        const yearsLeft = Math.max(0, ((r.leg.daysToExpiry - near.daysToExpiry) * 86400000) / (365 * 86400000));
        const vol = r.iv !== null && r.iv > 0 ? r.iv : defaultTsePricing.historicalVol;
        const value =
          finalPrice > 0 && yearsLeft > 0
            ? blackScholes(r.leg.kind, finalPrice, r.leg.strike, yearsLeft, vol, rate).price
            : Math.max(0, r.leg.kind === 'call' ? finalPrice - r.leg.strike : r.leg.strike - finalPrice);
        total += dir * r.leg.qty * size * (value - r.leg.executablePrice);
      }
    }
    return Math.round(total * 100) / 100;
  };

  const top = spot * 2.5;
  const payoffPoints: { price: number; pnlPerContract: number }[] = [];
  for (let i = 0; i <= 60; i++) {
    const price = (top * i) / 60;
    payoffPoints.push({ price: Math.round(price), pnlPerContract: Math.round(payoffAt(price)) });
  }
  const pnls = payoffPoints.map(p => p.pnlPerContract);
  const maxProfitPerContract = Math.round(Math.max(...pnls));
  const maxLossPerContract = Math.round(Math.min(...pnls));
  const slopeEnd = pnls[pnls.length - 1] - pnls[pnls.length - 2];
  const slopeStart = pnls[1] - pnls[0];
  const profitUnlimited = !multiExpiry && slopeEnd > 0 && pnls[pnls.length - 1] >= maxProfitPerContract - 1;
  const lossUnlimited = !multiExpiry && slopeStart < 0 && pnls[0] <= maxLossPerContract + 1;
  const breakevens: number[] = [];
  for (let i = 1; i < payoffPoints.length; i++) {
    const a = payoffPoints[i - 1];
    const b = payoffPoints[i];
    if ((a.pnlPerContract < 0 && b.pnlPerContract >= 0) || (a.pnlPerContract > 0 && b.pnlPerContract <= 0)) {
      const span = b.pnlPerContract - a.pnlPerContract;
      breakevens.push(Math.round(span === 0 ? b.price : a.price + ((b.price - a.price) * -a.pnlPerContract) / span));
    }
  }

  // Margin estimate (per one strategy unit).
  let marginPerContract: number;
  const shortCallCoveredByStock = resolved.some(r => r.leg.kind === 'underlying' && r.leg.side === 'buy');
  if (template.id === 'covered-call') {
    marginPerContract = 0;
  } else if (!lossUnlimited && template.definedRisk && maxLossPerContract < 0) {
    marginPerContract = Math.abs(maxLossPerContract);
  } else {
    marginPerContract = 0;
    for (const r of resolved) {
      if (!r.contract || r.leg.side !== 'sell') continue;
      if (shortCallCoveredByStock && r.leg.kind === 'call') continue; // covered by held shares
      const m = calculateTseMargin({
        kind: r.leg.kind as OptionKind,
        spot,
        strike: r.leg.strike,
        premium: r.leg.executablePrice,
        closingPremium: r.contract.close > 0 ? r.contract.close : r.leg.executablePrice,
        contractSize: size,
        contracts: r.leg.qty,
      });
      marginPerContract += m.initialPerContract * r.leg.qty;
    }
    if (marginPerContract === 0 && netDebitPerShare > 0) marginPerContract = round(netDebitPerShare * size);
  }

  let netDelta = 0;
  let netTheta = 0;
  let netVega = 0;
  const ivs: number[] = [];
  for (const r of resolved) {
    const dir = r.leg.side === 'buy' ? 1 : -1;
    if (r.leg.kind === 'underlying') {
      netDelta += dir * r.leg.qty;
      continue;
    }
    if (!r.contract) continue;
    const an = analyzeTseOption(r.contract, { ...defaultTsePricing, riskFreeRate: rate });
    if (an.iv !== null) ivs.push(an.iv);
    netDelta += dir * r.leg.qty * an.delta;
    netTheta += dir * r.leg.qty * an.theta;
    netVega += dir * r.leg.qty * an.vega;
  }

  // Approximate POP under log-normal terminal distribution (single-expiry templates only).
  let popPct: number | null = null;
  if (!multiExpiry) {
    const vol = ivs.length ? ivs.reduce((a, b) => a + b, 0) / ivs.length : defaultTsePricing.historicalVol;
    const years = Math.max(near.daysToExpiry, 1) / 365;
    let wSum = 0;
    let wProfit = 0;
    for (let zi = -30; zi <= 30; zi++) {
      const z = zi / 10;
      const w = Math.exp(-(z * z) / 2);
      const terminal = spot * Math.exp((rate - (vol * vol) / 2) * years + vol * Math.sqrt(years) * z);
      const pnl = payoffAt(terminal);
      wSum += w;
      if (pnl > 0) wProfit += w;
    }
    popPct = wSum > 0 ? round((wProfit / wSum) * 100) : null;
  }

  return {
    ok: true,
    summary: {
      templateId: template.id,
      titleFa: template.titleFa,
      underlyingSymbol: contracts[0]?.underlyingSymbol ?? '',
      spot: Math.round(spot),
      anchorStrike: anchor,
      legs: resolved.map(r => r.leg),
      contractSize: size,
      lots,
      netDebitPerShare,
      netDebitPerContract: round(netDebitPerShare * size),
      maxProfitPerContract,
      maxLossPerContract,
      breakevens,
      profitUnlimited,
      lossUnlimited,
      marginPerContract: Math.round(marginPerContract),
      netDeltaPerShare: round(netDelta),
      netThetaPerShare: round(netTheta),
      netVegaPerShare: round(netVega),
      popPct,
      payoffBasisFa: multiExpiry
        ? 'ارزش در سررسید نزدیک (پاهای دورتر با بلک‌شولز بازقیمت‌گذاری شده‌اند) — نه سود نهایی در سررسید دور'
        : 'سود/زیان در سررسید بر اساس قیمت قابل‌اجرا (Ask خرید / Bid فروش)، قبل از کارمزد خروج',
      payoffPoints,
    },
  };
}
