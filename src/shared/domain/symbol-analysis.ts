import type { Bar } from './types';
import { computeTechnicals } from './technical';
import type { TechnicalSnapshot } from './technical';
import { round } from './calc';

/**
 * Explainable multi-factor scoring of one TSE/IFB symbol ("پرونده نماد" engine).
 * Score is a transparent weighted sum printed factor-by-factor in the report;
 * it is an analysis aid for paper trading, never a guarantee or a real order.
 */

export interface DisclosureItem {
  title: string;
  publishedAt: number | null; // epoch ms when known
  url?: string;
  pdfUrl?: string;
  kind?: string;
}

export interface ClientFlowSummary {
  /** Net retail (حقیقی) buy value as % of total traded value over the sampled days. + = retail net buying. */
  retailNetPct: number | null;
  days: number;
  note?: string;
}

export type Verdict = 'خرید' | 'خرید مشروط' | 'خنثی' | 'اجتناب' | 'داده ناکافی';

export interface AnalysisFactor {
  key: string;
  labelFa: string;
  points: number;
  maxPoints: number;
  detailFa: string;
}

export interface SymbolAnalysis {
  symbolFa: string;
  companyName?: string;
  score: number | null; // 0-100, null when data is insufficient
  verdict: Verdict;
  trendFa: 'صعودی' | 'نزولی' | 'خنثی' | 'نامشخص';
  factors: AnalysisFactor[];
  technicals: TechnicalSnapshot | null;
  risksFa: string[];
  catalystsFa: string[];
  generatedAt: number;
  barsUsed: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Material Codal title keywords (transparent heuristics; matched words are shown in the report). */
const POSITIVE_EVENTS = [
  'افزایش سرمایه',
  'تقسیم سود',
  'انعقاد قرارداد',
  'قرارداد فروش',
  'خرید سهام',
  'سود خالص',
  'رشد فروش',
  'صدور مجوز',
  'پذیرش در بورس',
  'درآمد عملیاتی',
];
const NEGATIVE_EVENTS = [
  'زیان دهی',
  'زیان انباشته',
  'کاهش فروش',
  'تعلیق نماد',
  'توقف نماد',
  'تعدیل منفی',
  'عدم تقسیم سود',
  'ابطال',
  'مشروط',
  'تحقیقات',
];

function eventFactor(
  disclosures: DisclosureItem[],
  now: number,
): { factor: AnalysisFactor; catalysts: string[]; risks: string[] } {
  const catalysts: string[] = [];
  const risks: string[] = [];
  const recent = disclosures.filter(d => d.publishedAt === null || now - d.publishedAt <= 180 * 86400000);
  const pos: string[] = [];
  const neg: string[] = [];
  for (const d of recent) {
    for (const k of POSITIVE_EVENTS) if (d.title.includes(k) && !pos.includes(k)) pos.push(k);
    for (const k of NEGATIVE_EVENTS) if (d.title.includes(k) && !neg.includes(k)) neg.push(k);
  }
  // Recency weight: newest disclosure age in days
  const ages = recent
    .map(d => (d.publishedAt === null ? null : (now - d.publishedAt) / 86400000))
    .filter((x): x is number => x !== null && Number.isFinite(x));
  const newestAge = ages.length ? Math.min(...ages) : null;
  let points = 0;
  if (newestAge !== null) points += newestAge <= 30 ? 6 : newestAge <= 90 ? 3 : 1;
  points += clamp01(pos.length / 2) * 5;
  points -= clamp01(neg.length / 2) * 6;
  points = Math.round(Math.min(15, Math.max(0, points)));
  if (pos.length) catalysts.push(`اطلاعیه‌های مثبت اخیر: ${pos.join('، ')}`);
  if (neg.length) risks.push(`رویدادهای منفی در اطلاعیه‌های اخیر: ${neg.join('، ')}`);
  if (!recent.length) risks.push('اطلاعیهٔ کدال تازه‌ای در دادهٔ ورودی نیست؛ رویدادهای بنیادی بررسی نشده‌اند.');
  return {
    factor: {
      key: 'events',
      labelFa: 'رویدادها و اطلاعیه‌های کدال',
      points,
      maxPoints: 15,
      detailFa: `${recent.length} اطلاعیهٔ ۱۸۰ روز اخیر بررسی شد؛ مثبت: ${pos.join('، ') || '—'}؛ منفی: ${neg.join('، ') || '—'}؛ تازه‌ترین: ${newestAge === null ? 'نامشخص' : `${Math.round(newestAge)} روز پیش`}`,
    },
    catalysts,
    risks,
  };
}

export function analyzeSymbol(input: {
  symbolFa: string;
  companyName?: string;
  bars: Bar[];
  disclosures?: DisclosureItem[];
  clientFlow?: ClientFlowSummary;
  hasOptions?: boolean;
  now?: number;
}): SymbolAnalysis {
  const now = input.now ?? Date.now();
  const tech = computeTechnicals(input.bars);
  const base = {
    symbolFa: input.symbolFa,
    companyName: input.companyName,
    generatedAt: now,
    barsUsed: tech?.bars ?? 0,
  } as const;

  const risksFa: string[] = [];
  const catalystsFa: string[] = [];
  if (!tech || tech.bars < 60) {
    return {
      ...base,
      score: null,
      verdict: 'داده ناکافی',
      trendFa: 'نامشخص',
      factors: [],
      technicals: tech,
      risksFa: [
        `تاریخچهٔ روزانه کافی نیست (${tech?.bars ?? 0} کندل؛ حداقل ۶۰). برای نماد باید از TSETMC تاریخچهٔ کامل گرفت.`,
      ],
      catalystsFa: [],
    };
  }

  const factors: AnalysisFactor[] = [];

  // ---- Trend (30) ----
  let trendPoints = 0;
  const trendParts: string[] = [];
  if (tech.sma50 !== null) {
    if (tech.lastClose > tech.sma50) {
      trendPoints += 9;
      trendParts.push(`قیمت بالای SMA50 (${tech.sma50})`);
    } else {
      trendParts.push(`قیمت زیر SMA50 (${tech.sma50})`);
    }
  }
  if (tech.sma200 !== null) {
    if (tech.lastClose > tech.sma200) {
      trendPoints += 10;
      trendParts.push(`قیمت بالای SMA200 (${tech.sma200})`);
    } else {
      trendParts.push(`قیمت زیر SMA200 (${tech.sma200})`);
    }
    if (tech.sma50 !== null && tech.sma50 > tech.sma200) {
      trendPoints += 8;
      trendParts.push('SMA50 بالای SMA200 (کراس طلایی)');
    } else if (tech.sma50 !== null) {
      trendParts.push('SMA50 زیر SMA200 (کراس مرگ)');
    }
  } else if (tech.sma50 !== null) {
    // No 200-day average yet: scale the attainable points honestly.
    trendPoints = Math.round((trendPoints / 9) * 27);
    trendParts.push('SMA200 در دسترس نیست؛ مقیاس روند تعدیل شد');
  }
  const positiveTrend = trendParts.some(p => p.includes('بالای')) && !trendParts.some(p => p.includes('کراس مرگ'));
  if ((tech.returns.d63 ?? 0) > 5) {
    trendPoints += 3;
    trendParts.push(`بازده ۳ماهه ${tech.returns.d63}%`);
  } else if ((tech.returns.d63 ?? 0) < -5) trendParts.push(`بازده ۳ماهه ${tech.returns.d63}%`);
  trendPoints = Math.round(Math.min(30, Math.max(0, trendPoints)));
  factors.push({ key: 'trend', labelFa: 'روند (قیمت و میانگین‌ها)', points: trendPoints, maxPoints: 30, detailFa: trendParts.join('؛ ') });

  // ---- Momentum (20) ----
  let momPoints = 0;
  const momParts: string[] = [];
  if (tech.rsi14 !== null) {
    const r = tech.rsi14;
    if (r >= 52 && r <= 68) momPoints += 10;
    else if (r > 68 && r <= 75) momPoints += 5;
    else if (r >= 40 && r < 52) momPoints += 6;
    else if (r < 30) momPoints += 4; // washed-out bounce potential, still risky
    else if (r > 75) risksFa.push(`RSI بالای ۷۵ (${r}): ناحیهٔ اشباع خرید`);
    momParts.push(`RSI14=${r}`);
  }
  if (tech.macd) {
    if (tech.macd.histogram > 0) momPoints += 7;
    if (tech.macd.histogram > tech.macd.histogramPrev) momPoints += 3;
    momParts.push(`MACD ${tech.macd.macd} هیستوگرام ${tech.macd.histogram}`);
  } else {
    momPoints = Math.round((momPoints / 10) * 17);
  }
  momPoints = Math.round(Math.min(20, Math.max(0, momPoints)));
  factors.push({ key: 'momentum', labelFa: 'مومنتوم (RSI و MACD)', points: momPoints, maxPoints: 20, detailFa: momParts.join('؛ ') });

  // ---- Volatility & drawdown risk (15) ----
  let volPoints = 0;
  const hv = tech.hv60Pct;
  if (hv !== null) {
    if (hv <= 35) volPoints += 8;
    else if (hv <= 55) volPoints += 5;
    else if (hv <= 80) volPoints += 2;
    else risksFa.push(`نوسان تاریخی ۶۰روزه بالا (${hv}٪)`);
  }
  if (tech.from52wHighPct !== null) {
    if (tech.from52wHighPct > -8) volPoints += 7;
    else if (tech.from52wHighPct > -25) volPoints += 4;
    else if (tech.from52wHighPct > -45) volPoints += 1;
    else risksFa.push(`افت ${tech.from52wHighPct}% از سقف یک‌ساله`);
  }
  volPoints = Math.round(Math.min(15, Math.max(0, volPoints)));
  factors.push({
    key: 'volatility',
    labelFa: 'ریسک و نوسان',
    points: volPoints,
    maxPoints: 15,
    detailFa: `HV60=${hv ?? '—'}٪؛ فاصله از سقف ۲۵۰روزه ${tech.from52wHighPct ?? '—'}٪؛ حداکثر افت ${tech.maxDrawdown250Pct ?? '—'}٪؛ ATR روزانه ${tech.atrPct ?? '—'}٪ قیمت`,
  });

  // ---- Volume / liquidity (10) ----
  let vol10 = 0;
  if (tech.volumeRatio5 !== null) {
    if (tech.volumeRatio5 >= 0.9 && tech.volumeRatio5 <= 2.5) vol10 += 7;
    else if (tech.volumeRatio5 > 2.5) {
      vol10 += 4;
      risksFa.push(`حجم ۵روز اخیر ${tech.volumeRatio5} برابر میانگین (داغی/هیجان محتمل)`);
    } else vol10 += 2;
  }
  if ((tech.returns.d21 ?? 0) > 0 && (tech.volumeRatio5 ?? 0) >= 1) vol10 += 3;
  vol10 = Math.round(Math.min(10, vol10));
  factors.push({
    key: 'volume',
    labelFa: 'حجم و نقدشوندگی',
    points: vol10,
    maxPoints: 10,
    detailFa: `نسبت حجم ۵روزه به میانگین ${tech.volumeRatio5 ?? '—'}؛ بازده ماهانه ${tech.returns.d21 ?? '—'}٪`,
  });

  // ---- Events (15) ----
  const ev = eventFactor(input.disclosures ?? [], now);
  factors.push(ev.factor);
  catalystsFa.push(...ev.catalysts);
  risksFa.push(...ev.risks);

  // ---- Retail flow (10) ----
  const flow = input.clientFlow;
  let flowPoints = 0;
  let flowDetail = 'دادهٔ حقیقی/حقوقی در ورودی نیست';
  if (flow && flow.retailNetPct !== null && flow.days > 0) {
    const p = flow.retailNetPct;
    if (p >= 15) flowPoints = 10;
    else if (p >= 5) flowPoints = 8;
    else if (p > -5) flowPoints = 5;
    else if (p >= -15) flowPoints = 2;
    flowDetail = `خالص خرید حقیقی ${round(p)}٪ ارزش معاملات (${flow.days} روز نمونه)${flow.note ? `؛ ${flow.note}` : ''}`;
    if (p >= 15) catalystsFa.push('ورود قوی پول حقیقی در روزهای اخیر');
    if (p <= -15) risksFa.push('خروج پول حقیقی در روزهای اخیر');
  }
  factors.push({ key: 'retail-flow', labelFa: 'جریان پول حقیقی', points: flowPoints, maxPoints: 10, detailFa: flowDetail });

  const rawScore = factors.reduce((a, f) => a + f.points, 0);
  const score = Math.round(Math.min(100, Math.max(0, rawScore)));
  const verdict: Verdict =
    score >= 72 && trendPoints >= 18
      ? 'خرید'
      : score >= 58
        ? 'خرید مشروط'
        : score >= 40
          ? 'خنثی'
          : 'اجتناب';
  const trendFa: SymbolAnalysis['trendFa'] =
    tech.sma200 !== null && tech.lastClose < tech.sma200 && tech.sma50 !== null && tech.sma50 < tech.sma200
      ? 'نزولی'
      : positiveTrend
        ? 'صعودی'
        : 'خنثی';

  if (input.hasOptions) catalystsFa.push('دارای زنجیرهٔ اختیار معاملهٔ فعال (بخش آپشن تحلیل می‌شود)');
  if (tech.supports[0]) catalystsFa.push(`حمایت تکنیکال نزدیک: ${tech.supports[0].price} (${tech.supports[0].touches} برخورد)`);
  if (tech.resistances[0]) risksFa.push(`مقاومت پیش‌رو: ${tech.resistances[0].price} (${tech.resistances[0].touches} برخورد)`);

  return {
    ...base,
    score,
    verdict,
    trendFa,
    factors,
    technicals: tech,
    risksFa: [...new Set(risksFa)],
    catalystsFa: [...new Set(catalystsFa)],
  };
}

/** Rank analyses best-first; insufficient-data entries sink to the bottom. */
export function rankAnalyses(analyses: SymbolAnalysis[]): SymbolAnalysis[] {
  return [...analyses].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.symbolFa.localeCompare(b.symbolFa, 'fa'));
}
