import type { Display, OptionKind } from '../domain/types';

const latin = new Map<string, Intl.NumberFormat>();
export function num(n: number | null | undefined, max = 2, min = 0): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const key = `${max}:${min}`;
  let format = latin.get(key);
  if (!format) {
    format = new Intl.NumberFormat('en-US', { maximumFractionDigits: max, minimumFractionDigits: min });
    latin.set(key, format);
  }
  return format.format(n);
}

// Iran TSE prices are denominated in Rials (IRR). Show clean integer Rials for >= 10, decimals only for small fractions.
export function price(n: number | null | undefined, padded = false) {
  if (n == null || !Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 10 || n === 0) return num(Math.round(n), 0, 0);
  return num(n, 2, padded ? 2 : 0);
}

export const signed = (n: number | null, digits = 0) =>
  n == null ? '—' : `${n > 0 ? '+' : ''}${num(n, digits, digits)}`;
export const tone = (n: number | null) => (!n ? '' : n > 0 ? 'positive' : 'negative');
export const kindLabel = (k: OptionKind) => (k === 'call' ? 'اختیار خرید' : 'اختیار فروش');
export const shortSymbol = (s: string) => s.trim();
export const fa = (s: string | number) => String(s).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
export const normalDigits = (s: string) =>
  s
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[,٬]/g, '')
    .replace(/٫/g, '.')
    .trim();
export const parseNumber = (s: string) => {
  const norm = normalDigits(s);
  return /^(\d+(\.\d*)?|\.\d+)$/.test(norm) ? Number(norm) : NaN;
};
export const unitNames: Record<Display['unit'], string> = { IRR: 'ریال', IRT: 'تومان' };
export const displayNumber = (n: number | null, d: Display, plus = false) => {
  if (n === null) return '—';
  const v = d.unit === 'IRT' ? Math.round(n / 10) : Math.round(n);
  const result = fa(num(v, 0));
  return plus && v > 0 ? '+' + result : result;
};
export const timeZone = 'Asia/Tehran';
const dateFmt = (args: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone, ...args });
const full = dateFmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const day = dateFmt({ day: 'numeric', month: 'long' });
const short = dateFmt({ day: '2-digit', month: '2-digit', year: 'numeric' });
const clock = dateFmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clockSec = dateFmt({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const key = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
export const fullDate = (at: number) => {
  const parts = Object.fromEntries(full.formatToParts(at).map(p => [p.type, p.value]));
  return `${parts.weekday}، ${parts.day} ${parts.month} ${parts.year}`;
};
export const dayName = (at: number) => {
  const parts = Object.fromEntries(day.formatToParts(at).map(p => [p.type, p.value]));
  return `${parts.day} ${parts.month}`;
};
export const jDate = (at: number) => short.format(at);
export const time = (at: number, seconds = false) => (seconds ? clockSec : clock).format(at);
export const dayKey = (at: number) => key.format(at);
export const stamp = (at: number) => `${jDate(at)} • ${time(at, true)}`;
