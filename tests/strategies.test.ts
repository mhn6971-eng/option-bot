import test from 'node:test';
import assert from 'node:assert/strict';
import { cross } from '../src/shared/domain/strategies/ma';
import { breakout } from '../src/shared/domain/strategies/breakout';
import { volatility } from '../src/shared/domain/strategies/iv';
import { candidate, closedBars, scan } from '../src/shared/domain/strategies';
import { parseHistory } from '../src/shared/utils/tsetmc';
import { board, contract, initial, now, series } from './fixtures';

const params = { ...initial.strategies[0], fast: 2, slow: 3 };
const data = { ...initial, strategies: [params] };
const bars = series([30000, 20000, 10000, 60000]);

test('only an actual moving-average cross triggers a direction', () => {
  assert.equal(cross(bars, 2, 3), 'call');
  assert.equal(cross(series([1, 2, 3, 0.5]), 2, 3), 'put');
  assert.equal(cross(series([1, 2, 3, 1]), 2, 3), null);
  assert.equal(cross(series([2, 3, 4, 5]), 2, 3), null);
  assert.equal(cross([], 2, 3), null);
});
test('breakouts use completed prior highs and lows, not equality', () => {
  assert.equal(breakout(series([3, 4, 2, 6]), 3), 'call');
  assert.equal(breakout(series([3, 4, 2, 1]), 3), 'put');
  assert.equal(breakout(series([3, 4, 2, 4]), 3), null);
  assert.equal(breakout(series([3]), 3), null);
});
test('volatility thresholds never manufacture values from a null IV', () => {
  assert.equal(volatility(null, 25, 60), null);
  assert.equal(volatility(24, 25, 60), 'call');
  assert.equal(volatility(63, 25, 60), 'exit');
  assert.equal(volatility(43, 25, 60), null);
});
test('fresh closed bars plus quoted eligible options only, one signal per rule and candle', () => {
  const result = scan(data, board, { AHROM: bars }, now);
  assert.equal(result.signals.length, 1);
  const [s] = result.signals;
  assert.equal(s.symbol, contract.symbol);
  assert.equal(s.price, contract.ask);
  assert.equal(scan({ ...data, signals: [s] }, board, { AHROM: bars }, now + 1000).signals.length, 0);
  assert.equal(scan(data, board, {}, now).signals.length, 0);
  assert.equal(scan(data, { ...board, at: now - 100000 }, { AHROM: bars }, now).signals.length, 0);
  assert.equal(scan(data, { ...board, contracts: [] }, { AHROM: bars }, now).signals.length, 0);
  assert.equal(candidate(board, { ...params, minDays: 9 }, 'call', now), undefined);
  assert.equal(candidate(board, params, 'put', now), undefined);
});
test('forming candle, gaps and stale histories are ignored', () => {
  assert.equal(closedBars([...bars, { ...bars[3], t: now }], now).length, 4);
  assert.deepEqual(closedBars([bars[0], bars[3]], now), []);
  assert.deepEqual(closedBars(bars, now + 300000), []);
  assert.deepEqual(closedBars(bars, now, now - 500), []);
});
test('malformed TSETMC history, negative volumes and impossible candles fail', () => {
  const valid = {
    closingPriceDaily: [
      {
        dEven: 20261212,
        priceFirst: 24000,
        priceMax: 25500,
        priceMin: 23800,
        pDrCotVal: 25000,
        qTotTran5J: 1000,
      },
    ],
  };
  assert.equal(parseHistory(valid)[0].c, 25000);
  for (const invalid of [
    null,
    {
      closingPriceDaily: [
        { dEven: 'bad', priceFirst: 10, priceMax: 12, priceMin: 9, pDrCotVal: 11, qTotTran5J: 1 },
      ],
    },
    {
      closingPriceDaily: [
        { dEven: 20261212, priceFirst: 10, priceMax: 9, priceMin: 8, pDrCotVal: 10, qTotTran5J: 1 },
      ],
    },
    {
      closingPriceDaily: [
        { dEven: 20261212, priceFirst: 10, priceMax: 12, priceMin: 9, pDrCotVal: 11, qTotTran5J: -5 },
      ],
    },
  ])
    assert.throws(() => parseHistory(invalid));
});
