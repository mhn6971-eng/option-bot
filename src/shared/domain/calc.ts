import type { AppData, Board, OptionKind, Position, Trade } from './types';
import { dayKey } from '../utils/format';

export const round = (x: number) => Math.round((x + Number.EPSILON) * 1e8) / 1e8;
export const fee = (amount: number, rate: number) => round((amount * rate) / 100);
export const cost = (p: Position) => round(p.entry * p.quantity + p.entryFee);
export const pnl = (p: Position, exit: number, exitFee: number) =>
  round(exit * p.quantity - exitFee - cost(p));
export const realized = (t: Trade) => pnl(t, t.exit, t.exitFee);
export const intrinsic = (kind: OptionKind, underlying: number, strike: number) =>
  round(Math.max(0, kind === 'call' ? underlying - strike : strike - underlying));
export const total = <T>(items: T[], fn: (v: T) => number) =>
  round(items.reduce((sum, item) => sum + fn(item), 0));
export const totalRealized = (data: AppData) => total(data.trades, realized);
export const cash = (d: AppData) => round(d.capital + totalRealized(d) - total(d.positions, cost));
export const fresh = (timestamp: number, now: number, ttl = 75000) =>
  Number.isFinite(timestamp) && now - timestamp <= ttl && timestamp - now <= 5000;
export const isToday = (timestamp: number, now: number) => dayKey(timestamp) === dayKey(now);

// Long-only positions are valued at the executable bid, never a made-up mid-price.
export function quotePosition(pos: Position, board: Board, feePct: number, now: number) {
  const contract = board.contracts.find(c => c.symbol === pos.symbol);
  if (!contract?.bid || !fresh(contract.at, now) || pos.expiry <= now || !fresh(board.at, now)) return null;
  const bid = contract.bid;
  const exitFee = fee(bid * pos.quantity, feePct);
  const net = pnl(pos, bid, exitFee);
  return { bid, exitFee, net, value: round(bid * pos.quantity - exitFee), percent: (net / cost(pos)) * 100 };
}
export function portfolio(d: AppData, board: Board, now: number) {
  const closed = totalRealized(d);
  const available = cash(d);
  const marks = d.positions.map(p => quotePosition(p, board, d.feePct, now));
  const known = marks.every(m => m !== null);
  const unrealized = known ? total(marks, m => m.net) : null;
  const net = unrealized === null ? null : round(closed + unrealized);
  const equity = net === null ? null : round(d.capital + net);
  const todays = d.trades.filter(t => isToday(t.closedAt, now)).sort((a, b) => b.closedAt - a.closedAt);
  let streak = 0;
  for (const t of todays) {
    if (realized(t) >= 0) break;
    streak++;
  }
  // No netting of daily losses against gains. Include open downside regardless of opening date.
  const losses = round(
    total(todays, t => Math.max(-realized(t), 0)) + total(marks, m => (m ? Math.max(-m.net, 0) : 0)),
  );
  return {
    closed,
    available,
    unrealized,
    net,
    equity,
    streak,
    losses,
    known,
    marks,
    dayProfit: total(todays, realized),
  };
}

const cdf = (x: number) => {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const probability =
    1 -
    (Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI)) *
      t *
      (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? probability : 1 - probability;
};
// European option under Black–Scholes. vega/rho per percentage point; theta per calendar day.
// These theoretical outputs never enter price feeds, signals or fills.
export function blackScholes(
  kind: OptionKind,
  spot: number,
  strike: number,
  years: number,
  vol: number,
  rate: number,
) {
  if (
    ![spot, strike, years, vol, rate].every(Number.isFinite) ||
    spot <= 0 ||
    strike <= 0 ||
    years < 0 ||
    vol < 0
  )
    throw new RangeError('ورودی مدل اختیار معتبر نیست.');
  const sign = kind === 'call' ? 1 : -1,
    discounted = strike * Math.exp(-rate * years);
  if (!vol || !years) {
    const v = sign * (spot - discounted);
    return {
      price: Math.max(0, v),
      delta: v > 0 ? sign : v === 0 ? sign / 2 : 0,
      gamma: 0,
      vega: 0,
      rho: v > 0 ? (sign * discounted * years) / 100 : 0,
      theta: v > 0 && years ? (-sign * rate * discounted) / 365 : 0,
    };
  }
  const sqrt = Math.sqrt(years),
    d1 = (Math.log(spot / strike) + (rate + (vol * vol) / 2) * years) / (vol * sqrt),
    d2 = d1 - vol * sqrt;
  const density = Math.exp((-d1 * d1) / 2) / Math.sqrt(2 * Math.PI);
  return {
    price: Math.max(0, sign * (spot * cdf(sign * d1) - discounted * cdf(sign * d2))),
    delta: sign * cdf(sign * d1),
    gamma: density / (spot * vol * sqrt),
    vega: (spot * density * sqrt) / 100,
    rho: (sign * discounted * years * cdf(sign * d2)) / 100,
    theta: ((-spot * density * vol) / (2 * sqrt) - sign * rate * discounted * cdf(sign * d2)) / 365,
  };
}
