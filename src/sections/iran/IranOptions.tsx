import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  Calculator,
  ChartNoAxesCombined,
  CircleCheck,
  Database,
  Layers,
  Radar,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from '../../shared/components/icons';
import { Empty, Field, Hint, NumberField, Pairs, SectionHead, Toggle } from '../../shared/components/ui';
import { useApp } from '../../shared/domain/store';
import {
  analyzeTseOption,
  buildOptionChain,
  calculateCoveredCall,
  calculateTseMargin,
  defaultTseFees,
  defaultTseMargin,
  defaultTsePricing,
  optionExerciseFee,
  optionTradeFee,
  parseTseOptionWatch,
  rialsToToman,
  summarizeTseChain,
  tseSessionStatus,
} from '../../shared/domain/tse';
import type { TseAssetType, TseOptionContract, TsePriceBasis } from '../../shared/domain/tse';
import type { OptionKind } from '../../shared/domain/types';
import {
  DEFAULT_TSE_RELAY,
  fetchTseOptionWatch,
  loadTseConfig,
  saveTseConfig,
  validateRelayUrl,
} from '../../shared/utils/tsetmc';
import type { TseConnectionMode } from '../../shared/utils/tsetmc';
import { fa, num, parseNumber, stamp, tone } from '../../shared/utils/format';

type Tab = 'chain' | 'calc' | 'covered' | 'relay';

const irr = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? '—' : `${fa(num(Math.round(n), 0))} ریال`;

const toman = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? '—' : `${fa(num(rialsToToman(n), 0))} تومان`;

const pct = (n: number | null | undefined, digits = 2, signed = false) =>
  n == null || !Number.isFinite(n) ? '—' : `${signed && n > 0 ? '+' : ''}${fa(num(n, digits, digits))}٪`;

