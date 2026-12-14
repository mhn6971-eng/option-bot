import assert from 'node:assert/strict';
import test from 'node:test';
import { blackScholes } from '../src/shared/domain/calc';
import {
  analyzeTseOption,
  buildOptionChain,
  calculateCoveredCall,
  calculateTseMargin,
  defaultTseFees,
  defaultTsePricing,
  impliedVolatility,
  moneyness,
  optionExerciseFee,
  optionTradeFee,
  parseTseOptionWatch,
  probabilityOfProfit,
  summarizeTseChain,
  tseSessionStatus,
  underlyingTradeFee,
} from '../src/shared/domain/tse';
import {
  buildBoardFromTseContracts,
  fetchTseOptionWatch,
  readBoard,
  readBook,
  validateRelayUrl,
} from '../src/shared/utils/tsetmc';

test('Black-Scholes with Iran 32% risk-free rate satisfies Put-Call Parity and IV round-trip', () => {
  const S = 24500;
  const K = 25000;
  const T = 60 / 365;
  const r = 0.32;
  const sigma = 0.62;

  const call = blackScholes('call', S, K, T, sigma, r);
  const put = blackScholes('put', S, K, T, sigma, r);

  // Put-Call Parity: C - P = S - K * exp(-rT)
  const parityLhs = call.price - put.price;
  const parityRhs = S - K * Math.exp(-r * T);
  assert.ok(Math.abs(parityLhs - parityRhs) < 1e-4);

  // Implied volatility solver round-trip for both call and put
  const ivCall = impliedVolatility('call', S, K, T, r, call.price);
  const ivPut = impliedVolatility('put', S, K, T, r, put.price);
  assert.ok(ivCall !== null && Math.abs(ivCall - sigma) < 1e-4);
  assert.ok(ivPut !== null && Math.abs(ivPut - sigma) < 1e-4);

  // Prices violating no-arbitrage bounds return null (never NaN)
  assert.equal(impliedVolatility('call', S, K, T, r, 1), null);
  assert.equal(impliedVolatility('call', S, K, T, r, S + 100), null);
});

test('SEO 1404 margin formula computes exact branches, OTM deduction, 10k rounding, 70% threshold & Covered Call exemption', () => {
  // Example: Call with S=20,000, K=22,000 (OTM by 2,000), P0=1,500, N=1,000
  // D = (22,000 - 20,000) * 1000 = 2,000,000
  // Branch 1 = 1,500*1000 + 0.20*20,000*1000 - 2,000,000 = 1,500,000 + 4,000,000 - 2,000,000 = 3,500,000
  // Branch 2 = 1,500*1000 + 0.10*22,000*1000 = 1,500,000 + 2,200,000 = 3,700,000 -> Branch 2 wins!
  const otmCall = calculateTseMargin({
    kind: 'call',
    spot: 20000,
    strike: 22000,
    premium: 1500,
    contractSize: 1000,
    contracts: 2,
  });
  assert.equal(otmCall.otmDeduction, 2000000);
  assert.equal(otmCall.branch1, 3500000);
  assert.equal(otmCall.branch2, 3700000);
  assert.equal(otmCall.initialPerContract, 3700000);
  assert.equal(otmCall.totalInitial, 7400000);
  assert.equal(otmCall.minimumPerContract, 2590000); // 70% of 3,700,000
  assert.equal(otmCall.exempt, false);

  // Rounding up to 10,000 IRR step: S=20,123, K=20,000 (ITM call, D=0), P0=2,111 -> B1 = 2,111,000 + 4,024,600 = 6,135,600 -> 6,140,000
  const rounded = calculateTseMargin({
    kind: 'call',
    spot: 20123,
    strike: 20000,
    premium: 2111,
    contractSize: 1000,
  });
  assert.equal(rounded.initialPerContract, 6140000);

  // Covered Call backed by underlying shares is exempt from cash margin
  const covered = calculateTseMargin({
    kind: 'call',
    spot: 20000,
    strike: 22000,
    premium: 1500,
    contractSize: 1000,
    covered: true,
  });
  assert.equal(covered.exempt, true);
  assert.equal(covered.totalInitial, 0);
  assert.equal(covered.totalMinimum, 0);
});

