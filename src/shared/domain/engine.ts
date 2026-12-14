import { fee, fresh, intrinsic, pnl, round } from './calc';
import { entryRisk } from './risk';
import type { AppData, Board, Book, Order, Position, Trade } from './types';

type OrderBase = { symbol: string; reason: string; limit?: number; signalId?: string };
export type Intent = OrderBase &
  ({ side: 'buy'; lots: number; strategy: Order['strategy'] } | { side: 'sell'; positionId: string });
export interface Execution {
  data: AppData;
  order: Order;
}
function validBook(book: Book): boolean {
  const validSide = (levels: Book['bids'], descending: boolean) =>
    levels.every((level, i) => {
      if (
        !Array.isArray(level) ||
        level.length !== 2 ||
        !Number.isFinite(level[0]) ||
        level[0] <= 0 ||
        !Number.isSafeInteger(level[1]) ||
        level[1] <= 0
      )
        return false;
      return i === 0 || (descending ? levels[i - 1][0] >= level[0] : levels[i - 1][0] <= level[0]);
    });
  if (!Array.isArray(book.bids) || !Array.isArray(book.asks)) return false;
  if (!Number.isFinite(book.underlying) || book.underlying <= 0) return false;
  if (!validSide(book.bids, true) || !validSide(book.asks, false)) return false;
  const bid = book.bids[0]?.[0];
  const ask = book.asks[0]?.[0];
  return !(bid !== undefined && ask !== undefined && bid > ask);
}

function close(data: AppData, pos: Position, order: Order): Execution {
  if (order.price == null) throw new Error('قیمت خروج موجود نیست.');
  const trade: Trade = {
    ...pos,
    closedAt: order.at,
    exit: order.price,
    exitFee: order.fee,
    reason: order.reason,
    closingOrderId: order.id,
  };
  return {
    data: {
      ...data,
      orders: [order, ...data.orders],
      positions: data.positions.filter(p => p.id !== pos.id),
      trades: [trade, ...data.trades],
    },
    order,
  };
}
// Every request, including a denied or offline attempt, returns an auditable order.
// This is a paper engine: there is deliberately no routing path to an exchange account.
export function execute(
  data: AppData,
  board: Board,
  intent: Intent,
  book: Book | null,
  now: number,
  id: string,
): Execution {
  const c = board.contracts.find(x => x.symbol === intent.symbol);
  const pos =
    intent.side === 'sell'
      ? data.positions.find(p => p.id === intent.positionId && p.symbol === intent.symbol)
      : undefined;
  const amount = intent.side === 'buy' ? round((c?.lot ?? 0) * intent.lots) : (pos?.quantity ?? 0);
  const quantity = Number.isFinite(amount) && amount >= 0 && amount <= 1e12 ? amount : 0;
  const order: Order = {
    id,
    at: now,
    symbol: intent.symbol,
    side: intent.side,
    strategy: intent.side === 'buy' ? intent.strategy : (pos?.strategy ?? 'manual'),
    price: null,
    quantity,
    status: 'rejected',
    fee: 0,
    reason: intent.reason,
    signalId: intent.signalId,
    positionId: pos?.id,
  };
  const reject = (reason: string): Execution => {
    const blocked: Order = { ...order, reason };
    return { data: { ...data, orders: [blocked, ...data.orders] }, order: blocked };
  };
  if (!c || !fresh(board.at, now) || !fresh(c.at, now)) return reject('قیمت تازهٔ قرارداد در دسترس نیست.');
  if (c.expiry <= now) return reject('قرارداد منقضی شده؛ فقط تسویه با قیمت رسمی مجاز است.');
  if (!book || book.symbol !== intent.symbol || !fresh(book.at, now, 15000) || !validBook(book))
    return reject('عمق بازار تازه، مرتب و قابل تأیید نیست.');
  const level = intent.side === 'buy' ? book.asks[0] : book.bids[0];
  if (!level || !Number.isFinite(level[0]) || level[0] <= 0)
    return reject('قیمت اجرایی در دفتر سفارش‌ها وجود ندارد.');
  const [price, depth] = level;
  order.price = price;
  if (!quantity || !Number.isFinite(depth) || depth < quantity)
    return reject('حجم ردیف اول بازار برای کل سفارش کافی نیست.');
  if (intent.side === 'buy' && (!book.bids[0] || book.bids[0][1] < quantity))
    return reject('عمق خرید ردیف اول برای برآورد خروج کل حجم کافی نیست.');
  if (
    intent.limit !== undefined &&
    (!Number.isFinite(intent.limit) ||
      intent.limit <= 0 ||
      (intent.side === 'buy' ? price > intent.limit : price < intent.limit))
  )
    return reject('قیمت به ضرر شما تغییر کرد؛ قیمت جدید را بررسی کنید.');
  if (intent.signalId) {
    const signal = data.signals.find(s => s.id === intent.signalId);
    if (
      !signal ||
      signal.symbol !== intent.symbol ||
      signal.strategy !== order.strategy ||
      signal.action !== (intent.side === 'buy' ? c.kind : 'exit') ||
      now - signal.candleAt < 300000 ||
      now - signal.candleAt >= 600000 ||
      signal.at > now
    )
      return reject('سیگنال نامعتبر یا منقضی است.');
    if (data.orders.some(o => o.signalId === intent.signalId && o.status === 'filled'))
      return reject('این سیگنال قبلاً اجرا شده است.');
  }
  if (intent.side === 'buy') {
    const denied = entryRisk(data, board, c, intent.lots, price, book.bids[0]?.[0] ?? 0, now);
    if (denied) return reject(denied);
    const filled: Order = {
      ...order,
      status: 'filled',
      positionId: id,
      fee: fee(price * quantity, data.feePct),
    };
    const position: Position = {
      id,
      symbol: intent.symbol,
      asset: c.asset,
      kind: c.kind,
      strike: c.strike,
      expiry: c.expiry,
      quantity,
      openedAt: now,
      entry: price,
      entryFee: filled.fee,
      strategy: intent.strategy,
      signalId: intent.signalId,
      stop: data.risk.stop,
      take: data.risk.take,
    };
    return {
      data: { ...data, positions: [position, ...data.positions], orders: [filled, ...data.orders] },
      order: filled,
    };
  }
  // A stop on new exposure must not prevent selling an existing long position.
  if (!pos || now < pos.openedAt || quantity !== pos.quantity)
    return reject('فقط بستن کامل موقعیت باز مجاز است.');
  if (book.asks[0] && book.asks[0][0] < price) return reject('دفتر سفارش متقاطع و نامعتبر است.');
  const exitFee = fee(price * quantity, data.feePct);
  if (!Number.isFinite(pnl(pos, price, exitFee))) return reject('مبلغ خروج نامعتبر است.');
  return close(data, pos, { ...order, fee: exitFee, status: 'filled' });
}
export function settle(
  data: AppData,
  positionId: string,
  deliveryPrice: number | null,
  now: number,
  id: string,
): Execution | null {
  const pos = data.positions.find(p => p.id === positionId);
  if (!pos || pos.expiry > now || !deliveryPrice || deliveryPrice < 0 || !Number.isFinite(deliveryPrice))
    return null;
  const order: Order = {
    id,
    at: now,
    positionId,
    symbol: pos.symbol,
    side: 'settle',
    strategy: pos.strategy,
    status: 'filled',
    price: intrinsic(pos.kind, deliveryPrice, pos.strike),
    quantity: pos.quantity,
    fee: 0,
    reason: `تسویهٔ آزمایشی با شاخص رسمی ${deliveryPrice} در سررسید`,
  };
  return close(data, pos, order);
}
