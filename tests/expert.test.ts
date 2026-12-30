import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Bar } from '../src/shared/domain/types';
import type { TseOptionContract } from '../src/shared/domain/tse';
import { computeTechnicals, historicalVolatilityPct, rsi, sma } from '../src/shared/domain/technical';
import { analyzeSymbol } from '../src/shared/domain/symbol-analysis';
import { analyzeUnderlyingForExpert, rankExpertRecommendations } from '../src/shared/domain/options-expert';
import {
  STRATEGY_BUILDER_TEMPLATES,
  buildBuilderStrategy,
  expiryBuckets,
  templateMiniPayoff,
  templateById,
} from '../src/shared/domain/strategy-builder';
import {
  externalSymbolLinks,
  parseCodalSearch,
  parseClientType,
  parseInstrumentSearch,
} from '../src/shared/utils/iran-sources';

const DAY = 86400000;
const t0 = Date.UTC(2026, 0, 5, 9);

function trendBars(days: number, start: number, driftPct: number, volPct = 0.4, seed = 3): Bar[] {
  let s = seed;
  const rand = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const out: Bar[] = [];
  let p = start;
  for (let i = 0; i < days; i++) {
    const o = p;
    p = Math.max(10, p * (1 + (driftPct + (rand() - 0.5) * 2 * volPct) / 100));
    out.push({ t: t0 + i * DAY, o: Math.round(o), h: Math.round(Math.max(o, p) * 1.005), l: Math.round(Math.min(o, p) * 0.995), c: Math.round(p), v: 1000000 });
  }
  return out;
}

test('technicals: SMA/RSI/HV on known series', () => {
  assert.equal(sma([1, 2, 3, 4], 2), 3.5);
  assert.equal(sma([1, 2], 5), null);
  const up = Array.from({ length: 40 }, (_, i) => 100 + i);
  assert.equal(rsi(up), 100);
  const bars = trendBars(120, 1000, 0.3, 0.2);
  const tech = computeTechnicals(bars);
  assert.ok(tech);
  assert.ok((tech.sma50 ?? 0) > 0);
  assert.ok(tech.lastClose > (tech.sma200 ?? Infinity) || tech.sma200 === null);
  const hv = historicalVolatilityPct(bars, 60);
  assert.ok(hv !== null && hv > 0 && hv < 200);
  assert.equal(computeTechnicals([]), null);
});

test('analyzeSymbol: uptrend scores buy zone, downtrend avoids, thin history is insufficient', () => {
  const now = t0 + 300 * DAY;
  const up = analyzeSymbol({
    symbolFa: 'فولاد',
    bars: trendBars(300, 1000, 0.35, 0.5),
    now,
    hasOptions: true,
    disclosures: [
      { title: 'انعقاد قرارداد فروش و رشد فروش ماهانه', publishedAt: now - 5 * DAY },
      { title: 'تقسیم سود نقدی پس از مجمع', publishedAt: now - 30 * DAY },
    ],
    clientFlow: { retailNetPct: 22, days: 6 },
  });
  assert.ok(up.score !== null && up.score >= 58, `up score=${up.score}`);
  assert.equal(up.verdict, 'خرید');
  assert.equal(up.trendFa, 'صعودی');
  assert.equal(up.factors.reduce((a, f) => a + f.maxPoints, 0), 100);

  const down = analyzeSymbol({ symbolFa: 'خودرو', bars: trendBars(300, 10000, -0.35, 0.5, 9), now });
  assert.ok(down.score !== null && down.score < 58, `down score=${down.score}`);
  assert.equal(down.trendFa, 'نزولی');

  const thin = analyzeSymbol({ symbolFa: 'X', bars: trendBars(30, 1000, 0.2), now });
  assert.equal(thin.score, null);
  assert.equal(thin.verdict, 'داده ناکافی');
});

function fixtureContracts(symbolFa: string, spot: number, at: number, expiryDays = 30): TseOptionContract[] {
  const expiryDate = new Date(at + expiryDays * DAY).toISOString().slice(0, 10);
  const out: TseOptionContract[] = [];
  for (const kind of ['call', 'put'] as const) {
    for (const m of [0.9, 0.95, 1, 1.05, 1.1]) {
      const strike = Math.round((spot * m) / 10) * 10;
      const intrinsic = kind === 'call' ? Math.max(0, spot - strike) : Math.max(0, strike - spot);
      const premium = Math.max(10, Math.round(intrinsic + spot * 0.055 * Math.exp(-Math.abs(m - 1) * 14)));
      out.push({
        insCode: `${symbolFa}-${kind}-${strike}`,
        symbol: `${symbolFa}${kind === 'call' ? 'C' : 'P'}${strike}`,
        name: `${symbolFa}${strike}`,
        kind,
        underlyingInsCode: '46348559193224090',
        underlyingSymbol: symbolFa,
        underlyingPrice: spot,
        underlyingClose: spot,
        strike,
        contractSize: 1000,
        contractSizeVerified: true,
        expiryDate,
        daysToExpiry: expiryDays,
        bid: Math.max(1, Math.round(premium * 0.94)),
        bidQty: 4000,
        ask: Math.round(premium * 1.06),
        askQty: 4000,
        last: premium,
        close: premium,
        volume: 700,
        value: premium * 700 * 1000,
        trades: 30,
        openInterest: 8000,
        flow: 1,
        at,
      });
    }
  }
  return out;
}