test('Iran TSE option fees, exercise fees and Covered Call net return after all commissions', () => {
  assert.equal(optionTradeFee(1500, 1000, 1, defaultTseFees), 1545); // 0.103%
  assert.equal(optionExerciseFee(20000, 1000, 1, defaultTseFees), 10000); // 0.05%
  assert.ok(underlyingTradeFee(25000, 1000, 'buy', 'etf') < underlyingTradeFee(25000, 1000, 'buy', 'stock'));

  const cc = calculateCoveredCall({
    spot: 24500,
    strike: 26000,
    callPremium: 2600,
    daysToExpiry: 45,
    contractSize: 1000,
    contracts: 1,
    assetType: 'etf',
    riskFreeRate: 0.32,
  });
  assert.equal(cc.cashMarginRequired, 0);
  assert.ok(cc.netCapital < 24500 * 1000); // premium reduces net capital
  assert.ok(cc.downsideProtectionPct > 9 && cc.downsideProtectionPct < 12);
  assert.ok(cc.profitIfExercised > 4000000);
  assert.ok(cc.annualizedReturnPct > 100);
  assert.ok(cc.vsRiskFreeSpreadPct > 60);
});

test('TSETMC parser, Option Chain pairing, PCR, Max Pain & option analytics work on authentic TSETMC shape', async () => {
  const payload = {
    instrumentOptMarketWatch: [
      {
        insCode_C: '1001',
        lVal18AFC_C: 'ضهرم1218',
        lVal30_C: 'اختیارخ اهرم-24000-1405/12/26',
        pMeDem_C: 3500,
        qTitMeDem_C: 50,
        pMeOf_C: 3650,
        qTitMeOf_C: 40,
        pDrCotVal_C: 3600,
        pClosing_C: 3550,
        qTotTran5J_C: 120,
        qTotCap_C: 432000000,
        zTotTran_C: 18,
        oP_C: 800,
        insCode_P: '2001',
        lVal18AFC_P: 'طهرم1218',
        lVal30_P: 'اختیارف اهرم-24000-1405/12/26',
        pMeDem_P: 1100,
        qTitMeDem_P: 30,
        pMeOf_P: 1200,
        qTitMeOf_P: 25,
        pDrCotVal_P: 1150,
        pClosing_P: 1140,
        qTotTran5J_P: 60,
        qTotCap_P: 69000000,
        zTotTran_P: 10,
        oP_P: 400,
        uaInsCode: '999',
        lVal18AFC_UA: 'اهرم',
        pDrCotVal_UA: 25000,
        pClosing_UA: 24900,
        strikePrice: 24000,
        contractSize: 1000,
        remainedDay: 45,
        endDate: '20270317',
      },
      {
        insCode_C: '1002',
        lVal18AFC_C: 'ضهرم1219',
        pMeDem_C: 2100,
        pMeOf_C: 2250,
        pDrCotVal_C: 2200,
        pClosing_C: 2180,
        qTotCap_C: 200000000,
        oP_C: 1200,
        insCode_P: '2002',
        lVal18AFC_P: 'طهرم1219',
        pMeDem_P: 2400,
        pMeOf_P: 2550,
        pDrCotVal_P: 2500,
        pClosing_P: 2480,
        qTotCap_P: 150000000,
        oP_P: 900,
        uaInsCode: '999',
        lVal18AFC_UA: 'اهرم',
        pDrCotVal_UA: 25000,
        pClosing_UA: 24900,
        strikePrice: 26000,
        contractSize: 1000,
        remainedDay: 45,
        endDate: '20270317',
      },
      // Malformed row with zero strike must be ignored safely
      { insCode_C: 'bad', lVal18AFC_C: 'ضبد', lVal18AFC_UA: 'اهرم', strikePrice: 0, pDrCotVal_UA: 25000 },
    ],
  };

  const contracts = parseTseOptionWatch(payload, 1797070000000, 1);
  assert.equal(contracts.length, 4);
  assert.equal(contracts[0].contractSizeVerified, true);
  assert.equal(contracts[0].bidQty, 50);
  assert.equal(contracts[0].askQty, 40);
  const board = buildBoardFromTseContracts(contracts, 1797070000000);
  const liveContract = board.contracts.find(c => c.symbol === 'ضهرم1218')!;
  assert.equal(liveContract.lotVerified, true);
  assert.equal(liveContract.bidQty, 50);
  assert.equal(liveContract.askQty, 40);
  const book = await readBook(liveContract.symbol, board);
  assert.equal(book.bids[0][1], 50_000);
  assert.equal(book.asks[0][1], 40_000);
  const fallbackOnly = parseTseOptionWatch(
    { data: [{ ...payload.instrumentOptMarketWatch[0], contractSize: 0 }] },
    1797070000000,
  );
  assert.equal(fallbackOnly[0].contractSize, 1000);
  assert.equal(fallbackOnly[0].contractSizeVerified, false);

  const chain = buildOptionChain(contracts, 'اهرم', '2027-03-17');
  assert.equal(chain.length, 2);
  assert.equal(chain[0].strike, 24000);
  assert.equal(chain[0].call?.symbol, 'ضهرم1218');
  assert.equal(chain[0].put?.symbol, 'طهرم1218');

  const summary = summarizeTseChain(contracts);
  assert.equal(summary.totalContracts, 4);
  assert.ok(summary.pcrValue !== null && summary.pcrValue > 0.3 && summary.pcrValue < 0.4);
  assert.ok(summary.pcrOi !== null && summary.pcrOi > 0.6 && summary.pcrOi < 0.7);
  assert.equal(summary.maxPainStrike, 26000);

  const callAnalytics = analyzeTseOption(chain[0].call!, defaultTsePricing);
  assert.equal(moneyness('call', 25000, 24000), 'ITM');
  assert.equal(callAnalytics.intrinsic, 1000);
  assert.ok(callAnalytics.delta > 0.5 && callAnalytics.delta < 1);
  assert.ok(callAnalytics.deltaEquivalentOi > 400 && callAnalytics.deltaEquivalentOi <= 800);
  assert.ok(callAnalytics.effectiveLeverage !== null && callAnalytics.effectiveLeverage > 2);
  assert.ok(probabilityOfProfit('call', 25000, 27650, 45 / 365, 0.55, 0.32)! > 20);
});

