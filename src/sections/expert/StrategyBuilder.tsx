import { useEffect, useMemo, useState } from 'react';
import type { MouseEvent } from 'react';
import { Sparkles } from '@/shared/components/icons';
import { Empty, Hint, Pairs } from '@/shared/components/ui';
import {
  STRATEGY_BUILDER_TEMPLATES,
  buildBuilderStrategy,
  builderBiasFa,
  expiryBuckets,
  templateMiniPayoff,
} from '@/shared/domain/strategy-builder';
import type { BuilderBias, BuilderSummary } from '@/shared/domain/strategy-builder';
import type { TseOptionContract } from '@/shared/domain/tse';
import { fa, price } from '@/shared/utils/format';

export interface BuilderUnderlying {
  symbolFa: string;
  spot: number;
  contracts: TseOptionContract[];
}

const W = 640;
const H = 290;
const PAD = { l: 10, r: 10, t: 16, b: 26 };

function MiniPayoff({ values }: { values: number[] }) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const pts = values
    .map((v, i) => `${((i / (values.length - 1)) * 94 + 1).toFixed(1)},${(30 - ((v - min) / range) * 26).toFixed(1)}`)
    .join(' ');
  const zeroY = 30 - ((0 - min) / range) * 26;
  return (
    <svg className="mini-payoff" viewBox="0 0 96 34" preserveAspectRatio="none" aria-hidden="true">
      <line x1="1" x2="95" y1={zeroY} y2={zeroY} stroke="#cbd5e1" strokeWidth="0.7" strokeDasharray="3 2" />
      <polyline points={pts} fill="none" stroke="#078573" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function PayoffChart({ summary, lots }: { summary: BuilderSummary; lots: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const points = summary.payoffPoints;
  const maxPrice = points[points.length - 1]?.price || 1;
  const pnls = points.map(p => p.pnlPerContract * lots);
  const minPnl = Math.min(0, ...pnls);
  const maxPnl = Math.max(0, ...pnls);
  const range = maxPnl - minPnl || 1;
  const x = (price: number) => PAD.l + (price / maxPrice) * (W - PAD.l - PAD.r);
  const y = (pnl: number) => PAD.t + (1 - (pnl - minPnl) / range) * (H - PAD.t - PAD.b);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.price).toFixed(1)},${y(p.pnlPerContract * lots).toFixed(1)}`).join(' ');
  const hoverPoint = hover !== null ? points[hover] : null;

  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    const idx = Math.max(0, Math.min(points.length - 1, Math.round(ratio * (points.length - 1))));
    setHover(idx);
  };

  return (
    <div className="payoff-wrap" dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label="نمودار سود و زیان استراتژی در سررسید">
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} stroke="#94a3b8" strokeWidth="1" strokeDasharray="5 4" />
        <line x1={x(summary.spot)} x2={x(summary.spot)} y1={PAD.t} y2={H - PAD.b} stroke="#0f766e" strokeWidth="1.4" strokeDasharray="4 3" />
        <path d={path} fill="none" stroke="#078573" strokeWidth="2.4" strokeLinejoin="round" />
        {summary.breakevens.map(b => (
          <circle key={b} cx={x(b)} cy={y(0)} r="4.5" fill="#fffbeb" stroke="#b45309" strokeWidth="2" />
        ))}
        {hoverPoint && (
          <>
            <line x1={x(hoverPoint.price)} x2={x(hoverPoint.price)} y1={PAD.t} y2={H - PAD.b} stroke="#334155" strokeWidth="1" />
            <circle cx={x(hoverPoint.price)} cy={y(hoverPoint.pnlPerContract * lots)} r="5" fill="#0f766e" stroke="#fff" strokeWidth="1.6" />
          </>
        )}
        <text x={PAD.l} y={H - 8} fontSize="11" fill="#64748b">{price(points[0]?.price ?? 0)}</text>
        <text x={W - PAD.r} y={H - 8} fontSize="11" fill="#64748b" textAnchor="end">{price(maxPrice)}</text>
        <text x={W - PAD.r - 2} y={y(maxPnl) + 4} fontSize="11" fill="#079977" textAnchor="end">+{price(maxPnl)}</text>
        <text x={W - PAD.r - 2} y={y(minPnl) + 12} fontSize="11" fill="#e14d60" textAnchor="end">{price(minPnl)}</text>
        <text x={x(summary.spot) + 4} y={PAD.t + 10} fontSize="11" fill="#0f766e">spot {price(summary.spot)}</text>
      </svg>
      <div className="small" style={{ textAlign: 'right' }} dir="rtl">
        {hoverPoint ? (
          <>
            قیمت پایه: <bdi>{price(hoverPoint.price)} ریال</bdi> • سود/زیان ({fa(lots)} قرارداد):{' '}
            <b className={hoverPoint.pnlPerContract >= 0 ? 'positive' : 'negative'}>
              <bdi>{price(hoverPoint.pnlPerContract * lots)} ریال</bdi>
            </b>
          </>
        ) : (
          <>نشانگر را روی نمودار حرکت دهید تا سود/زیان در هر قیمت پایه را ببینید. خط‌چین عمودی = قیمت فعلی پایه؛ دایره‌های نارنجی = نقاط سربه‌سر.</>
        )}
      </div>
    </div>
  );
}

export function StrategyBuilder({ underlyings, demo }: { underlyings: BuilderUnderlying[]; demo: boolean }) {
  const [bias, setBias] = useState<BuilderBias | 'all'>('all');
  const [query, setQuery] = useState('');
  const [templateId, setTemplateId] = useState('bull-call-spread');
  const [underlyingSymbol, setUnderlyingSymbol] = useState(underlyings[0]?.symbolFa ?? '');
  const [expiryKey, setExpiryKey] = useState('auto');
  const [anchor, setAnchor] = useState('auto');
  const [lots, setLots] = useState(1);

  // Keep selections valid when the underlying/demo data changes.
  useEffect(() => {
    if (!underlyings.some(u => u.symbolFa === underlyingSymbol)) {
      setUnderlyingSymbol(underlyings[0]?.symbolFa ?? '');
    }
  }, [underlyings, underlyingSymbol]);
  useEffect(() => {
    setExpiryKey('auto');
    setAnchor('auto');
  }, [underlyingSymbol, templateId]);

  const current = underlyings.find(u => u.symbolFa === underlyingSymbol) ?? underlyings[0];
  const buckets = useMemo(() => (current ? expiryBuckets(current.contracts) : []), [current]);
  const strikes = useMemo(() => {
    if (!current) return [];
    const key = expiryKey === 'auto' ? undefined : expiryKey;
    const pool = current.contracts.filter(c => !key || (c.expiryDate || `d${c.daysToExpiry}`) === key);
    return [...new Set(pool.map(c => c.strike))].sort((a, b) => a - b);
  }, [current, expiryKey]);

  const result = useMemo(() => {
    if (!current) return null;
    return buildBuilderStrategy(current.contracts, templateId, {
      spot: current.spot,
      expiryKey: expiryKey === 'auto' ? undefined : expiryKey,
      anchorStrike: anchor === 'auto' ? undefined : Number(anchor),
      lots,
      now: Date.now(),
    });
  }, [current, templateId, expiryKey, anchor, lots]);

  const summary = result?.ok ? result.summary : null;
  const template = STRATEGY_BUILDER_TEMPLATES.find(t => t.id === templateId);

  const filtered = STRATEGY_BUILDER_TEMPLATES.filter(t => {
    if (bias !== 'all' && t.bias !== bias) return false;
    const q = query.trim();
    return !q || t.titleFa.includes(q) || t.englishName.toLowerCase().includes(q.toLowerCase());
  });
  const counts = (['bullish', 'bearish', 'neutral', 'volatility'] as BuilderBias[]).map(b => ({
    bias: b,
    count: STRATEGY_BUILDER_TEMPLATES.filter(t => t.bias === b).length,
  }));

  const exportJson = () => {
    if (!summary || typeof document === 'undefined') return;
    const blob = new Blob([JSON.stringify(summary, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `strategy-${summary.templateId}-${summary.underlyingSymbol}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!underlyings.length) {
    return (
      <Empty
        icon={Sparkles}
        title="زنجیره‌ای برای استراتژی‌ساز نیست"
        desc="وقتی بازار زنده وصل شود قالب‌ها روی زنجیرهٔ واقعی اجرا می‌شوند؛ یا حالت دادهٔ نمایشی را از بالای صفحه روشن کنید تا همه قالب‌ها را همین حالا امتحان کنید."
      />
    );
  }

  return (
    <div className="stack">
      <div className="filters" style={{ alignItems: 'center' }}>
        <div className="dir-tabs" role="tablist" aria-label="جهت بازار">
          <button type="button" className={`dir-tab ${bias === 'all' ? 'active' : ''}`} onClick={() => setBias('all')}>
            همه ({fa(STRATEGY_BUILDER_TEMPLATES.length)})
          </button>
          {counts.map(({ bias: b, count }) => (
            <button
              key={b}
              type="button"
              className={`dir-tab ${bias === b ? 'active' : ''}`}
              aria-pressed={bias === b}
              onClick={() => setBias(b)}
            >
              <span className={`bias-${b}`}>{builderBiasFa[b]}</span> ({fa(count)})
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="جستجوی استراتژی… مثلاً کندور"
          aria-label="جستجوی استراتژی"
          style={{ maxWidth: 260 }}
        />
      </div>

      <div className="template-grid" role="listbox" aria-label="قالب‌های استراتژی">
        {filtered.map(t => (
          <button
            key={t.id}
            type="button"
            className={`template-card ${t.id === templateId ? 'selected' : ''}`}
            aria-pressed={t.id === templateId}
            onClick={() => setTemplateId(t.id)}
          >
            <MiniPayoff values={templateMiniPayoff(t)} />
            <span className="t-title">{t.titleFa}</span>
            <span className="t-en">{t.englishName}</span>
            <span className={`t-risk bias-${t.bias}`}>{builderBiasFa[t.bias]}</span>
            <span className="t-risk">{t.riskFa}</span>
          </button>
        ))}
        {!filtered.length && <p className="muted">قالبی با این جستجو پیدا نشد.</p>}
      </div>

      {template && (
        <Hint>
          <b>{template.titleFa}</b> ({template.englishName}) — {template.descFa} ریسک: {template.riskFa}
          {demo ? ' • دادهٔ نمایشی' : ''}
        </Hint>
      )}
      {result && !result.ok && <Hint warning>{result.errorFa}</Hint>}

      <div className="builder-main">
        <section className="panel stack builder-config">
          <h3>پیکربندی استراتژی</h3>
          <label className="field">
            <span>دارایی پایه</span>
            <select value={current?.symbolFa ?? ''} onChange={e => setUnderlyingSymbol(e.target.value)} aria-label="دارایی پایه">
              {underlyings.map(u => (
                <option key={u.symbolFa} value={u.symbolFa}>
                  {u.symbolFa}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>سررسید نزدیک</span>
            <select value={expiryKey} onChange={e => setExpiryKey(e.target.value)} aria-label="سررسید نزدیک">
              <option value="auto">خودکار (نزدیک‌ترین به ۳۰ روز)</option>
              {buckets.map(b => (
                <option key={b.key} value={b.key}>
                  {b.expiryDate || b.key} — {fa(b.daysToExpiry)} روز
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>استرایک مرجع (ATM)</span>
            <select value={anchor} onChange={e => setAnchor(e.target.value)} aria-label="استرایک مرجع">
              <option value="auto">خودکار (نزدیک‌ترین به قیمت پایه)</option>
              {strikes.map(s => (
                <option key={s} value={s}>
                  {price(s)} ریال
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>تعداد قرارداد (لات)</span>
            <input
              type="number"
              min={1}
              max={10000}
              value={lots}
              onChange={e => setLots(Math.max(1, Math.min(10000, Number(e.target.value) || 1)))}
              aria-label="تعداد قرارداد"
            />
          </label>

          {summary && (
            <>
              <h3>پاهای استراتژی</h3>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>اقدام</th>
                      <th>قرارداد</th>
                      <th>استرایک</th>
                      <th>روز</th>
                      <th>قیمت قابل‌اجرا</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.legs.map((l, i) => (
                      <tr key={i}>
                        <td className={l.side === 'buy' ? 'leg-buy' : 'leg-sell'}>
                          {l.qty > 1 ? `${fa(l.qty)}× ` : ''}
                          {l.side === 'buy' ? 'خرید' : 'فروش'} {l.kind === 'call' ? 'کال' : l.kind === 'put' ? 'پوت' : 'پایه'}
                        </td>
                        <td><bdi>{l.symbol}</bdi></td>
                        <td>{l.kind === 'underlying' ? '—' : price(l.strike)}</td>
                        <td>{fa(l.daysToExpiry)}</td>
                        <td>{price(l.executablePrice)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="actions">
                <button type="button" className="button outline compact" onClick={exportJson}>
                  خروجی JSON استراتژی
                </button>
              </div>
            </>
          )}
        </section>

        <div className="stack">
          {summary ? (
            <>
              <PayoffChart summary={summary} lots={lots} />
              <section className="panel">
                <Pairs
                  items={[
                    [
                      'خالص پرداختی / دریافتی (کل)',
                      <bdi key="debit">
                        {price(summary.netDebitPerContract * lots)} ریال
                        {summary.netDebitPerContract < 0 ? ' دریافتی خالص' : summary.netDebitPerContract > 0 ? ' پرداختی خالص' : ' صفر'}
                      </bdi>,
                    ],
                    [
                      'حداکثر سود در سررسید',
                      `${summary.profitUnlimited ? 'نامحدود (در بازه بررسی صعودی)' : `${price(summary.maxProfitPerContract * lots)} ریال`}`,
                    ],
                    [
                      'حداکثر زیان در سررسید',
                      `${summary.lossUnlimited ? 'نامحدود (در بازه بررسی نزولی)' : `${price(summary.maxLossPerContract * lots)} ریال`}`,
                    ],
                    ['نقاط سربه‌سر', summary.breakevens.map(b => `${price(b)} ریال`).join(' • ') || '—'],
                    ['وجه تضمین برآوردی (کل)', `${price(summary.marginPerContract * lots)} ریال`],
                    ['احتمال سود (تقریبی)', summary.popPct === null ? 'برای دوسرسیده محاسبه نمی‌شود' : `${fa(summary.popPct)}٪`],
                    [
                      'نسبت سود به زیان',
                      summary.maxLossPerContract < 0 && !summary.lossUnlimited
                        ? fa(Math.round((summary.maxProfitPerContract / Math.abs(summary.maxLossPerContract)) * 100) / 100)
                        : '—',
                    ],
                    [
                      'یونانی خالص (هر سهم)',
                      `Δ ${fa(Math.round(summary.netDeltaPerShare * 100) / 100)} • Θ ${price(summary.netThetaPerShare)} • Vega ${price(summary.netVegaPerShare)}`,
                    ],
                  ]}
                />
                <p className="muted small" style={{ marginTop: 8 }}>
                  مبنا: {summary.payoffBasisFa}. کارمزد خروج، لغزش و امکان اجرای هم‌زمان پاها در سود/زیان سررسید لحاظ نشده است.
                </p>
              </section>
            </>
          ) : (
            <Empty icon={Sparkles} title="استراتژی ساخته نشد" desc="با انتخاب قالب، پایه و قیمت اعمال، پاهای نقدشونده خودکار چیده می‌شوند؛ اگر پایی نقدشونده نباشد پیام خطا کنار قالب‌ها نمایش داده می‌شود." />
          )}
        </div>
      </div>
    </div>
  );
}
