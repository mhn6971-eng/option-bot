import { fresh } from '../calc';
import type { AppData, Bar, Board, Contract, Histories, OptionKind, Signal, StrategyParams } from '../types';
import { cross } from './ma';
import { breakout } from './breakout';
import { volatility } from './iv';

const interval = 300000;
// A candle that was still forming when fetched must not become a close simply by aging in cache.
export function closedBars(rows: Bar[], now: number, asOf = now) {
  const bars = rows.filter(b => b.t + interval <= Math.min(asOf, now));
  if (
    !bars.length ||
    now - bars[bars.length - 1].t >= 2 * interval ||
    bars.some((b, i) => i > 0 && b.t - bars[i - 1].t !== interval)
  )
    return [];
  return bars;
}
export function candidate(
  board: Board,
  rule: StrategyParams,
  kind: OptionKind,
  now: number,
): Contract | undefined {
  const target = board.tickers[rule.asset].price;
  return board.contracts
    .filter(
      c =>
        c.asset === rule.asset &&
        c.kind === kind &&
        fresh(c.at, now) &&
        c.expiry > now &&
        c.expiry >= now + rule.minDays * 86400000 &&
        c.expiry <= now + rule.maxDays * 86400000 &&
        c.bid &&
        c.ask &&
        c.bid <= c.ask,
    )
    .sort(
      (a, b) =>
        Math.abs(a.strike - target) - Math.abs(b.strike - target) ||
        a.expiry - b.expiry ||
        b.volume - a.volume,
    )[0];
}
export function scan(data: AppData, board: Board, histories: Histories, now: number, historyAsOf = now) {
  const signals: Signal[] = [];
  const missing = new Set<string>();
  for (const rule of data.strategies.filter(r => r.enabled)) {
    const { id, asset } = rule;
    const bars = closedBars(histories[asset] ?? [], now, historyAsOf);
    if (
      !fresh(board.at, now) ||
      !fresh(board.tickers[asset].at, now) ||
      bars.length < (id === 'iv' ? 1 : (id === 'ma' ? rule.slow : rule.lookback) + 1)
    ) {
      missing.add(asset);
      continue;
    }
    const candleAt = bars[bars.length - 1].t;
    const open = data.positions.find(p => p.strategy === id && p.asset === asset);
    const existing = open ? board.contracts.find(c => c.symbol === open.symbol) : undefined;
    let action: Signal['action'] | null = null,
      reason = '';
    if (id === 'ma') {
      action = cross(bars, rule.fast, rule.slow);
      reason = `تقاطع ${action === 'call' ? 'صعودی' : 'نزولی'} میانگین‌های ${rule.fast} و ${rule.slow} دوره‌ای`;
    } else if (id === 'breakout') {
      action = breakout(bars, rule.lookback);
      reason = `شکست ${action === 'call' ? 'سقف' : 'کف'} ${rule.lookback} کندل گذشته`;
    } else {
      const ref = existing ?? candidate(board, rule, 'call', now);
      if (!ref || ref.iv === null) {
        missing.add(asset);
        continue;
      }
      action = volatility(ref.iv, rule.minIV, rule.maxIV);
      reason = `نوسان ضمنی ${ref.iv}٪؛ ${action === 'call' ? 'در محدودهٔ ورود' : 'در محدودهٔ خروج'}`;
    }
    if (existing && existing.expiry - now < rule.minDays * 86400000) {
      action = 'exit';
      reason = 'ورود به محدودهٔ سررسید';
    }
    if (!action || (open && open.kind === action) || (!open && action === 'exit')) continue;
    if (open) action = 'exit';
    const c = action === 'exit' ? existing : candidate(board, rule, action, now);
    const price = action === 'exit' ? c?.bid : c?.ask;
    if (!c || !price || !fresh(c.at, now) || c.expiry <= now) {
      missing.add(asset);
      continue;
    }
    const key = `${id}.${asset}.${candleAt}`;
    if (data.signals.some(s => s.id === key)) continue;
    signals.push({
      id: key,
      price,
      at: now,
      candleAt,
      asset,
      symbol: c.symbol,
      strategy: id,
      action,
      reason,
      lots: rule.lots,
    });
  }
  return { signals, missing: [...missing] };
}