test('TSETMC feed probe validates real contract rows, reports partial endpoint failures and stamps receipt time', async () => {
  const originalFetch = globalThis.fetch;
  const payload = {
    instrumentOptMarketWatch: [
      {
        insCode_C: 'contract-1',
        lVal18AFC_C: 'ضهرم1001',
        uaInsCode: '17914401175772326',
        lVal18AFC_UA: 'اهرم',
        pDrCotVal_UA: 21000,
        pClosing_UA: 20800,
        strikePrice: 20000,
        contractSize: 1000,
        remainedDay: 20,
        endDate: '20270101',
        pMeDem_C: 350,
        pMeOf_C: 370,
      },
    ],
  };
  globalThis.fetch = async input => {
    const url = String(input);
    if (url.endsWith('/1')) return new Response(JSON.stringify(payload), { status: 200 });
    return new Response('upstream unavailable', { status: 503 });
  };
  try {
    const before = Date.now();
    const snapshot = await fetchTseOptionWatch(
      { mode: 'relay', relayUrl: 'http://localhost:8787' },
      [1, 2],
    );
    assert.equal(snapshot.contracts.length, 1);
    assert.equal(snapshot.flows[0]?.count, 1);
    assert.ok(snapshot.flows[1]?.error);
    assert.ok(snapshot.at >= before);
    assert.equal(snapshot.contracts[0]?.at, snapshot.at);
    await assert.rejects(
      readBoard({ mode: 'relay', relayUrl: 'http://localhost:8787' }),
      /تابلوی کامل بورس ناموفق بود/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Tehran trading hours and relay URL validator enforce exact rules', () => {
  // Saturday 10:30 Tehran (+03:30) = 07:00 UTC on 2026-12-12 (Saturday)
  assert.equal(tseSessionStatus(Date.parse('2026-12-12T07:00:00Z')).open, true);
  // Saturday 08:50 Tehran (+03:30) = 05:20 UTC -> preopen
  assert.equal(tseSessionStatus(Date.parse('2026-12-12T05:20:00Z')).phase, 'preopen');
  // Friday 10:30 Tehran -> closed
  assert.equal(tseSessionStatus(Date.parse('2026-12-11T07:00:00Z')).open, false);

  assert.equal(validateRelayUrl('http://localhost:8787'), null);
  assert.equal(validateRelayUrl('https://relay.example.ir'), null);
  assert.notEqual(validateRelayUrl('http://relay.example.ir'), null);
  assert.notEqual(validateRelayUrl('not-a-url'), null);
});
