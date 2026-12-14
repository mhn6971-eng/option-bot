import type { AppData, Board, Contract, Position } from './types';
import { cost, fee, fresh, portfolio, quotePosition, round, total } from './calc';

export function entryHalt(data: AppData, board: Board, now: number): string | null {
  if (!fresh(board.at, now)) return 'دادهٔ بازار تازه نیست؛ معامله متوقف است.';
  const p = portfolio(data, board, now);
  if (!p.known) return 'قیمت خروج بعضی از موقعیت‌ها در دسترس نیست.';
  if (p.losses >= data.risk.maxDailyLoss) return 'سقف زیان روزانه پر شده است.';
  if (p.streak >= data.risk.maxStreak) return 'تعداد زیان‌های پیاپی امروز به سقف رسیده است.';
  if (data.positions.length >= data.risk.maxOpen) return 'سقف موقعیت‌های باز پر شده است.';
  if (p.available <= 0) return 'موجودی آزاد کافی نیست.';
  return null;
}
export function entryRisk(
  data: AppData,
  board: Board,
  c: Contract,
  lots: number,
  ask: number,
  bid: number,
  now: number,
): string | null {
  const stop = entryHalt(data, board, now);
  if (stop) return stop;
  if (!Number.isSafeInteger(lots) || lots < 1 || lots > 10000)
    return 'تعداد بسته باید عدد صحیح بین ۱ و ۱۰٬۰۰۰ باشد.';
  if (!fresh(c.at, now) || c.expiry <= now) return 'قرارداد منقضی شده یا قیمت آن قدیمی است.';
  if (!Number.isFinite(ask) || !Number.isFinite(bid) || ask <= 0 || bid <= 0 || bid > ask)
    return 'قیمت خرید و فروش معتبر در دسترس نیست.';
  if (data.positions.some(p => p.symbol === c.symbol)) return 'برای این قرارداد یک موقعیت باز دارید.';
  const quantity = round(c.lot * lots);
  const debit = round(ask * quantity + fee(ask * quantity, data.feePct));
  if (!Number.isFinite(debit) || debit <= 0 || debit > data.risk.maxTrade)
    return 'ارزش سفارش با کارمزد بیشتر از سقف هر معامله است.';
  const p = portfolio(data, board, now);
  if (debit > p.available) return 'موجودی آزاد برای سفارش و کارمزد کافی نیست.';
  const immediateLoss = round(debit - bid * quantity + fee(bid * quantity, data.feePct));
  if (immediateLoss >= (debit * data.risk.stop) / 100)
    return 'فاصلهٔ خرید و فروش با کارمزد از حد ضرر عبور می‌کند.';
  const reserved = total(data.positions, pos =>
    Math.max((cost(pos) * pos.stop) / 100, -(quotePosition(pos, board, data.feePct, now)?.net ?? 0)),
  );
  const openLoss = total(p.marks, m => Math.max(0, -(m?.net ?? 0)));
  if (round(p.losses - openLoss + reserved + (debit * data.risk.stop) / 100) > data.risk.maxDailyLoss)
    return 'ریسک این سفارش و موقعیت‌های باز از سقف زیان روزانه بیشتر می‌شود.';
  return null;
}
export function exitTrigger(pos: Position, data: AppData, board: Board, now: number) {
  const q = quotePosition(pos, board, data.feePct, now);
  if (!q) return null;
  if (q.percent <= -pos.stop) return 'فعال شدن حد ضرر';
  if (q.percent >= pos.take) return 'فعال شدن حد سود';
  if (portfolio(data, board, now).losses >= data.risk.maxDailyLoss) return 'عبور از سقف زیان روزانه';
  return null;
}