test('options expert: bullish underlying gets priced long-call / covered-call with executable legs', () => {
  const now = t0 + 300 * DAY;
  const bars = trendBars(300, 1000, 0.35, 0.5);
  const spot = bars[bars.length - 1].c;
  const contracts = fixtureContracts('فولاد', spot, now);
  const analysis = analyzeSymbol({ symbolFa: 'فولاد', bars, hasOptions: true, now });
  const report = analyzeUnderlyingForExpert({
    underlyingSymbol: 'فولاد',
    spot,
    contracts,
    bars,
    analysis,
    options: { now },
  });
  assert.ok(report.recommendations.length >= 2, JSON.stringify(report.recommendations.map(r => r.id)));
  const ids = report.recommendations.map(r => r.id);
  assert.ok(ids.includes('long-call'), `ids=${ids.join(',')}`);
  assert.ok(ids.includes('covered-call'), `ids=${ids.join(',')}`);
  const top = rankExpertRecommendations([report], 5);
  assert.ok(top[0].score >= (top[1]?.score ?? 0));
  for (const r of top) {
    assert.ok(r.legs.length >= 1);
    assert.ok(r.netDebitPerContract === Math.round(r.netDebitPerShare * r.contractSize));
    assert.ok(r.maxLossPerContract <= r.maxProfitPerContract);
    for (const leg of r.legs) {
      const src = contracts.find(c => c.symbol === leg.symbol);
      assert.ok(src, `leg ${leg.symbol} must come from input chain`);
      assert.equal(leg.executablePrice, leg.side === 'buy' ? src.ask : src.bid);
    }
  }
  const covered = report.recommendations.find(r => r.id === 'covered-call');
  assert.equal(covered?.marginPerContract, 0);
});

test('options expert: wide-spread / unverified contracts are never recommended', () => {
  const now = t0 + 300 * DAY;
  const bars = trendBars(300, 1000, 0.35, 0.5);
  const spot = bars[bars.length - 1].c;
  const contracts = fixtureContracts('فولاد', spot, now).map(c => ({ ...c, bid: 1, ask: 100000, contractSizeVerified: false }));
  const report = analyzeUnderlyingForExpert({ underlyingSymbol: 'فولاد', spot, contracts, bars, options: { now } });
  assert.equal(report.recommendations.length, 0);
});

test('iran sources parsers: instrument search, codal letters, client type', () => {
  const hits = parseInstrumentSearch({
    instrumentSearch: [
      { insCode: '46348559193224090', lVal18AFC: 'فولاد', lVal30: 'فولاد مبارکه' },
      { insCode: 'x', symbol: 'bad' },
    ],
  });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].symbolFa, 'فولاد');

  const codal = parseCodalSearch({
    Page: 1,
    PageNum: 3,
    Letters: [
      {
        Title: 'انعقاد قرارداد فروش',
        Symbol: 'فولاد',
        CompanyName: 'فولاد مبارکه',
        PublishDateTime: '2026-12-01T10:00:00',
        TracingNo: 12345,
        Url: '/Reports/Decision.aspx?id=1',
        PdfUrl: 'DownloadFile.aspx?id=2',
        ExcelUrl: '',
      },
    ],
  });
  assert.equal(codal.pageCount, 3);
  assert.equal(codal.disclosures.length, 1);
  assert.match(codal.disclosures[0].url ?? '', /codal\.ir/);
  assert.ok(codal.disclosures[0].publishedAt);

  const ct = parseClientType({
    clientType: { buyVolumeI: 800, sellVolumeI: 200, buyVolumeN: 100, sellVolumeN: 100, dEven: '20261201' },
  });
  assert.equal(ct?.retailNetPct, 50);
  assert.equal(ct?.dateYmd, '20261201');
});

test('options expert: neutral underlying gets defined-risk premium structures (iron condor / butterfly)', () => {
  const now = t0 + 300 * DAY;
  const bars = trendBars(300, 2600, 0.01, 1.1, 31);
  const spot = bars[bars.length - 1].c;
  const contracts = fixtureContracts('شستا', spot, now);
  const real = analyzeSymbol({ symbolFa: 'شستا', bars, hasOptions: true, now });
  const analysis = { ...real, trendFa: 'خنثی' as const, score: 50 };
  const report = analyzeUnderlyingForExpert({
    underlyingSymbol: 'شستا',
    spot,
    contracts,
    bars,
    analysis,
    options: { now },
  });
  const ids = report.recommendations.map(r => r.id);
  assert.ok(ids.includes('iron-condor'), `ids=${ids.join(',')}`);
  assert.ok(ids.includes('call-butterfly'), `ids=${ids.join(',')}`);
  const condor = report.recommendations.find(r => r.id === 'iron-condor');
  assert.ok(condor);
  assert.equal(condor.legs.length, 4);
  assert.ok(condor.maxLossPerContract < 0);
  // Defined-risk: loss bounded by wing width, far below a naked short strangle tail.
  assert.ok(Math.abs(condor.maxLossPerContract) <= (condor.netDebitPerContract + 15000000));
  const fly = report.recommendations.find(r => r.id === 'call-butterfly');
  assert.equal(fly?.legs.find(l => l.qty === 2)?.side, 'sell');
});

