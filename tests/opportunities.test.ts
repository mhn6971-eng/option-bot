import test from 'node:test';
import assert from 'node:assert/strict';
import { optionExpiryPnl, rankOptionOpportunities } from '../src/shared/domain/opportunities';
import type { TseOptionContract } from '../src/shared/domain/tse';

const now = Date.UTC(2026, 11, 14, 10);
const sample = (patch: Partial<TseOptionContract> = {}): TseOptionContract => ({
  insCode: '1001',
  symbol: 'ضهرم1218',
  name: 'اختیار خرید اهرم',
  kind: 'call',
  underlyingInsCode: '17914401175772326',
  underlyingSymbol: 'اهرم',
  underlyingPrice: 25000,
  underlyingClose: 24900,
  strike: 25000,
  contractSize: 1000,
  contractSizeVerified: true,
  expiryDate: '2027-03-17',
  daysToExpiry: 45,
  bid: 1000,
  bidQty: 80,
  ask: 1050,
  askQty: 70,
  last: 1020,
  close: 1010,
  volume: 250,
  value: 30000000,
  trades: 13,
  openInterest: 1500,
  flow: 1,
  at: now,
  ...patch,
});

test('opportunity ranking prioritizes fresh, verified, tight and liquid quotes, not predicted returns', () => {
  const best = sample();
  const wide = sample({ symbol: 'ضهرم1220', bid: 700, ask: 1200, bidQty: 10, askQty: 10, volume: 0, openInterest: 0 });
  const stale = sample({ symbol: 'ضهرم1221', at: now - 90_000 });
  const unverified = sample({ symbol: 'ضهرم1222', contractSizeVerified: false });
  const noAskSize = sample({ symbol: 'ضهرم1223', askQty: 0 });
  const rows = rankOptionOpportunities([wide, stale, unverified, noAskSize, best], 'all', now, 0.1, 2_000_000);
  assert.deepEqual(rows.map(row => row.contract.symbol), [best.symbol, wide.symbol]);
  assert.ok(rows[0].qualityScore > rows[1].qualityScore);
  assert.ok(rows[0].spreadPercent < rows[1].spreadPercent);
  assert.ok(rows[0].oneLotMaxLoss > rows[0].contract.ask! * rows[0].contract.contractSize);
  assert.equal(rankOptionOpportunities([best], 'put', now, 0.1).length, 0);
  assert.equal(rankOptionOpportunities([best], 'all', now, 0.1, 100).length, 0);
});

test('expiry payoff for long calls and puts includes entry and exit fees and caps loss at paid premium', () => {
  const call = sample();
  const callAtZero = optionExpiryPnl(call, call.ask, 1, 0.1, 0);
  const callBreakEven = rankOptionOpportunities([call], 'all', now, 0.1)[0].breakEven!;
  assert.ok(callAtZero < 0);
  assert.ok(Math.abs(optionExpiryPnl(call, call.ask, 1, 0.1, callBreakEven)) < 1);
  assert.equal(optionExpiryPnl(call, call.ask, 1, 0.1, call.strike), callAtZero);

  const put = sample({ kind: 'put', strike: 25000, bid: 900, ask: 1000 });
  const putBreakEven = rankOptionOpportunities([put], 'all', now, 0.1)[0].breakEven!;
  assert.ok(Math.abs(optionExpiryPnl(put, put.ask, 1, 0.1, putBreakEven)) < 1);
  assert.ok(optionExpiryPnl(put, put.ask, 1, 0.1, 0) > 0);
});
