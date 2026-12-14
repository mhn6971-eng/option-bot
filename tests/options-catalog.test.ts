import test from 'node:test';
import assert from 'node:assert/strict';
import {
  optionStrategyCatalog,
  searchOptionStrategies,
  strategyCategoryNames,
} from '../src/shared/domain/option-strategy-catalog';

test('the options strategy library has unique, complete entries across all strategy families', () => {
  assert.ok(optionStrategyCatalog.length >= 35);
  assert.equal(new Set(optionStrategyCatalog.map(item => item.id)).size, optionStrategyCatalog.length);
  assert.deepEqual(
    new Set(optionStrategyCatalog.map(item => item.category)),
    new Set(Object.keys(strategyCategoryNames)),
  );
  for (const item of optionStrategyCatalog) {
    for (const value of [item.name, item.englishName, item.structure, item.outlook, item.maxProfit, item.maxLoss, item.breakeven, item.caution]) {
      assert.ok(value.trim().length > 0, `${item.id} is missing strategy guidance`);
    }
  }
});

test('strategy catalog search finds Persian and English names and filters by category', () => {
  assert.ok(searchOptionStrategies('استرادل').some(item => item.id === 'long-straddle'));
  assert.ok(searchOptionStrategies('Iron Condor').some(item => item.id === 'iron-condor'));
  assert.deepEqual(searchOptionStrategies('xyz-no-match'), []);
  assert.ok(searchOptionStrategies('', 'volatility').every(item => item.category === 'volatility'));
});