test('strategy builder: templates cover all families; iron condor, calendar, covered call price correctly', () => {
  const now = t0 + 300 * DAY;
  const bars = trendBars(300, 4200, 0.1, 0.8, 5);
  const spot = bars[bars.length - 1].c;
  const near = fixtureContracts('فولاد', spot, now, 16);
  const far = fixtureContracts('فولاد', spot, now, 46);
  const chain = [...near, ...far];

  const mustHave = [
    'long-call', 'long-put', 'covered-call', 'short-put', 'protective-put', 'collar',
    'bull-call-spread', 'bear-put-spread', 'bull-put-spread', 'bear-call-spread',
    'long-straddle', 'short-straddle', 'long-strangle', 'short-strangle',
    'call-butterfly', 'put-butterfly', 'iron-condor', 'iron-butterfly',
    'call-calendar', 'put-calendar', 'call-diagonal', 'bull-risk-reversal',
    'bear-risk-reversal', 'synthetic-long', 'synthetic-short', 'strap', 'strip', 'jade-lizard',
  ];
  for (const id of mustHave) assert.ok(templateById(id), `missing template ${id}`);
  assert.ok(STRATEGY_BUILDER_TEMPLATES.length >= 25);

  const buckets = expiryBuckets(chain);
  assert.equal(buckets.length, 2);

  const condor = buildBuilderStrategy(chain, 'iron-condor', { spot, now });
  assert.ok(condor.ok, condor.ok ? '' : condor.errorFa);
  if (condor.ok) {
    assert.equal(condor.summary.legs.length, 4);
    assert.ok(condor.summary.netDebitPerContract < 0, 'iron condor should be a net credit');
    assert.ok(condor.summary.maxProfitPerContract > 0);
    assert.ok(condor.summary.maxLossPerContract < 0);
    assert.equal(condor.summary.breakevens.length, 2);
    assert.ok(condor.summary.popPct !== null && condor.summary.popPct > 40);
  }

  const calendar = buildBuilderStrategy(chain, 'call-calendar', { spot, now });
  assert.ok(calendar.ok, calendar.ok ? '' : calendar.errorFa);
  if (calendar.ok) {
    const expiries = new Set(calendar.summary.legs.map(l => l.expiryDate));
    assert.equal(expiries.size, 2);
    assert.match(calendar.summary.payoffBasisFa, /سررسید نزدیک/);
    assert.equal(calendar.summary.popPct, null);
  }

  const covered = buildBuilderStrategy(chain, 'covered-call', { spot, now });
  assert.ok(covered.ok, covered.ok ? '' : covered.errorFa);
  if (covered.ok) {
    assert.equal(covered.summary.marginPerContract, 0);
    assert.ok(covered.summary.legs.some(l => l.kind === 'underlying'));
  }

  const straddle = buildBuilderStrategy(chain, 'long-straddle', { spot, now, lots: 3 });
  assert.ok(straddle.ok, straddle.ok ? '' : straddle.errorFa);
  if (straddle.ok) {
    assert.equal(straddle.summary.legs[0].strike, straddle.summary.legs[1].strike);
    assert.equal(straddle.summary.lots, 3);
    assert.ok(straddle.summary.maxLossPerContract <= 0);
  }

  const missing = buildBuilderStrategy(near, 'call-calendar', { spot, now });
  assert.equal(missing.ok, false);

  const mini = templateMiniPayoff(templateById('long-call')!);
  assert.ok(mini[mini.length - 1] > mini[0]);
  const miniStraddle = templateMiniPayoff(templateById('long-straddle')!);
  assert.ok(miniStraddle[0] > miniStraddle[Math.floor(miniStraddle.length / 2)]);
});

test('external symbol links: only verified TSETMC pattern is deep-linked', () => {
  const links = externalSymbolLinks('فولاد', '46348559193224090');
  assert.ok(links.some(l => l.url === 'https://www.tsetmc.com/instInfo/46348559193224090'));
  assert.ok(links.some(l => l.url.includes('rahavard365')));
  assert.ok(links.some(l => l.url.includes('callputoption')));
  const noCode = externalSymbolLinks('فولاد');
  assert.ok(!noCode.some(l => l.url.includes('instInfo')));
});
