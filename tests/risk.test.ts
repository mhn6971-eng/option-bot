import test from 'node:test';
import assert from 'node:assert/strict';
import { execute } from '../src/shared/domain/engine';
import { entryEstimate, entryHalt, entryRisk, exitTrigger } from '../src/shared/domain/risk';
import { portfolio } from '../src/shared/domain/calc';
import { riskSchema } from '../src/shared/domain/types';
import type { RiskLimits } from '../src/shared/domain/types';
import { board, book, buy, contract, initial, now, opened, position, sell, trade } from './fixtures';

const risk = (p: Partial<RiskLimits>) => ({ ...initial, risk: { ...initial.risk, ...p } });

test('missing data, wrong symbol, stale depth, no liquidity, invalid quantity and price changes fail closed', () => {
  const failures = [
    execute(initial, board, buy, null, now, 'o'),
    execute(initial, board, buy, { ...book, at: now - 15001 }, now, 'o'),
    execute(initial, board, buy, { ...book, symbol: 'other' }, now, 'o'),
    execute(initial, board, buy, { ...book, asks: [] }, now, 'o'),
    execute(initial, board, buy, { ...book, asks: [[1000, 1000]] }, now, 'o'),
    execute(initial, board, buy, { ...book, bids: [] }, now, 'o'),
    execute(initial, board, buy, { ...book, bids: [[1100, 1000]] }, now, 'o'),
    execute(initial, board, buy, { ...book, bids: [[800, 100000]], asks: [[700, 100000]] }, now, 'o'),
    execute(initial, board, buy, { ...book, bids: [[900, 100000.5]] }, now, 'o'),
    execute(initial, board, buy, { ...book, bids: [] }, now, 'o'),
    execute(initial, board, buy, { ...book, bids: [[900, 1000]] }, now, 'o'),
    execute(initial, board, { ...buy, limit: 999 }, book, now, 'o'),
    execute(initial, board, { ...buy, lots: 1.5 }, book, now, 'o'),
    execute(initial, { ...board, at: now - 76000 }, buy, book, now, 'o'),
    execute(initial, { ...board, contracts: [{ ...contract, expiry: now }] }, buy, book, now, 'o'),
  ];
  for (const r of failures) {
    assert.equal(r.order.status, 'rejected');
    assert.ok(r.order.reason);
    assert.equal(r.order.fee, 0);
    assert.equal(r.data.positions.length, 0);
    assert.equal(r.data.orders.length, 1);
  }
});
test('trade cap includes fee, open count, duplicate exposure and reserved daily risk', () => {
  assert.ok(entryRisk(risk({ maxTrade: 2_000_000 }), board, contract, 2, 1000, 900, now));
  assert.ok(entryRisk(risk({ maxDailyLoss: 500_000 }), board, contract, 2, 1000, 900, now));
  assert.ok(entryRisk(opened, board, contract, 2, 1000, 900, now));
  assert.ok(entryHalt({ ...opened, risk: risk({ maxOpen: 1 }).risk }, board, now));
  assert.equal(entryRisk(initial, board, contract, 2, 1000, 900, now), null);
  assert.ok(entryRisk(initial, board, contract, 2, 1000, 700, now));
});
test('entry requires verified contract size, fresh underlying, valid quote data and shows bounded loss estimates', () => {
  assert.match(entryRisk(initial, board, { ...contract, lotVerified: false }, 1, 1000, 900, now)!, /اندازهٔ قرارداد/);
  assert.match(
    entryRisk(initial, { ...board, tickers: { ...board.tickers, AHROM: { ...board.tickers.AHROM, at: now - 76000 } } }, contract, 1, 1000, 900, now)!,
    /دارایی پایه/,
  );
  assert.ok(entryRisk(initial, board, { ...contract, lot: 1000.5 }, 1, 1000, 900, now));
  assert.ok(entryRisk(initial, board, contract, 1, 1000, 1100, now));
  const estimate = entryEstimate(initial, contract, 2, 1000)!;
  assert.equal(estimate.quantity, 2000);
  assert.ok(estimate.debit > estimate.premium);
  assert.equal(estimate.maxLoss, estimate.debit);
  assert.ok(estimate.plannedLoss <= estimate.maxLoss);
  assert.ok(estimate.breakEven !== null && estimate.breakEven > contract.strike);
  assert.equal(entryEstimate(initial, { ...contract, lotVerified: false }, 2, 1000), null);
});
test('gross losses and streak use today in Tehran, not all-time or offsetting profit', () => {
  const yesterday = { ...trade, closedAt: now - 86400000 };
  const d = {
    ...risk({ maxDailyLoss: 800_000 }),
    trades: [trade, { ...trade, exit: 5000 }, trade, yesterday],
  };
  const p = portfolio(d, board, now);
  assert.equal(p.losses, 807_416);
  assert.equal(p.streak, 1);
  assert.ok(entryHalt(d, board, now));
  assert.ok(entryHalt({ ...initial, trades: [trade, trade, trade] }, board, now));
  assert.equal(entryHalt({ ...initial, trades: [yesterday, yesterday, yesterday] }, board, now), null);
});
test('protective exits remain possible while new risk is blocked, naked selling impossible', () => {
  assert.equal(execute(initial, board, sell, book, now, 'z').order.status, 'rejected');
  const blocked = { ...opened, risk: risk({ maxDailyLoss: 100_000 }).risk };
  assert.ok(entryHalt(blocked, board, now));
  assert.equal(execute(blocked, board, sell, book, now, 'z').order.status, 'filled');
  assert.equal(execute(opened, board, { ...sell, limit: 1000 }, book, now, 'z').order.status, 'rejected');
});
test('stop, take and missing prices; no duplicate signal execution', () => {
  const mark = (bid: number | null) =>
    exitTrigger(position, opened, { ...board, contracts: [{ ...contract, bid }] }, now);
  assert.match(mark(700)!, /ضرر/);
  assert.match(mark(1600)!, /سود/);
  assert.equal(mark(null), null);
  assert.equal(mark(900), null);
  const signal = {
    id: 'one',
    at: now,
    price: 1000,
    action: 'call',
    strategy: 'ma',
    symbol: buy.symbol,
    asset: 'AHROM',
    reason: 'تست',
    lots: 2,
    candleAt: now - 300000,
  } as const;
  const intent = { ...buy, signalId: signal.id, strategy: 'ma' } as const;
  const a = execute({ ...initial, signals: [signal] }, board, intent, book, now, 'op1');
  assert.equal(a.order.status, 'filled');
  assert.equal(
    execute({ ...initial, signals: [{ ...signal, candleAt: now - 600000 }] }, board, intent, book, now, 'old')
      .order.status,
    'rejected',
  );
  const b = execute(a.data, board, sell, book, now, 'op2');
  assert.equal(execute(b.data, board, intent, book, now, 'op3').order.status, 'rejected');
});
test('limit settings are bounded', () => {
  for (const x of [
    { maxOpen: 0 },
    { maxStreak: 0 },
    { maxDailyLoss: NaN },
    { stop: 100 },
    { take: -1 },
    { maxTrade: Infinity },
  ])
    assert.ok(!riskSchema.safeParse({ ...initial.risk, ...x }).success);
});
