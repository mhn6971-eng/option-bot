import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blackScholes,
  cash,
  cost,
  fee,
  fresh,
  intrinsic,
  pnl,
  portfolio,
  realized,
  totalRealized,
} from '../src/shared/domain/calc';
import { execute, settle } from '../src/shared/domain/engine';
import { dataSchema } from '../src/shared/domain/types';
import { board, book, buy, contract, initial, now, opened, position, sell, trade } from './fixtures';

test('a new account contains no trades, orders, signals or claimed profit', () => {
  assert.deepEqual(
    [initial.orders.length, initial.signals.length, initial.trades.length, totalRealized(initial)],
    [0, 0, 0, 0],
  );
  assert.equal(cash(initial), initial.capital);
});
test('PnL deducts both Iran TSE fees once; account identities balance', () => {
  // 2 contracts * 1000 shares * 1000 IRR = 2,000,000 IRR + 0.103% fee (2,060 IRR) = 2,002,060
  assert.equal(cost(position), 2_002_060);
  assert.equal(fee(2_200_000, 0.103), 2_266);
  assert.equal(pnl(position, 1100, 2_266), 195_674);
  assert.equal(realized(trade), -403_708);
  const p = portfolio(opened, board, now);
  assert.equal(p.unrealized, -203_914);
  assert.equal(p.equity, 999_796_086);
  assert.equal(p.available, 997_997_940);
  const result = execute(
    opened,
    board,
    sell,
    { ...book, bids: [[1100, 4000]], asks: [[1200, 1000]] },
    now,
    'op2',
  );
  assert.equal(result.order.status, 'filled');
  assert.equal(result.data.positions.length, 0);
  assert.equal(result.data.orders.length, 2);
  assert.equal(result.data.trades[0].closingOrderId, 'op2');
  assert.equal(cash(result.data), 1_000_195_674);
  assert.equal(totalRealized(result.data), 195_674);
  assert.ok(dataSchema.safeParse(result.data).success);
});
test('Black–Scholes call, put, put-call parity and normalized Greeks', () => {
  const c = blackScholes('call', 100, 100, 1, 0.2, 0.05),
    p = blackScholes('put', 100, 100, 1, 0.2, 0.05);
  const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 0.0001, `${x} != ${y}`);
  near(c.price, 10.45058);
  near(p.price, 5.57353);
  near(c.price - p.price, 100 - 100 * Math.exp(-0.05));
  near(c.delta, 0.63683);
  near(p.delta, -0.36317);
  near(c.gamma, 0.018762);
  near(c.gamma, p.gamma);
  near(c.vega, 0.37524);
  near(c.theta, -0.01757);
  near(c.rho, 0.53232);
  near(p.rho, -0.4189);
});
test('zero volatility and expiry are deterministic; invalid math rejected', () => {
  assert.equal(blackScholes('put', 95, 100, 0, 0.2, 0.1).price, 5);
  assert.equal(blackScholes('call', 105, 100, 1, 0, 0).price, 5);
  assert.throws(() => blackScholes('call', -1, 2, 1, 1, 0.1));
  assert.equal(intrinsic('call', 90, 100), 0);
  assert.equal(intrinsic('put', 80, 100), 20);
});
test('no settlement without a valid final index or before expiry', () => {
  assert.equal(settle(opened, position.id, 27000, now, 'x'), null);
  assert.equal(settle(opened, position.id, null, contract.expiry, 'x'), null);
  const result = settle(opened, position.id, 24000, contract.expiry, 'x');
  assert.ok(result);
  assert.equal(result.order.price, 0);
  assert.equal(realized(result.data.trades[0]), -2_002_060);
  assert.equal(settle(result.data, position.id, 28000, contract.expiry, 'y'), null);
});
test('stale or missing bid never becomes a fictitious zero-price mark', () => {
  const account = portfolio(opened, { ...board, contracts: [] }, now);
  assert.equal(account.equity, null);
  assert.equal(account.unrealized, null);
  assert.equal(portfolio(opened, board, now + 76000).net, null);
  assert.equal(fresh(now + 6000, now), false);
});
test('contract size lot and explicit limit settle at confirmed top of book, not mid price', () => {
  const result = execute(initial, board, { ...buy, limit: 1000 }, book, now, 'x');
  assert.equal(result.order.price, 1000);
  assert.equal(result.order.quantity, 2000);
  assert.equal(result.order.fee, 2060);
});
