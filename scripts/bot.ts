/**
 * محسن‌بات — ربات محلی روی سیستم شخصی (داخل ایران)
 *
 * اجرا (از ریشهٔ پروژه):
 *   npm ci
 *   npm run bot -- sources
 *   npm run bot -- search فولاد
 *   npm run bot -- dossier فولاد --years=5
 *   npm run bot -- screen
 *   npm run bot -- options
 *   npm run bot -- watch --interval=120
 *   npm run bot -- demo      (بدون اینترنت؛ دادهٔ نمونه برای تست نصب)
 *
 * ربات فقط‌خواندنی و تحلیلی است: به TSETMC و کدال وصل می‌شود، پروندهٔ هر نماد را می‌سازد،
 * نمادهای خوب برای خرید سهام را رتبه‌بندی می‌کند و برای آپشن استراتژی قیمت‌دار پیشنهاد می‌دهد.
 * هیچ سفارشی به کارگزاری ارسال نمی‌شود. خروجی‌ها در پوشهٔ data/ نوشته می‌شوند (داخل Git نمی‌روند).
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Bar } from '../src/shared/domain/types';
import { assetNames, assets, assetSymbols, assetTseCodes } from '../src/shared/domain/types';
import type { TseOptionContract } from '../src/shared/domain/tse';
import { parseTseOptionWatch, summarizeTseChain } from '../src/shared/domain/tse';
import { analyzeSymbol, rankAnalyses } from '../src/shared/domain/symbol-analysis';
import type { ClientFlowSummary, DisclosureItem, SymbolAnalysis } from '../src/shared/domain/symbol-analysis';
import { analyzeUnderlyingForExpert, rankExpertRecommendations } from '../src/shared/domain/options-expert';
import type { ExpertRecommendation, ExpertUnderlyingReport } from '../src/shared/domain/options-expert';
import {
  CODAL_SEARCH_BASE,
  IRAN_SOURCES,
  TSE_WEBGW_BASE,
  fetchClientTypeCurrent,
  fetchClientTypeHistoryDay,
  fetchClosingInfo,
  fetchCodalByInsCode,
  fetchCodalDisclosures,
  fetchDailyHistoryFull,
  fetchInstrumentInfo,
  fetchPriceAdjustments,
  fetchSupervisorMessages,
  fetchWebgwHistoryArchive,
  probeSource,
  resolveSymbol,
  searchSymbols,
} from '../src/shared/utils/iran-sources';
import { fa, jDate, price, stamp } from '../src/shared/utils/format';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.resolve(process.env.BOT_DATA_DIR || path.join(ROOT, 'data'));
const CACHE_DIR = path.join(DATA_DIR, 'cache');
const REPORTS_DIR = path.join(DATA_DIR, 'reports');
const HISTORY_TTL_MS = Math.max(1, Number(process.env.BOT_HISTORY_TTL_HOURS || 12)) * 3600000;

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const num = (n: number | null | undefined, d = 1) =>
  n === null || n === undefined || !Number.isFinite(n) ? '—' : fa(n.toFixed(d).replace(/\.0+$/, '').replace(/(\.\d)0$/, '$1'));
const pct = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : `${fa(n)}٪`);

function ensureDirs() {
  for (const d of [DATA_DIR, CACHE_DIR, REPORTS_DIR]) mkdirSync(d, { recursive: true });
}
function writeJson(name: string, data: unknown) {
  ensureDirs();
  const file = path.join(DATA_DIR, name);
  writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
  return file;
}
function writeReport(name: string, text: string) {
  ensureDirs();
  const file = path.join(REPORTS_DIR, name);
  writeFileSync(file, text, 'utf8');
  return file;
}
function argVal(args: string[], prefix: string): string | undefined {
  const hit = args.find(a => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'خطای نامشخص');

function cachedHistory(insCode: string): Bar[] | null {
  try {
    const file = path.join(CACHE_DIR, `history-${insCode}.json`);
    if (!existsSync(file)) return null;
    if (Date.now() - statSync(file).mtimeMs > HISTORY_TTL_MS) return null;
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as { bars?: Bar[] };
    return Array.isArray(parsed.bars) && parsed.bars.length ? parsed.bars : null;
  } catch {
    return null;
  }
}
function storeHistory(insCode: string, bars: Bar[]) {
  ensureDirs();
  writeFileSync(path.join(CACHE_DIR, `history-${insCode}.json`), JSON.stringify({ at: Date.now(), bars }), 'utf8');
}

async function getHistory(insCode: string, isin: string | null, fresh: boolean, errors: string[]): Promise<Bar[]> {
  if (!fresh) {
    const hit = cachedHistory(insCode);
    if (hit) return hit;
  }
  try {
    const bars = await fetchDailyHistoryFull(insCode);
    if (bars.length) {
      storeHistory(insCode, bars);
      return bars;
    }
    errors.push('تاریخچهٔ TSETMC خالی برگشت.');
  } catch (e) {
    errors.push(`تاریخچهٔ TSETMC: ${errMsg(e)}`);
  }
  if (isin) {
    try {
      const bars = await fetchWebgwHistoryArchive(isin);
      if (bars.length) {
        storeHistory(insCode, bars);
        return bars;
      }
      errors.push('تاریخچهٔ گیت‌وی رسمی بورس (webgw) نیز خالی برگشت.');
    } catch (e) {
      errors.push(`تاریخچهٔ webgw: ${errMsg(e)}`);
    }
  }
  return cachedHistory(insCode) ?? [];
}

async function fetchOptionWatchAll(errors: string[]): Promise<TseOptionContract[]> {
  const base = (process.env.BOT_TSETMC_BASE || 'https://cdn.tsetmc.com').replace(/\/+$/, '');
  const all: TseOptionContract[] = [];
  for (const flow of [1, 2] as const) {
    try {
      const { fetchJsonUrl } = await import('../src/shared/utils/iran-sources');
      const payload = await fetchJsonUrl(`${base}/api/Instrument/GetInstrumentOptionMarketWatch/${flow}`, {
        sourceFa: `زنجیرهٔ آپشن TSETMC (جریان ${flow})`,
      });
      const parsed = parseTseOptionWatch(payload, Date.now(), flow);
      if (!parsed.length) errors.push(`جریان آپشن ${flow}: پاسخ رسید ولی قرارداد قابل‌خواندن نداشت.`);
      all.push(...parsed);
    } catch (e) {
      errors.push(`زنجیرهٔ آپشن جریان ${flow}: ${errMsg(e)}`);
    }
  }
  return all;
}

async function fetchClientFlow(insCode: string, bars: Bar[]): Promise<ClientFlowSummary> {
  const days: number[] = [];
  try {
    const cur = await fetchClientTypeCurrent(insCode);
    if (cur?.retailNetPct !== null && cur?.retailNetPct !== undefined) days.push(cur.retailNetPct);
  } catch {
    // optional source
  }
  const recentDates = [...new Set(bars.slice(-7).map(b => new Date(b.t).toISOString().slice(0, 10).replace(/-/g, '')))];
  for (const d of recentDates) {
    try {
      const day = await fetchClientTypeHistoryDay(insCode, d);
      if (day?.retailNetPct !== null && day?.retailNetPct !== undefined) days.push(day.retailNetPct);
      await sleep(300);
    } catch {
      // optional source; partial days still usable
    }
  }
  if (!days.length) return { retailNetPct: null, days: 0, note: 'دادهٔ حقیقی/حقوقی قابل‌خواندن نبود' };
  return {
    retailNetPct: Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 100) / 100,
    days: days.length,
    note: 'میانگین روزهای نمونهٔ اخیر',
  };
}

interface Dossier {
  symbolFa: string;
  insCode: string;
  companyName: string;
  sectorFa: string | null;
  generatedAt: number;
  barsUsed: number;
  barsFrom: number | null;
  barsTo: number | null;
  sourceErrors: string[];
  analysis: SymbolAnalysis;
  disclosures: DisclosureItem[];
  supervisor: { at: number | null; text: string }[];
  clientFlow: ClientFlowSummary;
  adjustments: number;
  chain: ReturnType<typeof summarizeTseChain> | null;
  expert: ExpertUnderlyingReport | null;
}

async function buildDossier(
  query: string,
  opts: { years?: number; fresh?: boolean; withNews?: boolean; watch?: TseOptionContract[] | null } = {},
): Promise<Dossier> {
  const errors: string[] = [];
  const resolved = await resolveSymbol(query);
  if (!resolved) throw new Error(`نماد «${query}» در TSETMC پیدا نشد. با دستور search امتحان کنید.`);
  const { insCode, symbolFa } = resolved;

  const [infoR, closingR] = await Promise.allSettled([
    fetchInstrumentInfo(insCode),
    fetchClosingInfo(insCode),
  ]);
  const info = infoR.status === 'fulfilled' ? infoR.value : null;
  if (infoR.status === 'rejected') errors.push(`اطلاعات نماد: ${errMsg(infoR.reason)}`);
  if (closingR.status === 'rejected') errors.push(`قیمت روز: ${errMsg(closingR.reason)}`);

  const allBars = await getHistory(insCode, info?.isin ?? null, opts.fresh ?? false, errors);
  const years = opts.years ?? 5;
  const cutoff = Date.now() - years * 365.25 * 86400000;
  const bars = allBars.filter(b => b.t >= cutoff);
  const useBars = bars.length >= 20 ? bars : allBars;

  let disclosures: DisclosureItem[] = [];
  if (opts.withNews !== false) {
    try {
      const found = await fetchCodalDisclosures(symbolFa, { pages: 2 });
      disclosures = found.map(d => ({
        title: d.title,
        publishedAt: d.publishedAt,
        url: d.url ?? undefined,
        pdfUrl: d.pdfUrl ?? undefined,
      }));
      if (!disclosures.length) errors.push('کدال: اطلاعیه‌ای برای این نماد برنگشت.');
    } catch (e) {
      errors.push(`کدال (جستجوی رسمی): ${errMsg(e)}`);
      try {
        const fb = await fetchCodalByInsCode(insCode);
        disclosures = fb.map(d => ({ title: d.title, publishedAt: d.publishedAt }));
        if (disclosures.length) errors.push('اطلاعیه‌ها از پیش‌نمای کدال روی TSETMC خوانده شدند (بدون لینک PDF).');
      } catch (e2) {
        errors.push(`کدال (TSETMC): ${errMsg(e2)}`);
      }
    }
  }

  const [flowR, msgsR, adjR] = await Promise.allSettled([
    fetchClientFlow(insCode, useBars),
    fetchSupervisorMessages(insCode),
    fetchPriceAdjustments(insCode),
  ]);
  const clientFlow: ClientFlowSummary =
    flowR.status === 'fulfilled' ? flowR.value : { retailNetPct: null, days: 0, note: errMsg((flowR as PromiseRejectedResult).reason) };
  if (flowR.status === 'rejected') errors.push(`حقیقی/حقوقی: ${errMsg(flowR.reason)}`);
  const supervisor =
    msgsR.status === 'fulfilled' ? msgsR.value.slice(0, 20).map(m => ({ at: m.publishedAt, text: m.subjectFa ? `${m.subjectFa} — ${m.bodyFa}` : m.bodyFa })) : [];
  if (msgsR.status === 'rejected') errors.push(`پیام ناظر: ${errMsg(msgsR.reason)}`);
  const adjustments = adjR.status === 'fulfilled' ? adjR.value.length : 0;
  if (adjR.status === 'rejected') errors.push(`تعدیلات: ${errMsg(adjR.reason)}`);

  let watch = opts.watch;
  if (watch === undefined || watch === null) {
    watch = await fetchOptionWatchAll(errors);
  }
  const chainContracts = watch.filter(c => c.underlyingInsCode === insCode || c.underlyingSymbol === symbolFa);
  const chain = chainContracts.length ? summarizeTseChain(chainContracts) : null;

  const analysis = analyzeSymbol({
    symbolFa,
    companyName: info?.nameFa,
    bars: useBars,
    disclosures,
    clientFlow,
    hasOptions: chainContracts.length > 0,
  });
  const expert = chainContracts.length
    ? analyzeUnderlyingForExpert({
        underlyingSymbol: symbolFa,
        spot: closingR.status === 'fulfilled' ? (closingR.value.last ?? closingR.value.close ?? 0) : (chainContracts[0]?.underlyingPrice ?? 0),
        contracts: chainContracts,
        bars: useBars,
        analysis,
      })
    : null;

  return {
    symbolFa,
    insCode,
    companyName: info?.nameFa ?? symbolFa,
    sectorFa: info?.sectorFa ?? null,
    generatedAt: Date.now(),
    barsUsed: useBars.length,
    barsFrom: useBars[0]?.t ?? null,
    barsTo: useBars[useBars.length - 1]?.t ?? null,
    sourceErrors: errors,
    analysis,
    disclosures: disclosures.slice(0, 40),
    supervisor,
    clientFlow,
    adjustments,
    chain,
    expert,
  };
}

function dossierMarkdown(d: Dossier): string {
  const a = d.analysis;
  const t = a.technicals;
  const lines: string[] = [
    `# پروندهٔ نماد ${d.symbolFa} — ${d.companyName}`,
    ``,
    `- زمان تولید: ${stamp(d.generatedAt)}`,
    `- صنعت: ${d.sectorFa ?? '—'} • کد TSETMC: ${d.insCode}`,
    `- کندل روزانه استفاده‌شده: ${fa(d.barsUsed)} (${d.barsFrom ? jDate(d.barsFrom) : '—'} تا ${d.barsTo ? jDate(d.barsTo) : '—'})`,
    `- امتیاز تحلیل: **${a.score === null ? 'داده ناکافی' : fa(a.score)} از ۱۰۰** • حکم: **${a.verdict}** • روند: ${a.trendFa}`,
    ``,
    `## ریز امتیاز`,
    ``,
    `| عامل | امتیاز | سقف | جزئیات |`,
    `|---|---:|---:|---|`,
    ...a.factors.map(f => `| ${f.labelFa} | ${fa(f.points)} | ${fa(f.maxPoints)} | ${f.detailFa} |`),
    ``,
  ];
  if (t) {
    lines.push(
      `## تکنیکال`,
      ``,
      `- آخرین قیمت پایانی: ${price(t.lastClose)} ریال`,
      `- SMA20/50/200: ${price(t.sma20)} / ${price(t.sma50)} / ${price(t.sma200)}`,
      `- RSI14: ${num(t.rsi14)} • MACD هیستوگرام: ${num(t.macd?.histogram)}`,
      `- HV20/HV60: ${pct(t.hv20Pct)} / ${pct(t.hv60Pct)} • ATR روزانه: ${pct(t.atrPct)}`,
      `- بازده ۱/۳/۶/۱۲ ماهه (روز معاملاتی): ${pct(t.returns.d21)} / ${pct(t.returns.d63)} / ${pct(t.returns.d126)} / ${pct(t.returns.d252)}`,
      `- فاصله از سقف سالانه: ${pct(t.from52wHighPct)} • حداکثر افت بازه: ${pct(t.maxDrawdown250Pct)}`,
      `- حمایت‌ها: ${t.supports.map(s => `${price(s.price)} (${fa(s.touches)})`).join('، ') || '—'}`,
      `- مقاومت‌ها: ${t.resistances.map(s => `${price(s.price)} (${fa(s.touches)})`).join('، ') || '—'}`,
      ``,
    );
  }
  lines.push(`## محرک‌ها و ریسک‌ها`, ``);
  for (const c of a.catalystsFa) lines.push(`- ✅ ${c}`);
  for (const r of a.risksFa) lines.push(`- ⚠️ ${r}`);
  lines.push(``, `## جریان پول حقیقی`, ``, `- خالص خرید حقیقی: ${pct(d.clientFlow.retailNetPct)} (${fa(d.clientFlow.days)} روز نمونه)`, ``);
  lines.push(`## اطلاعیه‌های کدال (تازه‌ترین‌ها)`, ``);
  for (const x of d.disclosures.slice(0, 15)) {
    lines.push(`- ${x.publishedAt ? jDate(x.publishedAt) : '—'} — ${x.title}${x.url ? ` — [مشاهده](${x.url})` : ''}${x.pdfUrl ? ` [PDF](${x.pdfUrl})` : ''}`);
  }
  if (!d.disclosures.length) lines.push('- اطلاعیه‌ای در دادهٔ ورودی نبود.');
  lines.push(``, `## پیام‌های ناظر`, ``);
  for (const m of d.supervisor.slice(0, 10)) lines.push(`- ${m.at ? jDate(m.at) : '—'} — ${m.text.slice(0, 220)}`);
  if (!d.supervisor.length) lines.push('- پیامی دریافت نشد.');
  if (d.chain) {
    lines.push(
      ``,
      `## زنجیرهٔ آپشن`,
      ``,
      `- قراردادها: ${fa(d.chain.totalContracts)} • PCR(OI): ${num(d.chain.pcrOi, 2)} • Max Pain: ${d.chain.maxPainStrike ? price(d.chain.maxPainStrike) : '—'}`,
    );
  }
  if (d.expert) {
    lines.push(``, `## پیشنهادهای آپشن همین نماد`, ``);
    for (const r of d.expert.recommendations.slice(0, 5)) lines.push(...recommendationLines(r));
  }
  if (d.sourceErrors.length) {
    lines.push(``, `## خطاهای منبع (دادهٔ جعلی ساخته نشد)`, ``);
    for (const e of d.sourceErrors) lines.push(`- ${e}`);
  }
  lines.push(``, `> تحلیل خودکار برای معاملهٔ آزمایشی است و توصیهٔ قطعی خرید/فروش یا تضمین سود نیست.`, ``);
  return lines.join('\n');
}

function recommendationLines(r: ExpertRecommendation): string[] {
  const legs = r.legs
    .map(l => `${l.qty > 1 ? `${fa(l.qty)}× ` : ''}${l.side === 'buy' ? 'خرید' : 'فروش'} ${l.kind === 'call' ? 'کال' : 'پوت'} ${l.symbol} (استرایک ${price(l.strike)}، ${fa(l.daysToExpiry)} روز، ${price(l.executablePrice)})`)
    .join(' + ');
  return [
    `- **${r.underlyingSymbol} — ${r.titleFa}** (امتیاز ${fa(r.score)})`,
    `  - پاها: ${legs}`,
    `  - خالص پرداختی هر قرارداد: ${price(r.netDebitPerContract)} ریال • حداکثر زیان/سود در سررسید (بازه بررسی): ${price(r.maxLossPerContract)} / ${price(r.maxProfitPerContract)} ریال • نقاط سربه‌سر: ${r.breakevens.map(b => price(b)).join('، ') || '—'}`,
    ...(r.marginPerContract !== null ? [`  - وجه تضمین هر قرارداد: ${price(r.marginPerContract)} ریال`] : []),
    ...r.reasonsFa.map(x => `  - دلیل: ${x}`),
    ...r.risksFa.map(x => `  - ریسک: ${x}`),
  ];
}

function expertMarkdown(title: string, reports: ExpertUnderlyingReport[], top: ExpertRecommendation[]): string {
  const lines = [
    `# ${title}`,
    ``,
    `- زمان: ${stamp(Date.now())}`,
    ``,
    `## برترین پیشنهادهای آپشن کل بازار`,
    ``,
  ];
  for (const r of top) lines.push(...recommendationLines(r), ``);
  lines.push(`## خلاصهٔ هر نماد دارای اختیار`, ``);
  lines.push(`| نماد پایه | روند | امتیاز سهام | IVAtm٪ | HV٪ | نسبت IV/HV | PCR(OI) | MaxPain | پیشنهاد برتر |`);
  lines.push(`|---|---|---:|---:|---:|---:|---:|---:|---|`);
  for (const r of reports) {
    const best = r.recommendations[0];
    lines.push(
      `| ${r.underlyingSymbol} | ${r.trendFa} | ${r.analysisScore === null ? '—' : fa(r.analysisScore)} | ${num(r.atmIvPct)} | ${num(r.hvPct)} | ${num(r.ivVsHv, 2)} | ${num(r.pcrOi, 2)} | ${r.maxPainStrike ? price(r.maxPainStrike) : '—'} | ${best ? `${best.titleFa} (${fa(best.score)})` : '—'} |`,
    );
  }
  lines.push(``, `> محاسبات با قیمت قابل‌اجرا (Ask برای خرید، Bid برای فروش) و قواعد بورس ایران انجام شده؛ قبل از هر تصمیم، نقدشوندگی و وجه تضمین را در پنل بررسی کنید.`, ``);
  return lines.join('\n');
}

async function runDossierCommand(query: string, years: number, fresh: boolean) {
  console.log(`در حال ساخت پروندهٔ «${query}» (تاریخچهٔ ${fa(years)}ساله + کدال + آپشن)…`);
  const d = await buildDossier(query, { years, fresh });
  const jsonFile = writeJson(`dossier-${d.symbolFa}.json`, d);
  const mdFile = writeReport(`dossier-${d.symbolFa}.md`, dossierMarkdown(d));
  console.log(`\n${d.symbolFa} | امتیاز ${d.analysis.score ?? '—'} | ${d.analysis.verdict} | روند ${d.analysis.trendFa} | کندل ${fa(d.barsUsed)}`);
  for (const f of d.analysis.factors) console.log(`  ${f.labelFa}: ${fa(f.points)}/${fa(f.maxPoints)} — ${f.detailFa}`);
  if (d.sourceErrors.length) {
    console.log('\nخطاهای منبع:');
    d.sourceErrors.forEach(e => console.log(`  ! ${e}`));
  }
  console.log(`\nخروجی: ${jsonFile}\n       ${mdFile}`);
}

async function runScreenCommand(symbols: string[], withNews: boolean) {
  console.log(`اسکرینر: بررسی ${fa(symbols.length)} نماد${withNews ? ' با کدال' : ' (بدون کدال)'}…`);
  const analyses: SymbolAnalysis[] = [];
  const errors: string[] = [];
  for (const s of symbols) {
    try {
      const d = await buildDossier(s, { years: 3, withNews });
      analyses.push(d.analysis);
      console.log(`  ${s}: ${d.analysis.score ?? 'داده ناکافی'} — ${d.analysis.verdict}`);
    } catch (e) {
      errors.push(`${s}: ${errMsg(e)}`);
      console.log(`  ${s}: ناموفق (${errMsg(e)})`);
    }
  }
  const ranked = rankAnalyses(analyses);
  const md = [
    `# اسکرینر نمادهای بورس ایران`,
    ``,
    `- زمان: ${stamp(Date.now())}`,
    `- برترها برای بررسی خرید (نه سیگنال قطعی):`,
    ``,
    `| رتبه | نماد | امتیاز | حکم | روند | RSI | بازده ۳ماهه٪ | HV60٪ |`,
    `|---:|---|---:|---|---|---:|---:|---:|`,
    ...ranked.map((a, i) => {
      const t = a.technicals;
      return `| ${fa(i + 1)} | ${a.symbolFa} | ${a.score === null ? '—' : fa(a.score)} | ${a.verdict} | ${a.trendFa} | ${num(t?.rsi14)} | ${num(t?.returns.d63)} | ${num(t?.hv60Pct)} |`;
    }),
    ``,
    ...errors.map(e => `- خطا: ${e}`),
    ``,
    `> برای ورود به هر نماد، پروندهٔ کاملش را بسازید: npm run bot -- dossier <نماد>`,
    ``,
  ].join('\n');
  const jf = writeJson('screen.json', { at: Date.now(), ranked: analyses, errors });
  const mf = writeReport('screen.md', md);
  console.log(`\nخروجی: ${jf}\n       ${mf}`);
}

async function buildExpertReports(fresh: boolean) {
  const errors: string[] = [];
  const watch = await fetchOptionWatchAll(errors);
  if (!watch.length) throw new Error(`زنجیرهٔ آپشن دریافت نشد. ${errors.join(' | ')}`);
  const byUnderlying = new Map<string, TseOptionContract[]>();
  for (const c of watch) {
    const key = c.underlyingInsCode || c.underlyingSymbol;
    byUnderlying.set(key, [...(byUnderlying.get(key) ?? []), c]);
  }
  const reports: ExpertUnderlyingReport[] = [];
  for (const [key, contracts] of byUnderlying) {
    const symbolFa = contracts[0].underlyingSymbol;
    const spot = contracts[0].underlyingPrice || contracts[0].underlyingClose;
    const bars = await getHistory(key, null, fresh, errors);
    const analysis =
      bars.length >= 60
        ? analyzeSymbol({ symbolFa, bars, hasOptions: true })
        : analyzeSymbol({ symbolFa, bars, hasOptions: true });
    reports.push(analyzeUnderlyingForExpert({ underlyingSymbol: symbolFa, spot, contracts, bars, analysis }));
    console.log(
      `  ${symbolFa}: روند ${analysis.trendFa} | امتیاز سهام ${analysis.score ?? '—'} | IV/HV ${num(reports[reports.length - 1].ivVsHv, 2)} | ${fa(reports[reports.length - 1].recommendations.length)} پیشنهاد`,
    );
  }
  return { reports, errors, watchCount: watch.length };
}

async function runOptionsCommand(fresh: boolean, topN: number) {
  console.log('کارشناس آپشن: دریافت زنجیرهٔ همهٔ نمادها و تاریخچهٔ پایه‌ها…');
  const { reports, errors } = await buildExpertReports(fresh);
  const top = rankExpertRecommendations(reports, topN);
  const jf = writeJson('options-expert.json', { at: Date.now(), reports, top, errors });
  const mf = writeReport('options-expert.md', expertMarkdown('گزارش کارشناس آپشن — بهترین خرید/فروش آپشن', reports, top));
  console.log('\nبرترین پیشنهادها:');
  for (const r of top) for (const line of recommendationLines(r)) console.log(line);
  if (errors.length) errors.forEach(e => console.log(`  ! ${e}`));
  console.log(`\nخروجی: ${jf}\n       ${mf}`);
}

async function sendBale(text: string): Promise<boolean> {
  const token = process.env.BALE_BOT_TOKEN?.trim();
  const chatId = process.env.BALE_CHAT_ID?.trim();
  if (!token || !chatId) return false;
  try {
    const res = await fetch(`https://tapi.bale.ai/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 1800) }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function runWatch(intervalSec: number) {
  console.log(`حالت پایش پیوسته شروع شد؛ هر ${fa(intervalSec)} ثانیه. برای توقف Ctrl+C بزنید.`);
  console.log('در هر چرخه: اسکرینر سبک (بدون کدال) + کارشناس آپشن. اعلان بله فقط وقتی ترکیب برترها عوض شود.');
  let lastSignature = '';
  let stopped = false;
  process.on('SIGINT', () => {
    stopped = true;
    console.log('\nپایش متوقف شد.');
  });
  while (!stopped) {
    const started = Date.now();
    try {
      const analyses: SymbolAnalysis[] = [];
      for (const a of assets) {
        const t = cachedHistory(assetTseCodes[a]);
        const bars = t ?? (await getHistory(assetTseCodes[a], null, false, []));
        if (bars.length) analyses.push(analyzeSymbol({ symbolFa: assetSymbols[a], companyName: assetNames[a], bars, hasOptions: true }));
      }
      writeJson('screen.json', { at: started, ranked: rankAnalyses(analyses), live: true });
      const { reports } = await buildExpertReports(false).catch(() => ({ reports: [] as ExpertUnderlyingReport[] }));
      if (reports.length) {
        const top = rankExpertRecommendations(reports, 5);
        writeJson('options-expert.json', { at: Date.now(), reports, top });
        writeReport('options-expert.md', expertMarkdown('گزارش کارشناس آپشن — پایش خودکار', reports, top));
        const signature = top.map(r => `${r.id}:${r.legs.map(l => l.symbol).join('+')}`).join('|');
        if (signature && signature !== lastSignature) {
          lastSignature = signature;
          const text =
            'محسن‌بات — تازه‌ترین پیشنهادهای آپشن:\n' +
            top.slice(0, 3).map(r => `• ${r.underlyingSymbol}: ${r.titleFa} (امتیاز ${r.score})`).join('\n');
          if (await sendBale(text)) console.log('اعلان بله ارسال شد.');
        }
      }
      console.log(`${stamp(Date.now())} — چرخه کامل شد.`);
    } catch (e) {
      console.error(`خطای چرخه: ${errMsg(e)}`);
    }
    const elapsed = Date.now() - started;
    await sleep(Math.max(5000, intervalSec * 1000 - elapsed));
  }
}

// ---------- demo (offline fixture, clearly labelled) ----------

function demoBars(endPrice: number, driftPctPerDay: number, volPct: number, days = 300, seed = 7): Bar[] {
  let state = seed;
  const rand = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  const out: Bar[] = [];
  let price = endPrice / Math.pow(1 + driftPctPerDay / 100, days);
  const start = Date.UTC(2025, 0, 6, 9);
  for (let i = 0; i < days; i++) {
    const shock = (rand() - 0.5) * 2 * volPct;
    const open = price;
    price = Math.max(10, price * (1 + (driftPctPerDay + shock) / 100));
    const t = start + i * 86400000;
    out.push({ t, o: Math.round(open), h: Math.round(Math.max(open, price) * 1.01), l: Math.round(Math.min(open, price) * 0.99), c: Math.round(price), v: Math.round(1000000 * (0.7 + rand())) });
  }
  return out;
}

function demoContracts(underlying: string, spot: number, prefix: string, at: number, expiryDays = 30): TseOptionContract[] {
  const expiry = new Date(at + expiryDays * 86400000).toISOString().slice(0, 10);
  const strikes = [0.9, 0.95, 1, 1.05, 1.1].map(m => Math.round((spot * m) / 10) * 10);
  const out: TseOptionContract[] = [];
  for (const kind of ['call', 'put'] as const) {
    for (const strike of strikes) {
      const dist = Math.abs(strike - spot) / spot;
      const intrinsic = kind === 'call' ? Math.max(0, spot - strike) : Math.max(0, strike - spot);
      const premium = Math.max(10, Math.round(intrinsic + spot * 0.06 * Math.exp(-dist * 12)));
      out.push({
        insCode: `${prefix}${kind}${strike}`,
        symbol: `${prefix}${strike}`,
        name: `${prefix}${strike}`,
        kind,
        underlyingInsCode: underlying,
        underlyingSymbol: underlying === assetTseCodes.FOLD ? 'فولاد' : underlying,
        underlyingPrice: spot,
        underlyingClose: spot,
        strike,
        contractSize: 1000,
        contractSizeVerified: true,
        expiryDate: expiry,
        daysToExpiry: expiryDays,
        bid: Math.max(1, Math.round(premium * 0.94)),
        bidQty: 5000,
        ask: Math.round(premium * 1.06),
        askQty: 5000,
        last: premium,
        close: premium,
        volume: 800,
        value: premium * 800 * 1000,
        trades: 40,
        openInterest: 9000,
        flow: 1,
        at,
      });
    }
  }
  return out;
}

function runDemo() {
  const now = Date.now();
  const barsFold = demoBars(4200, 0.22, 1.4, 300, 11); // uptrend
  const barsKhodro = demoBars(3100, -0.18, 1.8, 300, 23); // downtrend
  const disclosures: DisclosureItem[] = [
    { title: 'انعقاد قرارداد فروش صادراتی و رشد فروش ماهانه', publishedAt: now - 5 * 86400000 },
    { title: 'تقسیم سود نقدی پس از مجمع عمومی', publishedAt: now - 40 * 86400000 },
  ];
  const barsShasta = demoBars(2600, 0, 0.7, 300, 30); // sideways (seed verified خنثی)
  const aShasta = analyzeSymbol({ symbolFa: 'شستا', bars: barsShasta, hasOptions: true, now });
  const aFold = analyzeSymbol({ symbolFa: 'فولاد', bars: barsFold, disclosures, hasOptions: true, now });
  const aKhodro = analyzeSymbol({ symbolFa: 'خودرو', bars: barsKhodro, disclosures: [], hasOptions: true, now });
  const contracts = [
    ...demoContracts(assetTseCodes.FOLD, barsFold[barsFold.length - 1].c, 'ضفلا', now, 30),
    ...demoContracts(assetTseCodes.KHODRO, barsKhodro[barsKhodro.length - 1].c, 'ضخود', now, 30),
    ...demoContracts(assetTseCodes.SHASTA, barsShasta[barsShasta.length - 1].c, 'ضشتا', now, 30),
  ];
  // demoContracts() labels only FOLD correctly; fix symbols for the report:
  for (const c of contracts) if (c.underlyingInsCode === assetTseCodes.KHODRO) c.underlyingSymbol = 'خودرو';
  for (const c of contracts) if (c.underlyingInsCode === assetTseCodes.SHASTA) c.underlyingSymbol = 'شستا';
  const repFold = analyzeUnderlyingForExpert({ underlyingSymbol: 'فولاد', spot: barsFold[barsFold.length - 1].c, contracts: contracts.filter(c => c.underlyingSymbol === 'فولاد'), bars: barsFold, analysis: aFold, options: { now } });
  const repKhodro = analyzeUnderlyingForExpert({ underlyingSymbol: 'خودرو', spot: barsKhodro[barsKhodro.length - 1].c, contracts: contracts.filter(c => c.underlyingSymbol === 'خودرو'), bars: barsKhodro, analysis: aKhodro, options: { now } });
  const repShasta = analyzeUnderlyingForExpert({ underlyingSymbol: 'شستا', spot: barsShasta[barsShasta.length - 1].c, contracts: contracts.filter(c => c.underlyingSymbol === 'شستا'), bars: barsShasta, analysis: aShasta, options: { now } });
  const top = rankExpertRecommendations([repFold, repKhodro, repShasta], 6);
  const md = [
    `# خروجی نمایشی (FIXTURE) — ربات بدون اینترنت`,
    ``,
    `این گزارش با دادهٔ ساختگیِ تست ساخته شده تا نصب بررسی شود؛ **دادهٔ بازار واقعی نیست**.`,
    ``,
    `- فولاد (روند مصنوعی صعودی): امتیاز ${aFold.score ?? '—'} حکم ${aFold.verdict}`,
    `- خودرو (روند مصنوعی نزولی): امتیاز ${aKhodro.score ?? '—'} حکم ${aKhodro.verdict}`,
    `- شستا (روند مصنوعی رنج): امتیاز ${aShasta.score ?? '—'} حکم ${aShasta.verdict} روند ${aShasta.trendFa}`,
    ``,
    expertMarkdown('کارشناس آپشن نمایشی', [repFold, repKhodro, repShasta], top),
  ].join('\n');
  const jf = writeJson('demo.json', { at: now, demo: true, aFold, aKhodro, aShasta, reports: [repFold, repKhodro, repShasta], top });
  const mf = writeReport('demo.md', md);
  console.log('حالت نمایشی (دادهٔ ساختگی fixture) اجرا شد:');
  console.log(`  فولاد: امتیاز ${aFold.score} — ${aFold.verdict} | خودرو: امتیاز ${aKhodro.score} — ${aKhodro.verdict} | شستا: امتیاز ${aShasta.score} — ${aShasta.verdict} (${aShasta.trendFa})`);
  for (const r of top) console.log(`  پیشنهاد: ${r.underlyingSymbol} ${r.titleFa} امتیاز ${r.score}`);
  console.log(`\nخروجی: ${jf}\n       ${mf}`);
}

// ---------- CLI ----------

function printHelp() {
  console.log(`
محسن‌بات — ربات محلی بورس ایران
دستورها:
  npm run bot -- sources                       فهرست منابع و تست اتصال
  npm run bot -- search <بخشی از نام نماد>     پیدا کردن نماد در TSETMC
  npm run bot -- dossier <نماد> [--years=5]     پروندهٔ کامل نماد: نمودار چندساله + کدال + حقیقی/حقوقی + پیام ناظر + آپشن
  npm run bot -- screen [--news]               رتبه‌بندی نمادهای خوب برای خرید (پیش‌فرض: ۶ پایهٔ آپشن)
  npm run bot -- screen <نماد،نماد> [--news]    رتبه‌بندی نمادهای دلخواه
  npm run bot -- options [--top=10]            کارشناس آپشن: بهترین خرید/فروش آپشن بین همهٔ پایه‌ها
  npm run bot -- watch [--interval=120]        پایش خودکار پیوسته (Ctrl+C = توقف)
  npm run bot -- demo                           تست نصب بدون اینترنت (دادهٔ نمایشی)
محیط‌ها: BOT_TSETMC_BASE (پیش‌فرض https://cdn.tsetmc.com) • BALE_BOT_TOKEN و BALE_CHAT_ID برای اعلان بله
خروجی‌ها: پوشهٔ data/ و data/reports/ (در Git ذخیره نمی‌شوند)
`);
}

async function cmdSources() {
  console.log('منابع دادهٔ بورس ایران:\n');
  for (const s of IRAN_SOURCES) {
    console.log(`• ${s.nameFa} — ${s.baseUrl} [${s.access === 'api' ? 'API' : 'پورتال'}]`);
    console.log(`  وضعیت: ${s.statusFa}`);
    s.providesFa.forEach(p => console.log(`  - ${p}`));
  }
  console.log('\nتست اتصال زنده (APIها):');
  const probes: [string, string][] = [
    ['جستجوی نماد TSETMC', `https://cdn.tsetmc.com/api/Instrument/GetInstrumentSearch/${encodeURIComponent('فولاد')}`],
    ['کدال', `${CODAL_SEARCH_BASE}?Symbol=${encodeURIComponent('فولاد')}&PageNumber=1`],
    ['گیت‌وی رسمی tse.ir', `${TSE_WEBGW_BASE}/InstrumentProvider/api/v1/TradingView/time`],
  ];
  for (const [label, url] of probes) {
    const r = await probeSource(url);
    console.log(`  ${r.ok ? '✅' : '❌'} ${label}: ${r.detailFa}`);
  }
  console.log('\nاگر تست قرمز است روی سیستم داخل ایران اجرا کنید؛ TSETMC ممکن است از IP خارج ایران پاسخ ندهد.');
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0] ?? 'help';
  const rest = args.slice(1);
  const positional = rest.filter(a => !a.startsWith('--'));
  const fresh = rest.includes('--fresh');
  switch (cmd) {
    case 'help':
    case '--help':
    case '-h':
      printHelp();
      return;
    case 'sources':
      await cmdSources();
      return;
    case 'search': {
      const q = positional.join(' ').trim();
      if (!q) throw new Error('نام نماد را بنویسید؛ مثلاً: npm run bot -- search فولاد');
      const hits = await searchSymbols(q);
      if (!hits.length) console.log('نمادی پیدا نشد.');
      hits.slice(0, 20).forEach(h => console.log(`${h.symbolFa} — ${h.nameFa} (${h.insCode})`));
      return;
    }
    case 'dossier': {
      const q = positional.join(' ').trim();
      if (!q) throw new Error('نام نماد را بنویسید؛ مثلاً: npm run bot -- dossier فولاد');
      const years = Math.max(1, Math.min(15, Number(argVal(rest, '--years=') ?? 5) || 5));
      await runDossierCommand(q, years, fresh);
      return;
    }
    case 'screen': {
      const symArg = positional[0];
      const symbols = symArg ? symArg.split(/[،,]/).map(s => s.trim()).filter(Boolean) : assets.map(a => assetSymbols[a]);
      await runScreenCommand(symbols, rest.includes('--news'));
      return;
    }
    case 'options': {
      const topN = Math.max(1, Math.min(30, Number(argVal(rest, '--top=') ?? 10) || 10));
      await runOptionsCommand(fresh, topN);
      return;
    }
    case 'watch': {
      const interval = Math.max(30, Number(argVal(rest, '--interval=') ?? 120) || 120);
      await runWatch(interval);
      return;
    }
    case 'demo':
      runDemo();
      return;
    default:
      printHelp();
      throw new Error(`دستور ناشناخته: ${cmd}`);
  }
}

main().catch(err => {
  console.error(`\nخطا: ${errMsg(err)}`);
  process.exit(1);
});
