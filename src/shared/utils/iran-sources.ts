import { parseHistory } from './tsetmc';
import { assets, assetSymbols, assetTseCodes } from '../domain/types';
import type { Bar } from '../domain/types';

/**
 * Connectors to the public data sources of Iran's capital market, used by the local bot
 * (scripts/bot.ts) on the user's own PC inside Iran. Read-only only.
 *
 * Honesty rules mirrored from the web app:
 * - TSETMC's cdn.tsetmc.com endpoints are the exchange's public site backend, but there is
 *   NO documented public developer API/SLA for them; shapes may change. Parsers are tolerant
 *   and every fetch failure is reported per-source — never replaced by invented data.
 * - Codal search (search.codal.ir) is the code behind codal.ir's own disclosure search.
 *   It rate-limits (HTTP 429 / captcha) after burst use; the bot spaces pages out.
 * - webgw.tse.ir is the official tse.ir gateway (needs the full ISIN, Iran IP usually).
 */

export const TSETMC_CDN_BASE = 'https://cdn.tsetmc.com';
export const TSE_WEBGW_BASE = 'https://webgw.tse.ir';
export const CODAL_SEARCH_BASE = 'https://search.codal.ir/api/search/v2/q';
export const CODAL_SITE = 'https://www.codal.ir';

export interface SourceDef {
  id: string;
  nameFa: string;
  baseUrl: string;
  access: 'api' | 'portal';
  statusFa: string;
  providesFa: string[];
}

