import { useMemo, useState } from 'react';
import { FlaskConical, Radar, Sparkles } from '@/shared/components/icons';
import { Empty, Hint, Money, Pairs } from '@/shared/components/ui';
import { analyzeSymbol } from '@/shared/domain/symbol-analysis';
import { computeTechnicals } from '@/shared/domain/technical';
import { analyzeUnderlyingForExpert, rankExpertRecommendations } from '@/shared/domain/options-expert';
import { assets, assetNames, assetSymbols, assetTseCodes } from '@/shared/domain/types';
import type { Asset, Bar } from '@/shared/domain/types';
import { externalSymbolLinks, IRAN_SOURCES } from '@/shared/utils/iran-sources';
import { useApp } from '@/shared/domain/store';
import { fa, price } from '@/shared/utils/format';
import { generateDemoData } from './demoData';
import { StrategyBuilder } from './StrategyBuilder';
import type { BuilderUnderlying } from './StrategyBuilder';

const dash = (n: number | null | undefined) =>
  n === null || n === undefined || !Number.isFinite(n) ? '—' : fa(Math.round(n * 10) / 10);

function Sparkline({ bars }: { bars: Bar[] }) {
  if (bars.length < 2) return <span className="muted small">نمودار در دسترس نیست</span>;
  const sampled = bars.filter((_, i) => i % Math.ceil(bars.length / 48) === 0 || i === bars.length - 1).map(b => b.c);
  const lo = Math.min(...sampled);
  const hi = Math.max(...sampled);
  const up = sampled[sampled.length - 1] >= sampled[0];
  const stroke = up ? '#079977' : '#e14d60';
  const pts = sampled
    .map((v, i) => `${((i / (sampled.length - 1)) * 118 + 1).toFixed(1)},${(33 - ((v - lo) / (hi - lo || 1)) * 28).toFixed(1)}`)
    .join(' ');
  return (
    <svg className="sparkline" viewBox="0 0 120 36" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function BigChart({ bars }: { bars: Bar[] }) {
  const closes = bars.map(b => b.c);
  if (closes.length < 2) return <p className="muted">تاریخچهٔ کافی برای نمودار نیست.</p>;
  const sma50: (number | null)[] = closes.map((_, i) => {
    if (i < 49) return null;
    const slice = closes.slice(i - 49, i + 1);
    return slice.reduce((a, b) => a + b, 0) / 50;
  });
  const lo = Math.min(...closes);
  const hi = Math.max(...closes);
  const W = 720;
  const H = 220;
  const x = (i: number) => (i / (closes.length - 1)) * (W - 16) + 8;
  const y = (v: number) => H - 14 - ((v - lo) / (hi - lo || 1)) * (H - 36);
  const line = closes.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const smaLine = sma50
    .map((v, i) => (v === null ? null : `${i === 49 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`))
    .filter(Boolean)
    .join(' ');
  return (
    <div className="chart-wrap" dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="نمودار قیمت پایانی روزانه">
        <path d={`${line} L${x(closes.length - 1)},${H - 6} L${x(0)},${H - 6} Z`} fill="#078573" opacity="0.10" />
        <path d={line} fill="none" stroke="#078573" strokeWidth="2" strokeLinejoin="round" />
        {smaLine && <path d={smaLine} fill="none" stroke="#b45309" strokeWidth="1.4" strokeDasharray="5 3" />}
        <text x={W - 10} y={16} textAnchor="end" fontSize="12" fill="#64748b">{price(hi)}</text>
        <text x={W - 10} y={H - 6} textAnchor="end" fontSize="12" fill="#64748b">{price(lo)}</text>
      </svg>
      <p className="muted small" dir="rtl">
        خط سبز: قیمت پایانی روزانه {fa(closes.length)} کندل • خط نارنجی نقطه‌چین: SMA50 (در صورت وجود)
      </p>
    </div>
  );
}

interface ExpertRow {
  asset: Asset;
  bars: Bar[];
  spot: number;
  changePct: number | null;
  tech: ReturnType<typeof computeTechnicals>;
  analysis: ReturnType<typeof analyzeSymbol>;
}

export function Expert() {
  const { market } = useApp();
  const [demo, setDemo] = useState(false);
  const [selected, setSelected] = useState<Asset>('FOLD');
  const now = market.now;

  const demoData = useMemo(() => (demo ? generateDemoData(Date.now()) : []), [demo]);

  const rows: ExpertRow[] = useMemo(() => {
    if (demo) {
      return demoData.map(d => ({
        asset: d.asset,
        bars: d.bars,
        spot: d.spot,
        changePct: d.bars.length > 1 ? ((d.bars[d.bars.length - 1].c - d.bars[d.bars.length - 2].c) / d.bars[d.bars.length - 2].c) * 100 : null,
        tech: computeTechnicals(d.bars),
        analysis: analyzeSymbol({ symbolFa: d.symbolFa, companyName: d.nameFa, bars: d.bars, hasOptions: true }),
      }));
    }
    return assets.map(asset => {
      const bars = market.histories[asset] ?? [];
      const tech = computeTechnicals(bars);
      const ticker = market.board.tickers[asset];
      return {
        asset,
        bars,
        spot: ticker?.price || tech?.lastClose || 0,
        changePct: ticker?.change ?? null,
        tech,
        analysis: analyzeSymbol({
          symbolFa: assetSymbols[asset],
          companyName: assetNames[asset],
          bars,
          hasOptions: market.board.contracts.some(c => c.asset === asset),
          now,
        }),
      };
    });
  }, [demo, demoData, market.histories, market.board, now]);

  const builderUnderlyings: BuilderUnderlying[] = useMemo(() => {
    if (demo) {
      return demoData.map(d => ({ symbolFa: d.symbolFa, spot: d.spot, contracts: d.contracts }));
    }
    const bySymbol = new Map<string, BuilderUnderlying>();
    for (const c of market.rawContracts) {
      const cur = bySymbol.get(c.underlyingSymbol);
      if (cur) cur.contracts.push(c);
      else bySymbol.set(c.underlyingSymbol, { symbolFa: c.underlyingSymbol, spot: c.underlyingPrice, contracts: [c] });
    }
    for (const u of bySymbol.values()) {
      const asset = assets.find(a => assetSymbols[a] === u.symbolFa);
      if (asset) u.spot = market.board.tickers[asset]?.price || u.spot;
    }
    return [...bySymbol.values()];
  }, [demo, demoData, market.rawContracts, market.board.tickers]);

  const topOptions = useMemo(() => {
    const reports = builderUnderlyings.map(u => {
      const asset = assets.find(a => assetSymbols[a] === u.symbolFa);
      const row = asset ? rows.find(r => r.asset === asset) : undefined;
      return analyzeUnderlyingForExpert({
        underlyingSymbol: u.symbolFa,
        spot: u.spot,
        contracts: u.contracts,
        bars: row?.bars ?? [],
        analysis: row?.analysis ?? null,
        options: { now },
      });
    });
    return rankExpertRecommendations(reports, 6);
  }, [builderUnderlyings, rows, now]);

  const sel = rows.find(r => r.asset === selected) ?? rows[0];
  const verdictTag = (v: string) =>
    v === 'خرید' ? 'tag ok' : v === 'خرید مشروط' ? 'tag ok' : v === 'خنثی' ? 'tag warn' : v === 'اجتناب' ? 'tag bad' : 'tag warn';

  return (
    <div className="stack">
      <section className="panel">
        <div className="section-head">
          <div>
            <h2>دیده‌بان کارشناس — نمادهای پایهٔ آپشن</h2>
            <p>کارت هر نماد: روند قیمت، امتیاز تحلیل، RSI و نوسان • برای جزئیات روی کارت کلیک کنید</p>
          </div>
          <button
            type="button"
            className={`button compact ${demo ? 'primary' : 'outline'}`}
            aria-pressed={demo}
            onClick={() => setDemo(d => !d)}
          >
            <FlaskConical size={16} />
            {demo ? 'داده نمایشی روشن است' : 'داده نمایشی (تست رابط کاربری)'}
          </button>
        </div>
        {demo && (
          <div className="demo-banner" role="status">
            حالت نمایشی فعال است؛ همهٔ قیمت‌ها، کندل‌ها و قراردادها ساختگی و برچسب‌خورده‌اند و برای معامله قابل استفاده نیستند. برای دادهٔ واقعی رله را وصل کنید یا ربات محلی را اجرا کنید.
          </div>
        )}
        {!demo && !market.live && (
          <Hint warning>
            بازار زنده در مرورگر وصل نیست؛ کارت‌ها خالی می‌مانند تا دادهٔ واقعی برسد. رلهٔ ایران: <bdi dir="ltr">npm run tse:relay</bdi> — یا روی سیستم خودتان پروندهٔ کامل بسازید: <bdi dir="ltr">npm run bot -- dossier فولاد</bdi>
          </Hint>
        )}
        <div className="symbol-grid">
          {[...rows]
            .sort((a, b) => (b.analysis.score ?? -1) - (a.analysis.score ?? -1))
            .map(row => {
              const score = row.analysis.score;
              const fillClass = score === null ? '' : score >= 58 ? '' : score >= 40 ? ' mid' : ' low';
              return (
                <button
                  key={row.asset}
                  type="button"
                  className={`symbol-card ${sel?.asset === row.asset ? 'selected' : ''}`}
                  aria-pressed={sel?.asset === row.asset}
                  onClick={() => setSelected(row.asset)}
                >
                  <span className="card-top">
                    <span>
                      <span className="card-sym">{assetSymbols[row.asset]}</span>{' '}
                      <span className="card-name">{assetNames[row.asset]}</span>
                    </span>
                    <span className={row.changePct !== null && row.changePct < 0 ? 'negative' : 'positive'}>
                      {row.changePct === null ? '—' : `${dash(row.changePct)}٪`}
                    </span>
                  </span>
                  <Sparkline bars={row.bars} />
                  <span className="card-price">{row.spot > 0 ? <><bdi>{price(row.spot)}</bdi> <span className="muted small">ریال</span></> : '—'}</span>
                  <span className="score-track" aria-hidden="true">
                    <span className={`score-fill${fillClass}`} style={{ width: `${score ?? 0}%`, display: 'block' }} />
                  </span>
                  <span className="card-stats">
                    <span>امتیاز: <b>{score === null ? 'داده ناکافی' : fa(score)}</b></span>
                    <span className={verdictTag(row.analysis.verdict)}>{row.analysis.verdict}</span>
                    <span>RSI {dash(row.tech?.rsi14)}</span>
                    <span>روند {row.analysis.trendFa}</span>
                  </span>
                </button>
              );
            })}
        </div>
      </section>

      {sel && (
        <section className="panel stack">
          <div className="section-head">
            <div>
              <h2>
                {assetSymbols[sel.asset]} — جزئیات نماد
                {demo ? ' (نمایشی)' : ''}
              </h2>
              <p>{assetNames[sel.asset]} • امتیاز تحلیل: {sel.analysis.score === null ? 'داده ناکافی (تاریخچهٔ مرورگر کوتاه است)' : `${fa(sel.analysis.score)} از ۱۰۰`} • حکم: {sel.analysis.verdict}</p>
            </div>
            <span className="paper-tag">
              <Sparkles size={15} />
              {sel.analysis.trendFa}
            </span>
          </div>
          <BigChart bars={sel.bars} />
          {sel.tech && (
            <Pairs
              items={[
                ['آخرین قیمت پایانی', `${price(sel.tech.lastClose)} ریال`],
                ['SMA20 / SMA50 / SMA200', `${price(sel.tech.sma20)} / ${price(sel.tech.sma50)} / ${price(sel.tech.sma200)}`],
                ['RSI14', dash(sel.tech.rsi14)],
                ['MACD هیستوگرام', dash(sel.tech.macd?.histogram)],
                ['نوسان تاریخی HV20 / HV60', `${dash(sel.tech.hv20Pct)}٪ / ${dash(sel.tech.hv60Pct)}٪`],
                ['بازده ۱ / ۳ / ۶ / ۱۲ ماهه٪', `${dash(sel.tech.returns.d21)} / ${dash(sel.tech.returns.d63)} / ${dash(sel.tech.returns.d126)} / ${dash(sel.tech.returns.d252)}`],
                ['فاصله از سقف سالانه / حداکثر افت٪', `${dash(sel.tech.from52wHighPct)} / ${dash(sel.tech.maxDrawdown250Pct)}`],
                ['حمایت‌ها', sel.tech.supports.map(s => `${price(s.price)} (${fa(s.touches)})`).join('، ') || '—'],
                ['مقاومت‌ها', sel.tech.resistances.map(s => `${price(s.price)} (${fa(s.touches)})`).join('، ') || '—'],
              ]}
            />
          )}
          {sel.analysis.score !== null && (
            <div className="stack">
              <h3>ریز امتیاز تحلیل</h3>
              {sel.analysis.factors.map(f => (
                <div className="factor-row" key={f.key}>
                  <span>{f.labelFa}</span>
                  <span className="factor-track">
                    <span className="factor-fill" style={{ width: `${Math.round((f.points / Math.max(1, f.maxPoints)) * 100)}%`, display: 'block' }} />
                  </span>
                  <span><b>{fa(f.points)}</b>/{fa(f.maxPoints)}</span>
                </div>
              ))}
              <p className="muted small">
                {sel.analysis.catalystsFa.map(c => `✅ ${c}`).join(' • ') || 'محرک مثبت ثبت نشده است.'}
                {' • '}
                {sel.analysis.risksFa.map(r => `⚠️ ${r}`).join(' • ') || 'ریسک ثبت‌شده‌ای نیست.'}
              </p>
            </div>
          )}
          <div className="chip-row">
            {externalSymbolLinks(assetSymbols[sel.asset], assetTseCodes[sel.asset]).map(l => (
              <a key={l.url + l.titleFa} className="chip-link" href={l.url} target="_blank" rel="noreferrer">
                {l.titleFa} <span className="muted small">({l.noteFa})</span>
              </a>
            ))}
          </div>
        </section>
      )}

      <section className="panel stack">
        <div className="section-head">
          <div>
            <h2>استراتژی‌ساز آپشن</h2>
            <p>۲۸ قالب آماده با نمودار Payoff تعاملی، از آپشن‌ویو و پلتفرم‌های ساخت استراتژی الهام گرفته شده است</p>
          </div>
        </div>
        <StrategyBuilder underlyings={builderUnderlyings} demo={demo} />
      </section>

      <section className="panel stack">
        <div className="section-head">
          <div>
            <h2>برترین پیشنهادهای کارشناس آپشن</h2>
            <p>رتبه‌بندی خودکار بین همهٔ پایه‌ها بر اساس روند، IV/HV، نقدشوندگی و سررسید</p>
          </div>
        </div>
        {!topOptions.length ? (
          <Empty icon={Radar} title="پیشنهادی ساخته نشد" desc="زنجیرهٔ نقدشونده‌ای از فیلترها رد نشد. در حالت نمایشی یا با اتصال زنده دوباره تلاش کنید." />
        ) : (
          topOptions.map(r => (
            <section className="panel stack" key={`${r.id}-${r.underlyingSymbol}-${r.legs.map(l => l.symbol).join('+')}`}>
              <div className="section-head">
                <div>
                  <h3>
                    {r.underlyingSymbol} — {r.titleFa}
                  </h3>
                  <p>
                    جهت: {r.directionFa} • پایه: <Money value={r.spot} /> ریال
                  </p>
                </div>
                <span className="tag ok">{fa(r.score)}</span>
              </div>
              <p>
                {r.legs
                  .map(l => `${l.qty > 1 ? `${fa(l.qty)}× ` : ''}${l.side === 'buy' ? 'خرید' : 'فروش'} ${l.kind === 'call' ? 'کال' : 'پوت'} ${l.symbol} — استرایک ${price(l.strike)}، ${fa(l.daysToExpiry)} روز، ${price(l.executablePrice)} ریال`)
                  .join(' + ')}
              </p>
              <Pairs
                items={[
                  ['خالص پرداختی هر قرارداد', `${price(r.netDebitPerContract)} ریال${r.netDebitPerContract < 0 ? ' (دریافتی)' : ''}`],
                  ['حداکثر سود / زیان سررسید*', `${price(r.maxProfitPerContract)} / ${price(r.maxLossPerContract)} ریال`],
                  ['نقاط سربه‌سر', r.breakevens.map(b => price(b)).join('، ') || '—'],
                  ...(r.marginPerContract !== null
                    ? [['وجه تضمین هر قرارداد', `${price(r.marginPerContract)} ریال`] as [string, string]]
                    : []),
                ]}
              />
              <ul>
                {r.reasonsFa.map(x => (
                  <li key={x}>✅ {x}</li>
                ))}
                {r.risksFa.map(x => (
                  <li key={x}>⚠️ {x}</li>
                ))}
              </ul>
            </section>
          ))
        )}
        <Hint>* در بازهٔ بررسی قیمت پایانی (۰ تا ۳ برابر پایه)؛ قبل از تصمیم، نقدشوندگی و وجه تضمین را در پنل بررسی کنید.</Hint>
      </section>

      <section className="panel stack">
        <div className="section-head">
          <div>
            <h2>منابع متصل بورس ایران</h2>
            <p>داده از TSETMC و کدال خوانده می‌شود؛ بقیه لینک رسمی برای بررسی تکمیلی‌اند</p>
          </div>
        </div>
        <div className="chip-row">
          {IRAN_SOURCES.map(s => (
            <a key={s.id} className="chip-link" href={s.baseUrl} target="_blank" rel="noreferrer">
              {s.nameFa} <span className={`tag ${s.access === 'api' ? 'ok' : 'warn'}`}>{s.access === 'api' ? 'API' : 'پورتال'}</span>
            </a>
          ))}
        </div>
        <p className="muted small">
          ربات محلی روی سیستم شما پروندهٔ کامل چندساله و کدال را می‌سازد: <bdi dir="ltr">npm run bot -- dossier فولاد</bdi> •{' '}
          <bdi dir="ltr">npm run bot -- options</bdi> • راهنما: BOT-README-fa.md
        </p>
      </section>
    </div>
  );
}