export function IranOptions() {
  const { market } = useApp();
  const [tab, setTab] = useState<Tab>('chain');
  const [mode, setMode] = useState<TseConnectionMode>('relay');
  const [relayUrl, setRelayUrl] = useState(DEFAULT_TSE_RELAY);
  const [relayStatus, setRelayStatus] = useState<'ok' | 'partial' | 'down' | null>(null);
  const [connectionReport, setConnectionReport] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contracts, setContracts] = useState<TseOptionContract[]>(() => market.rawContracts);
  const [sourceLabel, setSourceLabel] = useState<string>(() => market.sourceLabel);
  const [updatedAt, setUpdatedAt] = useState<number>(() => market.board.at);

  useEffect(() => {
    if (market.rawContracts.length > 0 && contracts.length === 0) {
      setContracts(market.rawContracts);
      setSourceLabel(market.sourceLabel);
      setUpdatedAt(market.board.at);
    }
  }, [market.rawContracts, market.sourceLabel, market.board.at, contracts.length]);

  // Chain filters
  const [underlying, setUnderlying] = useState<string>('');
  const [expiry, setExpiry] = useState<string>('');
  const [priceBasis, setPriceBasis] = useState<TsePriceBasis>('executable');
  const [riskFreeInput, setRiskFreeInput] = useState('32');
  const [histVolInput, setHistVolInput] = useState('55');

  // Black-Scholes + SEO 1404 Margin Calculator inputs (realistic editable defaults, clearly labeled as calculator inputs, NOT live quotes)
  const [calcKind, setCalcKind] = useState<OptionKind>('call');
  const [calcSpot, setCalcSpot] = useState('24500');
  const [calcStrike, setCalcStrike] = useState('25000');
  const [calcPremium, setCalcPremium] = useState('3400');
  const [calcDays, setCalcDays] = useState('45');
  const [calcSize, setCalcSize] = useState('1000');
  const [calcQty, setCalcQty] = useState('1');
  const [calcCovered, setCalcCovered] = useState(false);
  const [calcLabel, setCalcLabel] = useState<string>('');

  // Covered Call Calculator inputs
  const [ccAssetType, setCcAssetType] = useState<TseAssetType>('etf');
  const [ccSpot, setCcSpot] = useState('24500');
  const [ccStrike, setCcStrike] = useState('26000');
  const [ccPremium, setCcPremium] = useState('2600');
  const [ccDays, setCcDays] = useState('45');
  const [ccSize, setCcSize] = useState('1000');
  const [ccQty, setCcQty] = useState('1');
  const [ccLabel, setCcLabel] = useState<string>('');

  const fileInput = useRef<HTMLInputElement>(null);
  const session = useMemo(() => tseSessionStatus(Date.now()), []);

  useEffect(() => {
    const saved = loadTseConfig();
    setMode(saved.mode);
    setRelayUrl(saved.relayUrl);
  }, []);

  const riskFreeRate = useMemo(() => {
    const n = parseNumber(riskFreeInput);
    return Number.isFinite(n) && n >= 0 && n <= 150 ? n / 100 : defaultTsePricing.riskFreeRate;
  }, [riskFreeInput]);

  const historicalVol = useMemo(() => {
    const n = parseNumber(histVolInput);
    return Number.isFinite(n) && n > 0 && n <= 300 ? n / 100 : defaultTsePricing.historicalVol;
  }, [histVolInput]);

  const pricing = useMemo(
    () => ({
      ...defaultTsePricing,
      riskFreeRate,
      historicalVol,
      priceBasis,
    }),
    [riskFreeRate, historicalVol, priceBasis],
  );

  const underlyings = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of contracts) counts.set(c.underlyingSymbol, (counts.get(c.underlyingSymbol) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([sym]) => sym);
  }, [contracts]);

  const activeUnderlying = useMemo(() => {
    if (underlying && underlyings.includes(underlying)) return underlying;
    return underlyings[0] ?? '';
  }, [underlying, underlyings]);

  const expiries = useMemo(() => {
    const set = new Set<string>();
    for (const c of contracts) {
      if (c.underlyingSymbol === activeUnderlying && c.expiryDate) set.add(c.expiryDate);
    }
    return [...set].sort();
  }, [contracts, activeUnderlying]);

  const activeExpiry = useMemo(() => {
    if (expiry && expiries.includes(expiry)) return expiry;
    return expiries[0] ?? '';
  }, [expiry, expiries]);

  const filteredContracts = useMemo(
    () =>
      contracts.filter(
        c => c.underlyingSymbol === activeUnderlying && (!activeExpiry || c.expiryDate === activeExpiry),
      ),
    [contracts, activeUnderlying, activeExpiry],
  );

  const chainRows = useMemo(
    () => buildOptionChain(contracts, activeUnderlying, activeExpiry),
    [contracts, activeUnderlying, activeExpiry],
  );

  const chainSummary = useMemo(() => summarizeTseChain(filteredContracts), [filteredContracts]);

  const analyticsByCode = useMemo(() => {
    const map = new Map<string, ReturnType<typeof analyzeTseOption>>();
    for (const c of filteredContracts) {
      map.set(`${c.insCode}:${c.kind}`, analyzeTseOption(c, pricing));
    }
    return map;
  }, [filteredContracts, pricing]);

  const activeSpot = filteredContracts[0]?.underlyingPrice ?? 0;

  async function refreshLive() {
    setError(null);
    setConnectionReport(null);
    const cfg = { mode, relayUrl: relayUrl.trim() || DEFAULT_TSE_RELAY };
    saveTseConfig(cfg);
    if (cfg.mode === 'relay') {
      const invalid = validateRelayUrl(cfg.relayUrl);
      if (invalid) {
        setError(invalid);
        return;
      }
    }
    setLoading(true);
    try {
      const snap = await fetchTseOptionWatch(cfg);
      setContracts(snap.contracts);
      setUpdatedAt(snap.at);
      setSourceLabel(snap.source);
      const failedFlows = snap.flows.filter(flow => flow.error);
      setRelayStatus(failedFlows.length ? 'partial' : 'ok');
      setConnectionReport(
        `${fa(snap.contracts.length)} قرارداد دریافت و اعتبارسنجی شد؛ ${stamp(snap.at)} • مسیرهای پاسخ‌گو: ${fa(snap.flows.length - failedFlows.length)}/${fa(snap.flows.length)}`,
      );
      if (failedFlows.length) {
        setError(`برخی مسیرهای بورس پاسخ ندادند: ${failedFlows.map(f => `جریان ${f.flow}`).join('، ')}.`);
      }
      void market.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'دریافت دادهٔ بورس ناموفق بود.');
      if (cfg.mode === 'relay') setRelayStatus('down');
    } finally {
      setLoading(false);
    }
  }

  async function testRelay() {
    setError(null);
    setConnectionReport(null);
    const invalid = validateRelayUrl(relayUrl);
    if (invalid) {
      setError(invalid);
      setRelayStatus('down');
      return;
    }
    const cfg = { mode: 'relay' as const, relayUrl: relayUrl.trim() || DEFAULT_TSE_RELAY };
    saveTseConfig(cfg);
    setLoading(true);
    try {
      const snapshot = await fetchTseOptionWatch(cfg);
      const failedFlows = snapshot.flows.filter(flow => flow.error);
      setRelayStatus(failedFlows.length ? 'partial' : 'ok');
      setConnectionReport(
        `${fa(snapshot.contracts.length)} قرارداد واقعی دریافت شد • زمان دریافت: ${stamp(snapshot.at)} • مسیرهای پاسخ‌گو: ${fa(snapshot.flows.length - failedFlows.length)}/${fa(snapshot.flows.length)}`,
      );
      if (failedFlows.length) {
        setError(
          `داده دریافت شد، اما برخی مسیرهای بورس پاسخ قابل‌استفاده ندادند: ${failedFlows.map(f => `جریان ${f.flow}`).join('، ')}.`,
        );
      }
    } catch (err) {
      setRelayStatus('down');
      setError(err instanceof Error ? err.message : 'دریافت دادهٔ واقعی از TSETMC ناموفق بود.');
    } finally {
      setLoading(false);
    }
  }

  async function importJsonFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const loaded = parseTseOptionWatch(parsed, Date.now(), 1);
      if (loaded.length === 0) {
        setError('فایل انتخاب‌شده شامل قرارداد معتبر اختیار معاملهٔ TSETMC نبود.');
        return;
      }
      setContracts(loaded);
      setUpdatedAt(Date.now());
      setSourceLabel(`فایل واردشده (${file.name})`);
      market.importWatchPayload(parsed, file.name);
      setTab('chain');
    } catch {
      setError('خواندن فایل JSON ناموفق بود. خروجی معتبر GetInstrumentOptionMarketWatch را انتخاب کنید.');
    }
  }

  function loadIntoCalc(c: TseOptionContract) {
    setCalcKind(c.kind);
    setCalcSpot(String(Math.round(c.underlyingPrice)));
    setCalcStrike(String(Math.round(c.strike)));
    setCalcPremium(String(Math.round(c.ask || c.last || c.close || c.bid)));
    setCalcDays(String(Math.max(1, c.daysToExpiry)));
    setCalcSize(String(c.contractSize));
    setCalcQty('1');
    setCalcCovered(false);
    setCalcLabel(`${c.symbol} (${c.underlyingSymbol})`);
    setTab('calc');
  }

  function loadIntoCoveredCall(c: TseOptionContract) {
    setCcSpot(String(Math.round(c.underlyingPrice)));
    setCcStrike(String(Math.round(c.strike)));
    setCcPremium(String(Math.round(c.bid || c.last || c.close)));
    setCcDays(String(Math.max(1, c.daysToExpiry)));
    setCcSize(String(c.contractSize));
    setCcQty('1');
    setCcLabel(`${c.symbol} (${c.underlyingSymbol})`);
    setTab('covered');
  }

  // Calculator derived metrics
  const calcOut = useMemo(() => {
    const spot = parseNumber(calcSpot);
    const strike = parseNumber(calcStrike);
    const premium = parseNumber(calcPremium);
    const days = parseNumber(calcDays);
    const size = parseNumber(calcSize);
    const qty = parseNumber(calcQty);
    if (
      ![spot, strike, premium, days, size, qty].every(Number.isFinite) ||
      spot <= 0 ||
      strike <= 0 ||
      premium <= 0 ||
      days < 0 ||
      size <= 0 ||
      qty <= 0
    )
      return null;

    const synthetic: TseOptionContract = {
      insCode: 'calc',
      symbol: calcLabel || 'محاسبه‌گر',
      name: '',
      kind: calcKind,
      underlyingInsCode: '',
      underlyingSymbol: '',
      underlyingPrice: spot,
      underlyingClose: spot,
      strike,
      contractSize: size,
      contractSizeVerified: true,
      expiryDate: '',
      daysToExpiry: days,
      bid: premium,
      bidQty: 1,
      ask: premium,
      askQty: 1,
      last: premium,
      close: premium,
      volume: 0,
      value: 0,
      trades: 0,
      openInterest: 0,
      flow: 1,
      at: Date.now(),
    };

    const analytics = analyzeTseOption(synthetic, {
      ...pricing,
      priceBasis: 'last',
    });
    const margin = calculateTseMargin({
      kind: calcKind,
      spot,
      strike,
      premium,
      closingPremium: premium,
      contractSize: size,
      contracts: qty,
      covered: calcCovered,
      params: defaultTseMargin,
    });
    const tradeFee = optionTradeFee(premium, size, qty, defaultTseFees);
    const exerciseFee = optionExerciseFee(strike, size, qty, defaultTseFees);
    const buyValue = Math.round(premium * size * qty + tradeFee);

    return { analytics, margin, tradeFee, exerciseFee, buyValue };
  }, [
    calcKind,
    calcSpot,
    calcStrike,
    calcPremium,
    calcDays,
    calcSize,
    calcQty,
    calcCovered,
    calcLabel,
    pricing,
  ]);

  const ccOut = useMemo(() => {
    const spot = parseNumber(ccSpot);
    const strike = parseNumber(ccStrike);
    const premium = parseNumber(ccPremium);
    const days = parseNumber(ccDays);
    const size = parseNumber(ccSize);
    const qty = parseNumber(ccQty);
    if (
      ![spot, strike, premium, days, size, qty].every(Number.isFinite) ||
      spot <= 0 ||
      strike <= 0 ||
      premium <= 0 ||
      days <= 0 ||
      size <= 0 ||
      qty <= 0
    )
      return null;
    return calculateCoveredCall({
      spot,
      strike,
      callPremium: premium,
      daysToExpiry: days,
      contractSize: size,
      contracts: qty,
      assetType: ccAssetType,
      riskFreeRate,
      fees: defaultTseFees,
    });
  }, [ccAssetType, ccSpot, ccStrike, ccPremium, ccDays, ccSize, ccQty, riskFreeRate]);

  return (
    <div className="stack">
      <div className="panel tse-header">
        <div className="spread" style={{ flexWrap: 'wrap', gap: 14 }}>
          <div>
            <h2>اختیار معاملهٔ بورس ایران (بورس تهران و فرابورس)</h2>
            <p className="muted small">
              موتور تخصصی بلک‌شولز با نرخ بدون ریسک ایران، فرمول وجه تضمین مصوبهٔ ۱۴۰۴ سازمان بورس، زنجیرهٔ
              کال/پوت و کاورد کال
            </p>
          </div>
          <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
            <span className={`tse-session ${session.phase}`}>
              <i />
              {session.label}
            </span>
            <button
              type="button"
              className="button primary compact"
              disabled={loading}
              onClick={() => void refreshLive()}
            >
              <RefreshCw size={15} className={loading ? 'rotating' : ''} />
              {loading ? 'در حال دریافت...' : 'دریافت دادهٔ زنده TSETMC'}
            </button>
            <button
              type="button"
              className="button outline compact"
              onClick={() => fileInput.current?.click()}
            >
              <Database size={15} />
              ورود JSON بورس
            </button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={e => void importJsonFile(e)}
            />
          </div>
        </div>

        <div className="tse-tabs" role="tablist" aria-label="بخش‌های اختیار معامله بورس ایران">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'chain'}
            className={`tse-tab ${tab === 'chain' ? 'active' : ''}`}
            onClick={() => setTab('chain')}
          >
            <Layers size={16} />
            زنجیرهٔ اختیار ({fa(contracts.length)})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'calc'}
            className={`tse-tab ${tab === 'calc' ? 'active' : ''}`}
            onClick={() => setTab('calc')}
          >
            <Calculator size={16} />
            ماشین‌حساب بلک‌شولز و وجه تضمین
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'covered'}
            className={`tse-tab ${tab === 'covered' ? 'active' : ''}`}
            onClick={() => setTab('covered')}
          >
            <ShieldCheck size={16} />
            محاسبه‌گر کاورد کال
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'relay'}
            className={`tse-tab ${tab === 'relay' ? 'active' : ''}`}
            onClick={() => setTab('relay')}
          >
            <Radar size={16} />
            اتصال دادهٔ زنده (رلهٔ ایران)
          </button>
        </div>
      </div>

      {error && <Hint warning>{error}</Hint>}

      {tab === 'chain' && (
        <div className="stack">
          <div className="panel panel-body" style={{ paddingTop: 20 }}>
            <div className="tse-toolbar">
              <Field label="دارایی پایه">
                <select
                  value={activeUnderlying}
                  disabled={underlyings.length === 0}
                  onChange={e => {
                    setUnderlying(e.target.value);
                    setExpiry('');
                  }}
                >
                  {underlyings.length === 0 ? (
                    <option value="">داده‌ای بارگذاری نشده</option>
                  ) : (
                    underlyings.map(sym => (
                      <option key={sym} value={sym}>
                        {sym}
                      </option>
                    ))
                  )}
                </select>
              </Field>
              <Field label="سررسید">
                <select
                  value={activeExpiry}
                  disabled={expiries.length === 0}
                  onChange={e => setExpiry(e.target.value)}
                >
                  {expiries.length === 0 ? (
                    <option value="">—</option>
                  ) : (
                    expiries.map(d => (
                      <option key={d} value={d}>
                        {fa(d)}
                      </option>
                    ))
                  )}
                </select>
              </Field>
              <Field label="مبنای قیمت">
                <select value={priceBasis} onChange={e => setPriceBasis(e.target.value as TsePriceBasis)}>
                  <option value="executable">سرخط قابل اجرا (Ask/Bid)</option>
                  <option value="last">آخرین معامله</option>
                  <option value="close">قیمت پایانی</option>
                </select>
              </Field>
              <NumberField
                label="نرخ بدون ریسک ایران"
                value={riskFreeInput}
                onChange={setRiskFreeInput}
                unit="٪"
              />
              <NumberField
                label="نوسان تاریخی (مدل)"
                value={histVolInput}
                onChange={setHistVolInput}
                unit="٪"
              />
            </div>
            {updatedAt > 0 && (
              <div className="muted small" style={{ marginTop: 12 }}>
                منبع: {sourceLabel} • آخرین دریافت: {stamp(updatedAt)}
              </div>
            )}
          </div>

          {contracts.length === 0 ? (
            <div className="panel">
              <Empty
                icon={ChartNoAxesCombined}
                title="دادهٔ زندهٔ بورس ایران هنوز متصل نیست"
                desc="برای نمایش زنجیرهٔ واقعی اختیار معامله (بدون هیچ عدد ساختگی)، رلهٔ محلی را روی سیستم خودتان در ایران اجرا کنید و «دریافت دادهٔ زنده TSETMC» را بزنید، یا فایل JSON خروجی TSETMC را بارگذاری کنید."
              >
                <div className="actions" style={{ justifyContent: 'center' }}>
                  <button type="button" className="button primary" onClick={() => setTab('relay')}>
                    راهنمای ۲ دقیقه‌ای اتصال رلهٔ ایران
                  </button>
                  <button type="button" className="button outline" onClick={() => setTab('calc')}>
                    باز کردن ماشین‌حساب بلک‌شولز و وجه تضمین
                  </button>
                </div>
              </Empty>
            </div>
          ) : (
            <>
              <div className="summary-grid">
                <div className="panel summary-cell">
                  <div>
                    <span>قیمت دارایی پایه ({activeUnderlying})</span>
                    <strong>{irr(activeSpot)}</strong>
                    <small className="muted">{toman(activeSpot)}</small>
                  </div>
                </div>
                <div className="panel summary-cell">
                  <div>
                    <span>نسبت پوت به کال (PCR ارزش / OI)</span>
                    <strong>
                      {chainSummary.pcrValue === null ? '—' : fa(num(chainSummary.pcrValue, 2, 2))} /{' '}
                      {chainSummary.pcrOi === null ? '—' : fa(num(chainSummary.pcrOi, 2, 2))}
                    </strong>
                    <small className="muted">قرارداد فعال: {fa(chainSummary.totalContracts)}</small>
                  </div>
                </div>
                <div className="panel summary-cell">
                  <div>
                    <span>نقطهٔ بیشترین درد (Max Pain)</span>
                    <strong>{irr(chainSummary.maxPainStrike)}</strong>
                    <small className="muted">بر اساس موقعیت‌های باز</small>
                  </div>
                </div>
                <div className="panel summary-cell">
                  <div>
                    <span>موقعیت باز کل (کال / پوت)</span>
                    <strong>
                      {fa(num(chainSummary.callOi, 0))} / {fa(num(chainSummary.putOi, 0))}
                    </strong>
                    <small className="muted">تعداد قرارداد باز</small>
                  </div>
                </div>
              </div>

              <div className="panel">
                <SectionHead
                  title={`زنجیرهٔ اختیار ${activeUnderlying}`}
                  caption="اختیار خرید (Call) در سمت راست و اختیار فروش (Put) در سمت چپ هر قیمت اعمال. برای تحلیل کامل یا کاورد کال روی هر نماد بزنید."
                />
                <div className="table-wrap">
                  <table className="tse-chain-table">
                    <thead>
                      <tr>
                        <th colSpan={7} className="chain-call-head">
                          اختیار خرید (Call)
                        </th>
                        <th className="chain-strike-head">اعمال (ریال)</th>
                        <th colSpan={7} className="chain-put-head">
                          اختیار فروش (Put)
                        </th>
                      </tr>
                      <tr>
                        <th>نماد</th>
                        <th>خرید / فروش</th>
                        <th>IV</th>
                        <th>دلتا</th>
                        <th>حباب</th>
                        <th>OI</th>
                        <th>ابزار</th>
                        <th className="chain-strike-head">Strike</th>
                        <th>نماد</th>
                        <th>خرید / فروش</th>
                        <th>IV</th>
                        <th>دلتا</th>
                        <th>حباب</th>
                        <th>OI</th>
                        <th>ابزار</th>
                      </tr>
                    </thead>
                    <tbody>
                      {chainRows.map(row => {
                        const callAn = row.call ? analyticsByCode.get(`${row.call.insCode}:call`) : null;
                        const putAn = row.put ? analyticsByCode.get(`${row.put.insCode}:put`) : null;
                        return (
                          <tr key={row.strike}>
                            <td className={callAn ? `m-${callAn.moneyness.toLowerCase()}` : ''}>
                              {row.call ? <strong>{row.call.symbol}</strong> : '—'}
                            </td>
                            <td className={callAn ? `m-${callAn.moneyness.toLowerCase()}` : ''}>
                              {row.call ? (
                                <bdi dir="ltr">
                                  <span className="positive">{num(row.call.bid, 0)}</span> /{' '}
                                  <span className="negative">{num(row.call.ask, 0)}</span>
                                </bdi>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className={callAn ? `m-${callAn.moneyness.toLowerCase()}` : ''}>
                              {pct(callAn?.ivPct, 1)}
                            </td>
                            <td className={callAn ? `m-${callAn.moneyness.toLowerCase()}` : ''}>
                              {callAn ? fa(num(callAn.delta, 2, 2)) : '—'}
                            </td>
                            <td
                              className={`${callAn ? `m-${callAn.moneyness.toLowerCase()}` : ''} ${tone(callAn?.bubblePct ?? null)}`}
                            >
                              {pct(callAn?.bubblePct, 1, true)}
                            </td>
                            <td className={callAn ? `m-${callAn.moneyness.toLowerCase()}` : ''}>
                              {row.call ? fa(num(row.call.openInterest, 0)) : '—'}
                            </td>
                            <td className={callAn ? `m-${callAn.moneyness.toLowerCase()}` : ''}>
                              {row.call && (
                                <div className="row" style={{ gap: 10, justifyContent: 'center' }}>
                                  <button
                                    type="button"
                                    className="text-button"
                                    onClick={() => loadIntoCalc(row.call!)}
                                  >
                                    تحلیل
                                  </button>
                                  <span className="muted">·</span>
                                  <button
                                    type="button"
                                    className="text-button"
                                    onClick={() => loadIntoCoveredCall(row.call!)}
                                  >
                                    کاورد
                                  </button>
                                </div>
                              )}
                            </td>
                            <td className="chain-strike-cell">
                              <strong>{fa(num(row.strike, 0))}</strong>
                            </td>
                            <td className={putAn ? `m-${putAn.moneyness.toLowerCase()}` : ''}>
                              {row.put ? <strong>{row.put.symbol}</strong> : '—'}
                            </td>
                            <td className={putAn ? `m-${putAn.moneyness.toLowerCase()}` : ''}>
                              {row.put ? (
                                <bdi dir="ltr">
                                  <span className="positive">{num(row.put.bid, 0)}</span> /{' '}
                                  <span className="negative">{num(row.put.ask, 0)}</span>
                                </bdi>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className={putAn ? `m-${putAn.moneyness.toLowerCase()}` : ''}>
                              {pct(putAn?.ivPct, 1)}
                            </td>
                            <td className={putAn ? `m-${putAn.moneyness.toLowerCase()}` : ''}>
                              {putAn ? fa(num(putAn.delta, 2, 2)) : '—'}
                            </td>
                            <td
                              className={`${putAn ? `m-${putAn.moneyness.toLowerCase()}` : ''} ${tone(putAn?.bubblePct ?? null)}`}
                            >
                              {pct(putAn?.bubblePct, 1, true)}
                            </td>
                            <td className={putAn ? `m-${putAn.moneyness.toLowerCase()}` : ''}>
                              {row.put ? fa(num(row.put.openInterest, 0)) : '—'}
                            </td>
                            <td className={putAn ? `m-${putAn.moneyness.toLowerCase()}` : ''}>
                              {row.put && (
                                <button
                                  type="button"
                                  className="text-button"
                                  onClick={() => loadIntoCalc(row.put!)}
                                >
                                  تحلیل
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'calc' && (
        <div className="tse-calc-grid">
          <div className="panel settings-card">
            <div>
              <h2>ورودی‌های قرارداد بورس ایران</h2>
              <p>
                {calcLabel
                  ? `بارگذاری‌شده از قرارداد: ${calcLabel}`
                  : 'اعداد زیر ورودی دلخواه ماشین‌حساب هستند (قیمت زندهٔ بازار نیستند). هر عددی را تغییر دهید، نتیجه لحظه‌ای حساب می‌شود.'}
              </p>
            </div>
            <div className="row" style={{ gap: 10 }}>
              <button
                type="button"
                className={`button ${calcKind === 'call' ? 'primary' : 'outline'} compact`}
                onClick={() => setCalcKind('call')}
              >
                اختیار خرید (Call)
              </button>
              <button
                type="button"
                className={`button ${calcKind === 'put' ? 'primary' : 'outline'} compact`}
                onClick={() => setCalcKind('put')}
              >
                اختیار فروش (Put)
              </button>
            </div>
            <div className="tse-form-2">
              <NumberField label="قیمت دارایی پایه" value={calcSpot} onChange={setCalcSpot} unit="ریال" />
              <NumberField
                label="قیمت اعمال (Strike)"
                value={calcStrike}
                onChange={setCalcStrike}
                unit="ریال"
              />
              <NumberField
                label="قیمت بازار / پرمیوم"
                value={calcPremium}
                onChange={setCalcPremium}
                unit="ریال"
              />
              <NumberField
                label="روز باقی‌مانده تا سررسید"
                value={calcDays}
                onChange={setCalcDays}
                unit="روز"
              />
              <NumberField label="اندازه قرارداد" value={calcSize} onChange={setCalcSize} unit="سهم" />
              <NumberField label="تعداد قرارداد" value={calcQty} onChange={setCalcQty} unit="عدد" />
              <NumberField
                label="نرخ بدون ریسک ایران"
                value={riskFreeInput}
                onChange={setRiskFreeInput}
                unit="٪"
              />
              <NumberField
                label="نوسان تاریخی (مدل)"
                value={histVolInput}
                onChange={setHistVolInput}
                unit="٪"
              />
            </div>
            {calcKind === 'call' && (
              <div className="spread setting-line">
                <div>
                  <strong>فروش پوشش‌داده‌شده با سهم (کاورد کال)</strong>
                  <p>طبق مصوبهٔ سازمان بورس، فروش اختیار خرید دارای سهم پایه از وجه تضمین نقدی معاف است.</p>
                </div>
                <Toggle label="کاورد کال" checked={calcCovered} onChange={setCalcCovered} />
              </div>
            )}
          </div>

          <div className="stack">
            {calcOut ? (
              <>
                <div className="panel settings-card">
                  <div>
                    <h2>ارزش منصفانه، نوسان ضمنی و یونانی‌ها</h2>
                    <p>مدل بلک‌شولز اروپایی با نرخ بدون ریسک {fa(riskFreeInput)}٪ سالانه</p>
                  </div>
                  <Pairs
                    items={[
                      [
                        'وضعیت قرارداد',
                        calcOut.analytics.moneyness === 'ITM'
                          ? 'در سود (ITM)'
                          : calcOut.analytics.moneyness === 'ATM'
                            ? 'بی‌تفاوت (ATM)'
                            : 'در زیان (OTM)',
                      ],
                      [
                        'قیمت تئوری بلک‌شولز',
                        `${irr(calcOut.analytics.theoryPrice)} (${toman(calcOut.analytics.theoryPrice)})`,
                      ],
                      [
                        'حباب / تخفیف نسبت به مدل',
                        <strong className={tone(calcOut.analytics.bubblePct)}>
                          {pct(calcOut.analytics.bubblePct, 2, true)}
                        </strong>,
                      ],
                      ['نوسان ضمنی (IV) از قیمت بازار', pct(calcOut.analytics.ivPct, 2)],
                      [
                        'ارزش ذاتی / ارزش زمانی',
                        `${irr(calcOut.analytics.intrinsic)} / ${irr(calcOut.analytics.timeValue)}`,
                      ],
                      [
                        'نقطهٔ سر به سر (با کارمزد)',
                        `${irr(calcOut.analytics.breakeven)} (${pct(calcOut.analytics.breakevenPct, 2, true)})`,
                      ],
                      [
                        'اهرم ساده / اهرم واقعی (Omega)',
                        `${fa(num(calcOut.analytics.leverage, 2))}x / ${fa(num(calcOut.analytics.effectiveLeverage, 2))}x`,
                      ],
                      ['احتمال سود در سررسید (POP)', pct(calcOut.analytics.pop, 1)],
                    ]}
                  />
                  <div className="tse-greeks-grid">
                    <div>
                      <span>Delta</span>
                      <strong dir="ltr">{num(calcOut.analytics.delta, 3, 3)}</strong>
                    </div>
                    <div>
                      <span>Gamma</span>
                      <strong dir="ltr">{num(calcOut.analytics.gamma, 5, 5)}</strong>
                    </div>
                    <div>
                      <span>Theta (روزانه)</span>
                      <strong dir="ltr">{num(calcOut.analytics.theta, 2, 2)}</strong>
                    </div>
                    <div>
                      <span>Vega (هر ۱٪)</span>
                      <strong dir="ltr">{num(calcOut.analytics.vega, 2, 2)}</strong>
                    </div>
                    <div>
                      <span>Rho (هر ۱٪)</span>
                      <strong dir="ltr">{num(calcOut.analytics.rho, 2, 2)}</strong>
                    </div>
                  </div>
                </div>

                <div className="panel settings-card">
                  <div>
                    <h2>وجه تضمین فروشنده (مصوبهٔ ۱۴۰۴) و کارمزدها</h2>
                    <p>ضرایب A=۲۰٪، B=۱۰٪، حداقل وجه تضمین ۷۰٪ و ضریب گردکردن ۱۰٬۰۰۰ ریال</p>
                  </div>
                  <Pairs
                    items={[
                      [
                        'ارزش کل خرید (با کارمزد ۰.۱۰۳٪)',
                        `${irr(calcOut.buyValue)} (${toman(calcOut.buyValue)})`,
                      ],
                      ['کارمزد معاملهٔ اختیار', irr(calcOut.tradeFee)],
                      ['کارمزد اعمال در سررسید (۰.۰۵٪)', irr(calcOut.exerciseFee)],
                      [
                        'وجه تضمین اولیه (سمت فروش)',
                        calcOut.margin.exempt
                          ? '۰ ریال (معاف — کاورد کال)'
                          : `${irr(calcOut.margin.totalInitial)} (${toman(calcOut.margin.totalInitial)})`,
                      ],
                      [
                        'وجه تضمین لازم پایان روز',
                        calcOut.margin.exempt
                          ? '۰ ریال'
                          : `${irr(calcOut.margin.totalRequired)} (${toman(calcOut.margin.totalRequired)})`,
                      ],
                      [
                        'آستانهٔ اخطار کال‌مارجین (۷۰٪)',
                        calcOut.margin.exempt
                          ? '—'
                          : `${irr(calcOut.margin.totalMinimum)} (${toman(calcOut.margin.totalMinimum)})`,
                      ],
                    ]}
                  />
                </div>
              </>
            ) : (
              <Hint warning>مقادیر ورودی را با اعداد مثبت و معتبر وارد کنید.</Hint>
            )}
          </div>
        </div>
      )}

      {tab === 'covered' && (
        <div className="tse-calc-grid">
          <div className="panel settings-card">
            <div>
              <h2>ورودی‌های کاورد کال (خرید سهم + فروش کال)</h2>
              <p>
                {ccLabel
                  ? `بارگذاری‌شده از قرارداد: ${ccLabel}`
                  : 'استراتژی محبوب بورس ایران برای کسب بازده بالاتر از اخزا با حاشیهٔ امن.'}
              </p>
            </div>
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`button ${ccAssetType === 'etf' ? 'primary' : 'outline'} compact`}
                onClick={() => setCcAssetType('etf')}
              >
                صندوق (اهرم، عیار، موج...)
              </button>
              <button
                type="button"
                className={`button ${ccAssetType === 'stock' ? 'primary' : 'outline'} compact`}
                onClick={() => setCcAssetType('stock')}
              >
                سهام (فولاد، خودرو، شستا...)
              </button>
            </div>
            <div className="tse-form-2">
              <NumberField label="قیمت خرید دارایی پایه" value={ccSpot} onChange={setCcSpot} unit="ریال" />
              <NumberField
                label="قیمت اعمال اختیار خرید"
                value={ccStrike}
                onChange={setCcStrike}
                unit="ریال"
              />
              <NumberField
                label="قیمت فروش کال (بهترین خریدار)"
                value={ccPremium}
                onChange={setCcPremium}
                unit="ریال"
              />
              <NumberField label="روز تا سررسید" value={ccDays} onChange={setCcDays} unit="روز" />
              <NumberField label="اندازه قرارداد" value={ccSize} onChange={setCcSize} unit="سهم" />
              <NumberField label="تعداد قرارداد" value={ccQty} onChange={setCcQty} unit="عدد" />
              <NumberField
                label="نرخ مقایسه (اخزا / درآمد ثابت)"
                value={riskFreeInput}
                onChange={setRiskFreeInput}
                unit="٪"
              />
            </div>
          </div>

          <div className="panel settings-card">
            <div>
              <h2>نتیجهٔ خالص کاورد کال (پس از تمام کارمزدها)</h2>
              <p>شامل کارمزد خرید سهم/صندوق، کارمزد فروش کال، کارمزد اعمال و مالیات واگذاری سهام</p>
            </div>
            {ccOut ? (
              <Pairs
                items={[
                  ['سرمایهٔ خالص درگیر', `${irr(ccOut.netCapital)} (${toman(ccOut.netCapital)})`],
                  ['وجه تضمین نقدی اضافه', '۰ ریال (توثیق سهم پایه)'],
                  ['نقطهٔ سر به سر سهم پایه', `${irr(ccOut.breakeven)} (${toman(ccOut.breakeven)})`],
                  [
                    'حاشیهٔ امن در افت قیمت',
                    <strong className="positive">{pct(ccOut.downsideProtectionPct, 2)}</strong>,
                  ],
                  [
                    'سود خالص در صورت اعمال',
                    <strong className={tone(ccOut.profitIfExercised)}>
                      {irr(ccOut.profitIfExercised)} ({pct(ccOut.returnIfExercisedPct, 2, true)})
                    </strong>,
                  ],
                  [
                    'بازده ماهانه (در صورت اعمال)',
                    <strong className={tone(ccOut.monthlyReturnPct)}>
                      {pct(ccOut.monthlyReturnPct, 2, true)}
                    </strong>,
                  ],
                  [
                    'بازده سالانه (در صورت اعمال)',
                    <strong className={tone(ccOut.annualizedReturnPct)}>
                      {pct(ccOut.annualizedReturnPct, 2, true)}
                    </strong>,
                  ],
                  [
                    'اختلاف سالانه نسبت به نرخ اخزا',
                    <strong className={tone(ccOut.vsRiskFreeSpreadPct)}>
                      {pct(ccOut.vsRiskFreeSpreadPct, 2, true)}
                    </strong>,
                  ],
                  [
                    'سود در صورت ثبات قیمت پایه',
                    `${irr(ccOut.profitIfFlat)} (${pct(ccOut.returnIfFlatPct, 2, true)})`,
                  ],
                ]}
              />
            ) : (
              <Hint warning>ورودی‌های کاورد کال را با اعداد مثبت و معتبر پر کنید.</Hint>
            )}
          </div>
        </div>
      )}

      {tab === 'relay' && (
        <div className="settings-grid">
          <div className="panel settings-card">
            <div>
              <h2>تنظیم منبع دادهٔ TSETMC</h2>
              <p>
                سایت مدیریت فناوری بورس (cdn.tsetmc.com) آی‌پی‌های خارج از ایران و درخواست مستقیم مرورگر
                (CORS) را محدود می‌کند. اجرای رلهٔ سبک روی سیستم خودتان در ایران این محدودیت را بدون نیاز به
                سرور پولی حل می‌کند.
              </p>
            </div>
            <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`button ${mode === 'relay' ? 'primary' : 'outline'} compact`}
                onClick={() => setMode('relay')}
              >
                رلهٔ محلی / سرور ایران (پیشنهادی)
              </button>
              <button
                type="button"
                className={`button ${mode === 'direct' ? 'primary' : 'outline'} compact`}
                onClick={() => setMode('direct')}
              >
                اتصال مستقیم TSETMC
              </button>
            </div>
            {mode === 'relay' && (
              <Field
                label="نشانی رلهٔ بورس ایران"
                helper="روی کامپیوتر شخصی http://localhost:8787 یا نشانی HTTPS سرور ایرانی شما"
              >
                <input
                  type="url"
                  dir="ltr"
                  value={relayUrl}
                  onChange={e => setRelayUrl(e.target.value)}
                  placeholder={DEFAULT_TSE_RELAY}
                />
              </Field>
            )}
            <div className="actions">
              {mode === 'relay' && (
                <button
                  type="button"
                  className="button outline"
                  disabled={loading}
                  onClick={() => void testRelay()}
                >
                  {loading ? 'در حال دریافت و بررسی…' : 'تست اتصال واقعی TSETMC'}
                </button>
              )}
              <button
                type="button"
                className="button primary"
                disabled={loading}
                onClick={() => void refreshLive()}
              >
                ذخیره و دریافت دادهٔ زنده
              </button>
            </div>
            {(relayStatus === 'ok' || relayStatus === 'partial') && connectionReport && (
              <div className={`row ${relayStatus === 'ok' ? 'positive' : 'negative'} small`} role="status">
                {relayStatus === 'ok' ? <CircleCheck size={16} /> : <TriangleAlert size={16} />}
                {connectionReport}
              </div>
            )}
            {(relayStatus === 'ok' || relayStatus === 'partial') && (
              <Hint warning={relayStatus === 'partial'}>
                زمان بالا زمان دریافت پاسخ و اعتبارسنجی در این دستگاه است؛ TSETMC برای این پاسخ زمان مستقلِ به‌روزرسانی هر مظنه را ارائه نمی‌کند. سفارش آزمایشی فقط وقتی فعال می‌شود که هر دو جریان داده کامل و تازه باشند.
              </Hint>
            )}
            {relayStatus === 'down' && (
              <div className="row negative small" role="alert">
                <TriangleAlert size={16} />
                اتصال واقعی یا دریافت قرارداد معتبر از TSETMC ناموفق بود؛ جزئیات را بالا بررسی کنید.
              </div>
            )}
          </div>

          <div className="panel settings-card">
            <div>
              <h2>اجرای رلهٔ محلی روی کامپیوتر ویندوزی شما (۲ قدم)</h2>
              <p>
                فقط با Node.js اجرا می‌شود، هیچ پکیج اضافه‌ای نمی‌خواهد و هیچ رمز یا کلیدی دریافت نمی‌کند.
              </p>
            </div>
            <ol className="tse-steps">
              <li>
                در پوشهٔ پروژه روی کامپیوتر خودتان ترمینال (`cmd`) را باز کنید و این دستور را بزنید:
                <pre dir="ltr" className="tse-code">
                  node scripts/tse-relay.mjs
                </pre>
              </li>
              <li>
                پس از دیدن پیام <code dir="ltr">listening on http://127.0.0.1:8787</code>، همین صفحه را باز
                کنید و روی دکمهٔ <strong>دریافت دادهٔ زنده TSETMC</strong> بزنید تا کل قراردادهای واقعی بورس و
                فرابورس بارگذاری شود.
              </li>
            </ol>
            <Hint>
              اگر برنامه را روی گوشی باز کرده‌اید، `localhost` به خود گوشی اشاره می‌کند، نه رایانهٔ رله؛ پس این
              نشانی فقط برای همان رایانه است. دسترسی گوشی به رله به یک نشانی میزبانی‌شده و قابل‌دسترسی نیاز دارد.
              در این مرحله هیچ پروژهٔ Supabase یا سرویس ابری‌ای را پیکربندی یا تغییر نمی‌دهیم.
            </Hint>
          </div>
        </div>
      )}
    </div>
  );
}