export const IRAN_SOURCES: SourceDef[] = [
  {
    id: 'tsetmc-cdn',
    nameFa: 'سایت TSETMC (cdn.tsetmc.com)',
    baseUrl: TSETMC_CDN_BASE,
    access: 'api',
    statusFa: 'عمومی و رایگان؛ API رسمی مستندشده‌ای ندارد و ممکن است تغییر کند',
    providesFa: [
      'تاریخچهٔ روزانهٔ کامل قیمت هر نماد (از اولین روز معامله)',
      'زنجیرهٔ اختیار معاملهٔ بورس و فرابورس (Flow 1 و 2)',
      'جستجوی نماد و اطلاعات نماد (EPS، صنعت، آستانه‌ها)',
      'حقیقی/حقوقی جاری و تاریخی هر روز',
      'پیام‌های ناظر نماد',
      'آخرین اطلاعیهٔ کدال هر نماد (پیش‌نما)',
      'تعدیلات قیمت/سرمایه',
    ],
  },
  {
    id: 'codal-search',
    nameFa: 'سامانهٔ کدال — جستجوی اطلاعیه‌ها',
    baseUrl: CODAL_SEARCH_BASE,
    access: 'api',
    statusFa: 'همان سرویس جستجوی سایت codal.ir؛ استفادهٔ پرفشار با محدودیت 429/کپچا مواجه می‌شود',
    providesFa: ['همهٔ اطلاعیه‌های نماد با لینک صفحه، PDF و Excel (گزارش ماهانه، صورت مالی، مجمع، افزایش سرمایه و…)'],
  },
  {
    id: 'tse-webgw',
    nameFa: 'گیت‌وی رسمی بورس تهران (webgw.tse.ir)',
    baseUrl: TSE_WEBGW_BASE,
    access: 'api',
    statusFa: 'زیرساخت رسمی tse.ir؛ کلید نماد ISIN کامل است و معمولاً فقط از IP ایران پاسخ می‌دهد',
    providesFa: ['تاریخچهٔ روزانهٔ کامل همراه ارزش بازار', 'دیده‌بان کامل بازار', 'آخرین معامله و بهترین سفارش هر نماد'],
  },
  {
    id: 'tsetmc-site',
    nameFa: 'سایت TSETMC',
    baseUrl: 'https://www.tsetmc.com',
    access: 'portal',
    statusFa: 'منبع رسمی تابلو؛ ربات از API عمومی همین سایت می‌خواند',
    providesFa: ['تابلو، نمودار، هم‌گروه‌ها و اطلاعات شرکت'],
  },
  {
    id: 'tse-site',
    nameFa: 'شرکت بورس تهران (tse.ir)',
    baseUrl: 'https://www.tse.ir',
    access: 'portal',
    statusFa: 'سایت رسمی بورس تهران',
    providesFa: ['نمودار و ابزار نماد (از طریق گیت‌وی webgw)'],
  },
  {
    id: 'ifb-site',
    nameFa: 'فرابورس ایران (ifb.ir)',
    baseUrl: 'https://www.ifb.ir',
    access: 'portal',
    statusFa: 'سایت رسمی فرابورس؛ دادهٔ تابلو از همان TSETMC خوانده می‌شود',
    providesFa: ['اطلاعات بازارهای فرابورس و نمادهای آن'],
  },
  {
    id: 'seo-site',
    nameFa: 'سازمان بورس (seo.ir)',
    baseUrl: 'https://www.seo.ir',
    access: 'portal',
    statusFa: 'مرجع مقررات و مصوبات (از جمله وجه تضمین اختیار ۱۴۰۴)',
    providesFa: ['مصوبات و مقررات بازار'],
  },
  {
    id: 'rahavard365',
    nameFa: 'ره‌آورد ۳۶۵ (rahavard365.com)',
    baseUrl: 'https://rahavard365.com',
    access: 'portal',
    statusFa: 'پلتفرم تجاری تحلیل بازار با مجوز سازمان بورس؛ API عمومی مستند ندارد — ربات داده‌ای از آن خزش نمی‌کند و فقط لینک نماد می‌دهد',
    providesFa: ['نمودار و تاریخچهٔ نمادها', 'دیده‌بان، نقشهٔ بازار و فیلتر', 'وضعیت تکنیکال تجمیعی و روند حقیقی/حقوقی', 'انتقال داده به اکسل (نسخهٔ نرم‌افزار)'],
  },
  {
    id: 'optionview',
    nameFa: 'آپشن‌ویو (OptionView)',
    baseUrl: 'https://ov.callputoption.ir',
    access: 'portal',
    statusFa: 'پلتفرم تخصصی اختیار معاملهٔ ایران؛ دادهٔ رایگان عمومی برای خزش ندارد — لینک و ایدهٔ رابط کاربری از آن گرفته شده است',
    providesFa: ['دیده‌بان اختیار با رتبه‌بندی و فیلتر', 'زنجیرهٔ آپشن و استراتژی‌ساز رنگی بر اساس جهت بازار', 'شبیه‌سازی معاملات اختیار و سهام (حساب مجازی)', 'Heatmap بازار اختیار'],
  },
  {
    id: 'tgju',
    nameFa: 'TGJU (شبکه اطلاع‌رسانی طلا و ارز)',
    baseUrl: 'https://www.tgju.org',
    access: 'portal',
    statusFa: 'پورتال عمومی قیمت طلا/ارز/سکه؛ برای زمینهٔ کلان پایه‌هایی مثل عیار — در نسخهٔ بعد کانکتور داده اضافه می‌شود',
    providesFa: ['قیمت طلا، سکه، ارز و انس جهانی (زمینهٔ صندوق‌های طلا مثل عیار)'],
  },
  {
    id: 'fipiran',
    nameFa: 'فیپیران (fipiran.ir)',
    baseUrl: 'https://www.fipiran.ir',
    access: 'portal',
    statusFa: 'مرجع رسمی اطلاعات صندوق‌های سرمایه‌گذاری',
    providesFa: ['NAV و ترکیب دارایی صندوق‌ها (مانند اهرم و عیار)'],
  },
];

const TSE_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  Referer: 'https://www.tsetmc.com/',
  Origin: 'https://www.tsetmc.com',
};

