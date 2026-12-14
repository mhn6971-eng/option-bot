import test from 'node:test';
import assert from 'node:assert/strict';
import { expirationPnl, payoffScenarios } from '../src/shared/domain/option-payoff';
import type { PayoffLeg } from '../src/shared/domain/option-payoff';

const longCall: PayoffLeg = {
  instrument: 'call', side: 'long', quantity: 1, strike: 100, entryPrice: 5, multiplier: 1000,
};

test('expiry payoff handles long options, contract size and capped debit risk', () => {
  assert.equal(expirationPnl([longCall], 80), -5000);
  assert.equal(expirationPnl([longCall], 100), -5000);
  assert.equal(expirationPnl([longCall], 120), 15000);
});

test('expiry payoff handles short options, underlying legs and multi-leg spreads', () => {
  const shortPut: PayoffLeg = {
    instrument: 'put', side: 'short', quantity: 2, strike: 100, entryPrice: 8, multiplier: 1000,
  };
  assert.equal(expirationPnl([shortPut], 80), -24000);
  assert.equal(expirationPnl([shortPut], 110), 16000);

  const bullCallSpread: PayoffLeg[] = [
    { instrument: 'call', side: 'long', quantity: 1, strike: 100, entryPrice: 10, multiplier: 1 },
    { instrument: 'call', side: 'short', quantity: 1, strike: 110, entryPrice: 4, multiplier: 1 },
  ];
  assert.equal(expirationPnl(bullCallSpread, 115), 4);
  assert.equal(expirationPnl(bullCallSpread, 100), -6);

  const stock: PayoffLeg = {
    instrument: 'underlying', side: 'long', quantity: 1000, strike: 0, entryPrice: 100, multiplier: 1,
  };
  assert.equal(expirationPnl([stock], 125), 25000);
});

test('scenario grid includes zero and upper bound, and rejects invalid data', () => {
  const grid = payoffScenarios([longCall], 200, 4);
  assert.equal(grid.length, 5);
  assert.deepEqual(grid.map(row => row.underlyingPrice), [0, 50, 100, 150, 200]);
  assert.equal(grid.at(-1)?.grossPnl, 95000);
  assert.throws(() => expirationPnl([longCall], -1), RangeError);
  assert.throws(() => expirationPnl([{ ...longCall, quantity: 0 }], 100), RangeError);
  assert.throws(() => payoffScenarios([longCall], 100, 1), RangeError);
});
