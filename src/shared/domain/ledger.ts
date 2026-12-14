import type { AppData, LogEvent, Order } from './types';
import { strategyNames } from './types';
import { dayKey, shortSymbol } from '../utils/format';
import { realized, total } from './calc';

export const sideName = { buy: 'خرید', sell: 'فروش', settle: 'تسویه' };
export const eventNames = {
  order: 'سفارش',
  signal: 'سیگنال',
  risk: 'هشدار ریسک',
  config: 'تنظیمات',
  system: 'رویداد',
  error: 'خطا',
};
export const actionNames = { call: 'خرید Call', put: 'خرید Put', exit: 'خروج' };
export interface LedgerLine {
  id: string;
  at: number;
  kind: keyof typeof eventNames;
  title: string;
  reason: string;
  symbol?: string;
  strategy?: Order['strategy'];
  quantity?: number;
  price?: number | null;
  fee?: number;
  pnl?: number;
  positionId?: string;
  signalId?: string;
  status?: Order['status'];
}
export function ledger(data: AppData): LedgerLine[] {
  const exits = new Map(data.trades.map(t => [t.closingOrderId, realized(t)]));
  return [
    ...data.orders.map(
      (o): LedgerLine => ({
        ...o,
        kind: o.status === 'rejected' ? 'risk' : 'order',
        title: o.status === 'rejected' ? `رد سفارش ${sideName[o.side]}` : `${sideName[o.side]} آزمایشی`,
        pnl: exits.get(o.id),
      }),
    ),
    ...data.signals.map((s): LedgerLine => ({ ...s, kind: 'signal', title: actionNames[s.action] })),
    ...data.events.map(
      (e): LedgerLine => ({ id: e.id, at: e.at, kind: e.kind, title: eventNames[e.kind], reason: e.message }),
    ),
  ].sort((a, b) => b.at - a.at);
}
export function addEvent(
  data: AppData,
  kind: LogEvent['kind'],
  message: string,
  at: number,
  id: string,
): AppData {
  return { ...data, events: [{ id, kind, message, at }, ...data.events] };
}
export function describe(l: LedgerLine) {
  return [
    l.title,
    l.symbol ? shortSymbol(l.symbol) : '',
    l.strategy ? strategyNames[l.strategy] : '',
    l.price != null ? `${l.price} ریال` : '',
    l.reason,
  ]
    .filter(Boolean)
    .join(' · ');
}
export function report(data: AppData, now: number, days: 1 | 7) {
  const end = dayKey(now),
    start = dayKey(now - (days - 1) * 86400000);
  const inRange = (at: number) => dayKey(at) >= start && dayKey(at) <= end;
  const trades = data.trades.filter(t => inRange(t.closedAt));
  const orders = data.orders.filter(t => inRange(t.at));
  const filled = orders.filter(o => o.status === 'filled');
  const lines = ledger(data).filter(l => inRange(l.at));
  return {
    days,
    now,
    lines,
    filled: filled.length,
    rejected: orders.length - filled.length,
    signalCount: data.signals.filter(s => inRange(s.at)).length,
    closed: trades.length,
    fees: total(filled, o => o.fee),
    pnl: total(trades, realized),
  };
}
export type Report = ReturnType<typeof report>;