export interface FetchOpts {
  baseUrl?: string;
  timeoutMs?: number;
  /** Injectable for tests; defaults to global fetch. */
  fetchFn?: typeof fetch;
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function fetchJsonUrl(
  url: string,
  opts: FetchOpts & { headers?: Record<string, string>; sourceFa?: string } = {},
): Promise<unknown> {
  const timeoutMs = opts.timeoutMs ?? 20000;
  const doFetch = opts.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await doFetch(url, {
      method: 'GET',
      headers: opts.headers ?? TSE_HEADERS,
      signal: controller.signal,
    });
    if (res.status === 429) {
      throw new Error(
        `${opts.sourceFa ?? 'منبع'} موقتاً محدودشده است (HTTP 429)؛ چند دقیقه صبر کنید و دوباره تلاش کنید.`,
      );
    }
    if (!res.ok) throw new Error(`${opts.sourceFa ?? 'منبع'} با HTTP ${res.status} پاسخ داد.`);
    const text = await res.text();
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new Error(`${opts.sourceFa ?? 'منبع'} پاسخ JSON نداد (احتمالاً دسترسی محدود یا صفحهٔ HTML برگشته است).`);
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError')
      throw new Error(`${opts.sourceFa ?? 'منبع'} پاسخ نداد (Timeout پس از ${Math.round(timeoutMs / 1000)} ثانیه).`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const asRecord = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const numOf = (r: Record<string, unknown>, ...keys: string[]): number | null => {
  for (const k of keys) {
    const v = r[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  }
  return null;
};

const strOf = (r: Record<string, unknown>, ...keys: string[]): string => {
  for (const k of keys) {
    const v = r[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return '';
};

export const normalizeFa = (s: string) =>
  s
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tseBase = (opts: FetchOpts) => (opts.baseUrl ?? process.env.BOT_TSETMC_BASE ?? TSETMC_CDN_BASE).replace(/\/+$/, '');

/** Known liquid universe: the option underlyings the app already tracks (symbol -> insCode). */
export const KNOWN_SYMBOLS: { symbolFa: string; insCode: string; asset?: string }[] = assets.map(a => ({
  symbolFa: assetSymbols[a],
  insCode: assetTseCodes[a],
  asset: a,
}));

export interface SymbolSearchHit {
  insCode: string;
  symbolFa: string;
  nameFa: string;
}

export function parseInstrumentSearch(payload: unknown): SymbolSearchHit[] {
  const root = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(root?.instrumentSearch)
      ? root.instrumentSearch
      : Array.isArray(root?.data)
        ? root.data
        : [];
  const out: SymbolSearchHit[] = [];
  for (const item of list) {
    const r = asRecord(item);
    if (!r) continue;
    const insCode = strOf(r, 'insCode', 'InsCode', 'insCODE');
    const symbolFa = strOf(r, 'symbol', 'lVal18AFC', 'Symbol', 'title');
    if (!/^\d{5,20}$/.test(insCode) || !symbolFa) continue;
    out.push({ insCode, symbolFa, nameFa: strOf(r, 'name', 'lVal30', 'companyName', 'Name') || symbolFa });
  }
  return out;
}

export async function searchSymbols(query: string, opts: FetchOpts = {}): Promise<SymbolSearchHit[]> {
  const q = query.trim();
  if (!q) return [];
  const known = KNOWN_SYMBOLS.filter(k => normalizeFa(k.symbolFa) === normalizeFa(q));
  if (known.length) return known.map(k => ({ insCode: k.insCode, symbolFa: k.symbolFa, nameFa: k.symbolFa }));
  const payload = await fetchJsonUrl(`${tseBase(opts)}/api/Instrument/GetInstrumentSearch/${encodeURIComponent(q)}`, {
    ...opts,
    sourceFa: 'جستجوی نماد TSETMC',
  });
  return parseInstrumentSearch(payload);
}

/** Resolve a Persian symbol (or numeric insCode) to insCode + display symbol. */
export async function resolveSymbol(
  query: string,
  opts: FetchOpts = {},
): Promise<{ insCode: string; symbolFa: string; nameFa: string } | null> {
  const q = query.trim();
  if (/^\d{5,20}$/.test(q)) return { insCode: q, symbolFa: q, nameFa: q };
  const known = KNOWN_SYMBOLS.find(k => normalizeFa(k.symbolFa) === normalizeFa(q));
  if (known) return { insCode: known.insCode, symbolFa: known.symbolFa, nameFa: known.symbolFa };
  const hits = await searchSymbols(q, opts);
  const exact = hits.find(h => normalizeFa(h.symbolFa) === normalizeFa(q));
  const hit = exact ?? hits[0];
  return hit ? { insCode: hit.insCode, symbolFa: hit.symbolFa, nameFa: hit.nameFa } : null;
}

export interface InstrumentInfoSummary {
  insCode: string;
  symbolFa: string;
  nameFa: string;
  isin: string | null;
  sectorFa: string | null;
  subSectorFa: string | null;
  eps: number | null;
}

export function parseInstrumentInfo(payload: unknown, insCode: string): InstrumentInfoSummary {
  const root = asRecord(payload);
  const info = asRecord(root?.instrumentInfo) ?? asRecord(root?.instrumentIdentity) ?? root ?? {};
  const sector = asRecord(info.sector);
  const sub = asRecord(info.subSector);
  const isin = strOf(info, 'cIsin', 'CIsin', 'isin', 'ISIN');
  return {
    insCode,
    symbolFa: strOf(info, 'lVal18AFC', 'symbol', 'Symbol') || insCode,
    nameFa: strOf(info, 'lVal30', 'name', 'Name', 'companyName') || insCode,
    isin: /^[A-Z0-9]{12}$/.test(isin) ? isin : null,
    sectorFa: sector ? strOf(sector, 'lSecVal', 'name') || null : null,
    subSectorFa: sub ? strOf(sub, 'lSoSecVal', 'name') || null : null,
    eps: numOf(info, 'eps', 'EPS', 'estimatedEPS'),
  };
}

export async function fetchInstrumentInfo(insCode: string, opts: FetchOpts = {}): Promise<InstrumentInfoSummary> {
  const payload = await fetchJsonUrl(`${tseBase(opts)}/api/Instrument/GetInstrumentInfo/${insCode}`, {
    ...opts,
    sourceFa: 'اطلاعات نماد TSETMC',
  });
  return parseInstrumentInfo(payload, insCode);
}

/** Full daily history from the first trading day — the multi-year chart source. */
export async function fetchDailyHistoryFull(insCode: string, opts: FetchOpts = {}): Promise<Bar[]> {
  const payload = await fetchJsonUrl(
    `${tseBase(opts)}/api/ClosingPrice/GetClosingPriceDailyList/${insCode}/0`,
    { ...opts, sourceFa: 'تاریخچهٔ قیمت TSETMC' },
  );
  return parseHistory(payload);
}

export interface ClosingInfoSummary {
  insCode: string;
  close: number | null;
  last: number | null;
  yesterday: number | null;
  stateFa: string | null;
}

export function parseClosingInfo(payload: unknown, insCode: string): ClosingInfoSummary {
  const root = asRecord(payload);
  const info = asRecord(root?.closingPriceInfo) ?? root ?? {};
  return {
    insCode,
    close: numOf(info, 'pClosing', 'closingPrice', 'pc'),
    last: numOf(info, 'pDrCotVal', 'lastPrice', 'pl'),
    yesterday: numOf(info, 'priceYesterday', 'pYesterday', 'py'),
    stateFa: strOf(info, 'instrumentState', 'state', 'lVal30') || null,
  };
}

export async function fetchClosingInfo(insCode: string, opts: FetchOpts = {}): Promise<ClosingInfoSummary> {
  const payload = await fetchJsonUrl(`${tseBase(opts)}/api/ClosingPrice/GetClosingPriceInfo/${insCode}`, {
    ...opts,
    sourceFa: 'قیمت روز TSETMC',
  });
  return parseClosingInfo(payload, insCode);
}

export interface ClientTypeDay {
  dateYmd: string | null;
  buyVolRetail: number | null;
  sellVolRetail: number | null;
  buyVolInst: number | null;
  sellVolInst: number | null;
  /** Retail net buy volume share of (retail+institutional traded volume), %; + = retail net buying. */
  retailNetPct: number | null;
}

export function parseClientType(payload: unknown): ClientTypeDay | null {
  const root = asRecord(payload);
  const obj = asRecord(root?.clientType) ?? root;
  if (!obj) return null;
  const buyR = numOf(obj, 'buyVolumeI', 'buyVolI', 'qBuyI', 'buyI', 'retailBuyVolume', 'buyQuantityI');
  const sellR = numOf(obj, 'sellVolumeI', 'sellVolI', 'qSellI', 'sellI', 'retailSellVolume', 'sellQuantityI');
  const buyN = numOf(obj, 'buyVolumeN', 'buyVolN', 'qBuyN', 'buyN', 'instBuyVolume', 'buyQuantityN');
  const sellN = numOf(obj, 'sellVolumeN', 'sellVolN', 'qSellN', 'sellN', 'instSellVolume', 'sellQuantityN');
  const total = [buyR, sellR, buyN, sellN].reduce<number>((a, v) => a + (v ?? 0), 0);
  const retailNetPct =
    buyR !== null && sellR !== null && total > 0 ? Math.round(((buyR - sellR) / total) * 10000) / 100 : null;
  const dateRaw = strOf(obj, 'dEven', 'date', 'DEven');
  return {
    dateYmd: /^\d{8}$/.test(dateRaw) ? dateRaw : null,
    buyVolRetail: buyR,
    sellVolRetail: sellR,
    buyVolInst: buyN,
    sellVolInst: sellN,
    retailNetPct,
  };
}

export async function fetchClientTypeCurrent(insCode: string, opts: FetchOpts = {}): Promise<ClientTypeDay | null> {
  const payload = await fetchJsonUrl(`${tseBase(opts)}/api/ClientType/GetClientType/${insCode}/1/0`, {
    ...opts,
    sourceFa: 'حقیقی/حقوقی TSETMC',
  });
  return parseClientType(payload);
}

export async function fetchClientTypeHistoryDay(
  insCode: string,
  dateYmd: string,
  opts: FetchOpts = {},
): Promise<ClientTypeDay | null> {
  const payload = await fetchJsonUrl(
    `${tseBase(opts)}/api/ClientType/GetClientTypeHistory/${insCode}/${dateYmd}`,
    { ...opts, sourceFa: 'حقیقی/حقوقی تاریخی TSETMC' },
  );
  return parseClientType(payload);
}

export interface SupervisorMessage {
  publishedAt: number | null;
  subjectFa: string;
  bodyFa: string;
}

export function parseSupervisorMessages(payload: unknown): SupervisorMessage[] {
  const root = asRecord(payload);
  const list = Array.isArray(payload) ? payload : Array.isArray(root?.msg) ? root.msg : [];
  const out: SupervisorMessage[] = [];
  for (const item of list) {
    const r = asRecord(item);
    if (!r) continue;
    const body = strOf(r, 'msgBody', 'body', 'description', 'text', 'lVal');
    const subject = strOf(r, 'msgSubject', 'subject', 'title');
    if (!body && !subject) continue;
    const dateRaw = strOf(r, 'dEven', 'date', 'publishDateTime');
    let at: number | null = null;
    if (/^\d{8}$/.test(dateRaw)) at = Date.parse(`${dateRaw.slice(0, 4)}-${dateRaw.slice(4, 6)}-${dateRaw.slice(6, 8)}T09:00:00Z`);
    else if (!Number.isNaN(Date.parse(dateRaw))) at = Date.parse(dateRaw);
    out.push({ publishedAt: at, subjectFa: subject, bodyFa: body });
  }
  return out;
}

export async function fetchSupervisorMessages(
  insCode: string,
  opts: FetchOpts = {},
): Promise<SupervisorMessage[]> {
  const payload = await fetchJsonUrl(`${tseBase(opts)}/api/Msg/GetMsgByInsCode/${insCode}`, {
    ...opts,
    sourceFa: 'پیام ناظر TSETMC',
  });
  return parseSupervisorMessages(payload);
}

export interface PriceAdjustment {
  dateYmd: string | null;
  ratio: number | null;
}

export function parsePriceAdjustments(payload: unknown): PriceAdjustment[] {
  const root = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(root?.priceAdjustList)
      ? root.priceAdjustList
      : Array.isArray(root?.data)
        ? root.data
        : [];
  const out: PriceAdjustment[] = [];
  for (const item of list) {
    const r = asRecord(item);
    if (!r) continue;
    const d = strOf(r, 'dEven', 'date', 'DEven');
    out.push({ dateYmd: /^\d{8}$/.test(d) ? d : null, ratio: numOf(r, 'ratio', 'adjustRatio', 'factor') });
  }
  return out;
}

export async function fetchPriceAdjustments(insCode: string, opts: FetchOpts = {}): Promise<PriceAdjustment[]> {
  const payload = await fetchJsonUrl(`${tseBase(opts)}/api/ClosingPrice/GetPriceAdjustList/${insCode}`, {
    ...opts,
    sourceFa: 'تعدیلات قیمت TSETMC',
  });
  return parsePriceAdjustments(payload);
}

// ---------- Codal disclosures ----------

export interface CodalDisclosure {
  title: string;
  symbolFa: string;
  companyName: string;
  publishedAt: number | null;
  publishedRaw: string;
  tracingNo: string;
  url: string | null;
  pdfUrl: string | null;
  excelUrl: string | null;
}

const absolutizeCodal = (raw: string): string | null => {
  const s = raw.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  return `${CODAL_SITE}/${s.replace(/^\/+/, '')}`;
};

export function parseCodalSearch(payload: unknown): { disclosures: CodalDisclosure[]; page: number; pageCount: number } {
  const root = asRecord(payload);
  const letters = Array.isArray(root?.Letters) ? (root.Letters as unknown[]) : [];
  const disclosures: CodalDisclosure[] = [];
  for (const item of letters) {
    const r = asRecord(item);
    if (!r) continue;
    const title = strOf(r, 'Title', 'title');
    if (!title) continue;
    const publishedRaw = strOf(r, 'PublishDateTime', 'publishDateTime', 'DateTime');
    const parsed = Date.parse(publishedRaw);
    disclosures.push({
      title,
      symbolFa: strOf(r, 'Symbol', 'symbol'),
      companyName: strOf(r, 'CompanyName', 'companyName'),
      publishedAt: Number.isFinite(parsed) ? parsed : null,
      publishedRaw,
      tracingNo: strOf(r, 'TracingNo', 'tracingNo'),
      url: absolutizeCodal(strOf(r, 'Url', 'url')),
      pdfUrl: absolutizeCodal(strOf(r, 'PdfUrl', 'pdfUrl')),
      excelUrl: absolutizeCodal(strOf(r, 'ExcelUrl', 'excelUrl')),
    });
  }
  return {
    disclosures,
    page: numOf(root ?? {}, 'Page') ?? 1,
    pageCount: numOf(root ?? {}, 'PageNum', 'TotalPage') ?? 1,
  };
}

/**
 * Search Codal disclosures for a symbol. Pages are fetched sequentially with a gap
 * (default 1.2s) because Codal rate-limits burst traffic.
 */
export async function fetchCodalDisclosures(
  symbolFa: string,
  opts: FetchOpts & { pages?: number; gapMs?: number } = {},
): Promise<CodalDisclosure[]> {
  const pages = Math.max(1, Math.min(10, opts.pages ?? 2));
  const gapMs = opts.gapMs ?? 1200;
  const all: CodalDisclosure[] = [];
  for (let page = 1; page <= pages; page++) {
    if (page > 1) await sleep(gapMs);
    const params = new URLSearchParams({ Symbol: symbolFa, PageNumber: String(page) });
    const payload = await fetchJsonUrl(`${CODAL_SEARCH_BASE}?${params.toString()}`, {
      ...opts,
      headers: { ...TSE_HEADERS, Referer: 'https://www.codal.ir/', Origin: 'https://www.codal.ir' },
      sourceFa: 'جستجوی کدال',
    });
    const parsed = parseCodalSearch(payload);
    all.push(...parsed.disclosures);
    if (page >= parsed.pageCount) break;
  }
  return all;
}

/** Fallback preview disclosures straight from the TSETMC CDN (no links to PDF). */
export function parseCodalPreparedData(payload: unknown): CodalDisclosure[] {
  const root = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(root?.preparedData)
      ? root.preparedData
      : [];
  const out: CodalDisclosure[] = [];
  for (const item of list) {
    const r = asRecord(item);
    if (!r) continue;
    const title = strOf(r, 'title', 'Title', 'subject', 'msgSubject');
    if (!title) continue;
    const publishedRaw = strOf(r, 'publishDateTime', 'PublishDateTime', 'dEven', 'date');
    const parsed = Date.parse(publishedRaw);
    const rowId = strOf(r, 'mainTableRowID', 'MainTableRowId', 'tracingNo', 'TracingNo');
    out.push({
      title,
      symbolFa: strOf(r, 'symbol', 'Symbol'),
      companyName: strOf(r, 'companyName', 'CompanyName'),
      publishedAt: Number.isFinite(parsed) ? parsed : null,
      publishedRaw,
      tracingNo: rowId,
      url: null,
      pdfUrl: null,
      excelUrl: null,
    });
  }
  return out;
}

export async function fetchCodalByInsCode(insCode: string, top = 20, opts: FetchOpts = {}): Promise<CodalDisclosure[]> {
  const payload = await fetchJsonUrl(`${tseBase(opts)}/api/Codal/GetPreparedDataByInsCode/${top}/${insCode}`, {
    ...opts,
    sourceFa: 'اطلاعیهٔ کدال TSETMC',
  });
  return parseCodalPreparedData(payload);
}

// ---------- webgw (official tse.ir gateway, ISIN-keyed) ----------

export function parseWebgwHistory(payload: unknown): Bar[] {
  const list = Array.isArray(payload) ? payload : Array.isArray(asRecord(payload)?.data) ? (asRecord(payload)!.data as unknown[]) : [];
  const bars: Bar[] = [];
  for (const item of list) {
    const r = asRecord(item);
    if (!r) continue;
    const dateRaw = strOf(r, 'devenrlc', 'dEven', 'date', 'deven');
    let t = NaN;
    if (/^\d{8}$/.test(dateRaw)) t = Date.parse(`${dateRaw.slice(0, 4)}-${dateRaw.slice(4, 6)}-${dateRaw.slice(6, 8)}T09:00:00Z`);
    else if (!Number.isNaN(Date.parse(dateRaw))) t = Date.parse(dateRaw);
    const c = numOf(r, 'closingprice', 'pClosing', 'close', 'lastprice') ?? 0;
    const o = numOf(r, 'firstprice', 'priceFirst', 'open') ?? c;
    const h = numOf(r, 'highvalue', 'priceMax', 'high', 'maxValue') ?? Math.max(o, c);
    const l = numOf(r, 'lowvalue', 'priceMin', 'low', 'minValue') ?? Math.min(o, c);
    const v = numOf(r, 'tradevolume', 'qTotTran5J', 'volume') ?? 0;
    if (!Number.isFinite(t) || !(c > 0)) continue;
    bars.push({ t, o, h, l: Math.min(l, h), c, v: Math.max(0, v) });
  }
  return bars.sort((a, b) => a.t - b.t);
}

export async function fetchWebgwHistoryArchive(isin: string, opts: FetchOpts = {}): Promise<Bar[]> {
  const base = (opts.baseUrl ?? TSE_WEBGW_BASE).replace(/\/+$/, '');
  const payload = await fetchJsonUrl(
    `${base}/InstrumentProvider/api/v1/History/Archive/fa?InstrumentId=${encodeURIComponent(isin)}`,
    { ...opts, sourceFa: 'گیت‌وی رسمی بورس تهران' },
  );
  return parseWebgwHistory(payload);
}

export interface ExternalSymbolLink {
  titleFa: string;
  url: string;
  noteFa: string;
}

/**
 * Verified deep links for one symbol on the official/public sites.
 * Only patterns we are sure about are emitted; anything else links the site
 * home/search instead of guessing a URL that may 404.
 */
export function externalSymbolLinks(symbolFa: string, insCode?: string): ExternalSymbolLink[] {
  const links: ExternalSymbolLink[] = [];
  if (/^\d{5,20}$/.test(insCode ?? '')) {
    links.push({
      titleFa: `تابلو و نمودار ${symbolFa} در TSETMC`,
      url: `https://www.tsetmc.com/instInfo/${insCode}`,
      noteFa: 'منبع رسمی تابلو',
    });
  }
  links.push(
    {
      titleFa: `جستجوی «${symbolFa}» در ره‌آورد ۳۶۵`,
      url: 'https://rahavard365.com',
      noteFa: 'نمودار، اندیکاتورها و نقشهٔ بازار',
    },
    {
      titleFa: `اطلاعیه‌های «${symbolFa}» در کدال`,
      url: CODAL_SITE,
      noteFa: 'افشای رسمی ناشران — نماد را جستجو کنید',
    },
    {
      titleFa: 'دیده‌بان اختیار آپشن‌ویو',
      url: 'https://ov.callputoption.ir',
      noteFa: 'زنجیره و استراتژی‌ساز اختیار معاملهٔ ایران',
    },
  );
  return links;
}

/** Probe one source quickly (used by `bot sources`). Never throws. */
export async function probeSource(
  url: string,
  opts: FetchOpts = {},
): Promise<{ ok: boolean; detailFa: string }> {
  try {
    await fetchJsonUrl(url, { ...opts, timeoutMs: opts.timeoutMs ?? 8000, sourceFa: url });
    return { ok: true, detailFa: 'پاسخ JSON دریافت شد.' };
  } catch (err) {
    return { ok: false, detailFa: err instanceof Error ? err.message : 'خطای نامشخص' };
  }
}

