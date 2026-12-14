import { useMemo, useState } from 'react';
import { Compass, Radar, Search, ShieldCheck } from '@/shared/components/icons';
import { Empty, Hint, Kind, Money, NavLink, NumberField, Pairs } from '@/shared/components/ui';
import { useApp } from '@/shared/domain/store';
import { portfolio } from '@/shared/domain/calc';
import { entryEstimate, entryRisk } from '@/shared/domain/risk';
import { analyzeTseOption, defaultTsePricing } from '@/shared/domain/tse';
import { optionExpiryPnl, rankOptionOpportunities } from '@/shared/domain/opportunities';
import type { OptionOpportunity } from '@/shared/domain/opportunities';
import type { OptionKind } from '@/shared/domain/types';
import { fa, jDate, normalDigits, num, parseNumber, shortSymbol } from '@/shared/utils/format';
import { TradeDialog } from './TradeDialog';

const chartWidth = 720;
const chartHeight = 280;
const expiryLabel = (date: string, days: number) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) ? jDate(Date.parse(`${date}T09:00:00Z`)) : `${fa(days)} روز`;

function PayoffGraph({
  opportunity,
  lots,
  feePct,
  spot,
}: {
  opportunity: OptionOpportunity;
  lots: number;
  feePct: number;
  spot: number;
}) {
  const c = opportunity.contract;
  const maxPrice = Math.min(
    1e14,
    Math.max(spot * 1.55, c.strike * 1.45, (opportunity.breakEven ?? 0) * 1.2, 1),
  );
  const points = Array.from({ length: 61 }, (_, i) => {
    const underlying = (maxPrice * i) / 60;
    return { underlying, pnl: optionExpiryPnl(c, c.ask ?? 0, lots, feePct, underlying) };
  });
  const values = points.map(point => point.pnl);
  const low = Math.min(...values, 0);
  const high = Math.max(...values, 0);
  const span = Math.max(high - low, 1);
  const yMin = low - span * 0.12;
  const yMax = high + span * 0.12;
  const left = 78;
  const right = chartWidth - 18;
  const top = 18;
  const bottom = chartHeight - 40;
  const x = (value: number) => left + (value / maxPrice) * (right - left);
  const y = (value: number) => top + ((yMax - value) / (yMax - yMin)) * (bottom - top);
  const segments = points.slice(1).map((point, i) => ({
    key: i,
    d: `M${x(points[i].underlying).toFixed(1)},${y(points[i].pnl).toFixed(1)} L${x(point.underlying).toFixed(1)},${y(point.pnl).toFixed(1)}`,
    color: (points[i].pnl + point.pnl) / 2 >= 0 ? '#079c83' : '#e05262',
  }));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(fraction => yMin + (yMax - yMin) * fraction);
  return (
    <div className="opportunity-chart" dir="ltr">
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        role="img"
        aria-label={`نمودار برآورد سود و زیان اختیار ${shortSymbol(c.symbol)} در سررسید`}
        preserveAspectRatio="none"
      >
        {ticks.map((tick, i) => (
          <g key={i}>
            <line
              x1={left}
              x2={right}
              y1={y(tick)}
              y2={y(tick)}
              stroke={Math.abs(tick) < span * 0.001 ? '#82919f' : '#e6ebef'}
              strokeDasharray={Math.abs(tick) < span * 0.001 ? undefined : '4 5'}
            />
            <text x={left - 9} y={y(tick) + 4} textAnchor="end" className="opportunity-axis">
              {fa(num(tick, 0))}
            </text>
          </g>
        ))}
        {opportunity.breakEven !== null && opportunity.breakEven <= maxPrice && (
          <g>
            <line x1={x(opportunity.breakEven)} x2={x(opportunity.breakEven)} y1={top} y2={bottom} stroke="#f0a33b" strokeDasharray="4 4" />
            <text x={x(opportunity.breakEven)} y={bottom + 17} textAnchor="middle" className="opportunity-marker">
              سربه‌سر
            </text>
          </g>
        )}
        {spot > 0 && spot <= maxPrice && (
          <g>
            <line x1={x(spot)} x2={x(spot)} y1={top} y2={bottom} stroke="#64748b" strokeDasharray="2 4" />
            <text x={x(spot)} y={top + 12} textAnchor="middle" className="opportunity-marker">
              اکنون
            </text>
          </g>
        )}
        {segments.map(segment => (
          <path
            key={segment.key}
            d={segment.d}
            fill="none"
            stroke={segment.color}
            strokeWidth="3"
            strokeLinecap="round"
          />
        ))}
        <text x={left} y={chartHeight - 10} textAnchor="start" className="opportunity-axis">
          ۰
        </text>
        <text x={right} y={chartHeight - 10} textAnchor="end" className="opportunity-axis">
          {fa(num(maxPrice, 0))} قیمت پایه
        </text>
      </svg>
    </div>
  );
}

function quoteScoreLabel(score: number) {
  if (score >= 75) return 'کیفیت مظنه خوب';
  if (score >= 50) return 'کیفیت مظنه متوسط';
  return 'کیفیت مظنه پایین';
}

export function OpportunityFinder() {
  const { market, data, canEdit } = useApp();
  const [kind, setKind] = useState<OptionKind | 'all'>('all');
  const [search, setSearch] = useState('');
  const [selectedSymbol, setSelectedSymbol] = useState('');
  const [lotsText, setLotsText] = useState('1');
  const [page, setPage] = useState(1);
  const [activeTrade, setActiveTrade] = useState<OptionOpportunity | null>(null);
  const lots = parseNumber(lotsText);
  const available = portfolio(data, market.board, market.now).available;
  const maxBudget = Math.max(0, Math.min(data.risk.maxTrade, available));
  const ranked = useMemo(
    () => rankOptionOpportunities(market.rawContracts, kind, market.now, data.feePct, maxBudget),
    [market.rawContracts, kind, market.now, data.feePct, maxBudget],
  );
  const rankBySymbol = useMemo(() => new Map(ranked.map((item, i) => [item.contract.symbol, { item, rank: i + 1 }])) , [ranked]);
  const query = normalDigits(search).toLowerCase();
  const rawRows = useMemo(() => {
    const matches = market.rawContracts.filter(contract => {
      const symbol = normalDigits(contract.symbol).toLowerCase();
      const underlying = normalDigits(contract.underlyingSymbol).toLowerCase();
      return (
        (kind === 'all' || contract.kind === kind) &&
        (!query || symbol.includes(query) || underlying.includes(query))
      );
    });
    return matches.sort((a, b) => {
      const aRank = rankBySymbol.get(a.symbol)?.rank ?? Number.MAX_SAFE_INTEGER;
      const bRank = rankBySymbol.get(b.symbol)?.rank ?? Number.MAX_SAFE_INTEGER;
      return aRank - bRank || a.underlyingSymbol.localeCompare(b.underlyingSymbol) || a.strike - b.strike;
    });
  }, [market.rawContracts, kind, query, rankBySymbol]);
  const selectedRanked = ranked.find(item => item.contract.symbol === selectedSymbol) ?? ranked[0] ?? null;
  const selected = selectedRanked?.contract ?? null;
  const mapped = selected ? market.board.contracts.find(item => item.symbol === selected.symbol) : undefined;
  const spot = selected?.underlyingPrice ?? 0;
  const estimateContract = selectedRanked
    ? mapped ?? {
        lot: selectedRanked.contract.contractSize,
        lotVerified: selectedRanked.contract.contractSizeVerified,
        strike: selectedRanked.contract.strike,
        kind: selectedRanked.contract.kind,
      }
    : null;
  const estimate =
    estimateContract && Number.isSafeInteger(lots)
      ? entryEstimate(data, estimateContract, lots, selectedRanked?.contract.ask ?? 0)
      : null;
  const tradeReason = !market.live
    ? market.error ?? 'دادهٔ زنده در دسترس نیست.'
    : !selectedRanked
      ? 'ابتدا یک مظنهٔ معتبر انتخاب کنید.'
      : !mapped
        ? 'این نماد در حال حاضر فقط برای تحلیل نمایش داده می‌شود و در موتور آزمایشی پشتیبانی نمی‌شود.'
        : !canEdit
          ? 'این حساب فقط امکان مشاهده دارد.'
          : entryRisk(
              data,
              market.board,
              mapped,
              lots,
              selectedRanked.contract.ask ?? 0,
              selectedRanked.contract.bid ?? 0,
              market.now,
            );
  const pageCount = Math.max(1, Math.ceil(rawRows.length / 12));
  const visibleRows = rawRows.slice((Math.min(page, pageCount) - 1) * 12, Math.min(page, pageCount) * 12);
  const top = ranked[0] ?? null;
  const topIv = top ? analyzeTseOption(top.contract, defaultTsePricing).ivPct : null;

  return (
    <div className="opportunity-page stack">
      <section className="panel opportunity-hero">
        <div className="opportunity-hero-copy">
          <span className="eyebrow"><Compass size={16} /> راهنمای انتخاب قرارداد</span>
          <h1>فرصت‌های اختیار معامله</h1>
          <p>
            همهٔ قراردادهای دریافتی را ببینید؛ ربات مظنه‌های قابل‌بررسی را بر پایهٔ اسپرد، عمق و فعالیت بازار مرتب می‌کند.
            این رتبه‌بندی پیش‌بینی سود یا توصیهٔ شخصی نیست.
          </p>
        </div>
        <div className={`opportunity-feed-tag ${market.live ? 'is-live' : ''}`}>
          <span className="pulse-dot" />
          {market.live ? 'دادهٔ زنده' : 'دادهٔ زنده قطع است'}
        </div>
        <div className="opportunity-hero-stats">
          <div><span>قرارداد دریافتی</span><strong>{fa(market.rawContracts.length)}</strong></div>
          <div><span>مظنهٔ قابل‌رتبه‌بندی</span><strong>{fa(ranked.length)}</strong></div>
          <div><span>ریسک هر معامله</span><strong>محدود به وجه خرید</strong></div>
        </div>
      </section>

      {!market.live && (
        <Hint warning>
          {market.error ?? 'برای دریافت دادهٔ زنده، اتصال TSETMC را در تنظیمات بورس بررسی کنید.'}
          {' '}در گوشی، آدرس localhost به خود گوشی اشاره می‌کند؛ برای راه‌اندازی رله و اتصال ابری به بخش راهنمای بورس بروید.
        </Hint>
      )}

      {top && (
        <section className="panel opportunity-featured">
          <div className="section-head">
            <div>
              <span className="eyebrow"><Radar size={16} /> پیشنهاد برتر از نظر کیفیت بازار</span>
              <h2>{top.contract.underlyingSymbol} · <bdi dir="ltr">{shortSymbol(top.contract.symbol)}</bdi></h2>
              <p>{quoteScoreLabel(top.qualityScore)} · رتبهٔ کیفیت مظنه {fa(top.qualityScore)} از ۱۰۰</p>
            </div>
            <span className="tag">{top.contract.kind === 'call' ? 'دیدگاه صعودی · Call' : 'دیدگاه نزولی · Put'}</span>
          </div>
          <div className="opportunity-feature-grid">
            <div className="opportunity-metrics">
              <Pairs items={[
                ['قیمت فعلی دارایی پایه', <Money value={top.contract.underlyingPrice} suffix />],
                ['قیمت اعمال', <Money value={top.contract.strike} suffix />],
                ['سررسید', expiryLabel(top.contract.expiryDate, top.contract.daysToExpiry)],
                ['نوسان ضمنی (IV)', `${num(topIv, 1)}٪`],
                ['خرید فوری (Ask)', <Money value={top.contract.ask} suffix />],
                ['فاصلهٔ خرید تا فروش', `${num(top.spreadPercent, 1)}٪`],
                ['هزینه و بیشترین زیانِ یک قرارداد', <Money value={top.oneLotMaxLoss} suffix />],
                ['نقطهٔ سربه‌سر تقریبی', <Money value={top.breakEven} suffix />],
              ]} />
              <p className="caption">
                رتبه بر پایهٔ اسپرد، حجم بهترین مظنه و فعالیت معاملاتی است؛ رتبهٔ بالا به معنی سودآوری یا مناسب‌بودن برای همه نیست.
              </p>
            </div>
            <div className="opportunity-guide">
              <h3>چطور بررسی‌اش کنم؟</h3>
              <ol>
                <li>اول جهت بازار را خودتان مشخص کنید: Call برای انتظار رشد، Put برای انتظار افت.</li>
                <li>هزینهٔ خرید و زیان حداکثری را با سقف ریسک خود مقایسه کنید.</li>
                <li>نمودار را بخوانید: خط سر‌به‌سر و سناریوی قیمت در سررسید را بررسی کنید.</li>
                <li>اگر شرایط و داده‌ها مناسب بود، فقط سفارش آزمایشی با قیمت محدود را بازبینی کنید.</li>
              </ol>
              <NavLink to="/iran" className="text-button">دیدن زنجیرهٔ کامل و آموزش بیشتر</NavLink>
            </div>
          </div>
        </section>
      )}

      {selectedRanked && (
        <section className="panel opportunity-analysis">
          <div className="section-head">
            <div>
              <h2>نمودار سود و زیان در سررسید</h2>
              <p><bdi dir="ltr">{shortSymbol(selectedRanked.contract.symbol)}</bdi> · فرض خرید با Ask فعلی · مبلغ‌ها به ریال</p>
            </div>
            <div className="opportunity-lots">
              <NumberField label="تعداد قرارداد" value={lotsText} onChange={setLotsText} />
            </div>
          </div>
          <PayoffGraph
            opportunity={selectedRanked}
            lots={Number.isSafeInteger(lots) && lots > 0 ? lots : 1}
            feePct={data.feePct}
            spot={spot}
          />
          <div className="opportunity-analysis-bottom">
            <Pairs items={[
              ['سرمایهٔ درگیر (برآورد)', <Money value={estimate?.debit ?? null} suffix />],
              ['زیان در حد ضرر انتخابی', <Money value={estimate?.plannedLoss ?? null} suffix />],
              ['حداکثر زیان تا سررسید', <Money value={estimate?.maxLoss ?? null} suffix />],
              ['نقطهٔ سربه‌سر', <Money value={estimate?.breakEven ?? null} suffix />],
            ]} />
            <div className="opportunity-order-action">
              {tradeReason ? (
                <Hint warning>{tradeReason}</Hint>
              ) : (
                <Hint>کنترل‌های ریسک و دفتر سفارش دوباره پیش از ثبت paper-trade بررسی می‌شوند.</Hint>
              )}
              <button className="button primary" disabled={!!tradeReason} onClick={() => selectedRanked && setActiveTrade(selectedRanked)}>
                <ShieldCheck size={17} /> بازبینی سفارش آزمایشی
              </button>
            </div>
          </div>
          <p className="caption">
            نمودار، بازدهٔ ساده‌شدهٔ موقعیت خرید تا سررسید را با کارمزد شبیه‌سازی‌شده نشان می‌دهد؛ قیمت خروج، لغزش، اعمال و تسویه در بازار واقعی می‌تواند متفاوت باشد.
          </p>
        </section>
      )}

      <section className="panel opportunity-universe">
        <div className="section-head">
          <div>
            <h2>همهٔ قراردادهای دریافت‌شده</h2>
            <p>{fa(rawRows.length)} نتیجه · ابتدا مظنه‌های با کیفیت بهتر · انتخاب هر ردیف، نمودار را به‌روزرسانی می‌کند</p>
          </div>
          <button className="button compact outline" disabled={market.refreshing} onClick={() => void market.refresh()}>
            {market.refreshing ? 'در حال دریافت…' : 'تازه‌سازی بازار'}
          </button>
        </div>
        <div className="opportunity-filters">
          <label className="search">
            <Search size={17} />
            <input
              value={search}
              onChange={event => { setSearch(event.target.value); setPage(1); }}
              placeholder="جستجوی نماد یا دارایی پایه"
              aria-label="جستجوی قرارداد"
            />
          </label>
          <div className="segments">
            {(['all', 'call', 'put'] as const).map((value, index) => (
              <button key={value} aria-pressed={kind === value} onClick={() => { setKind(value); setPage(1); }}>
                {['همه', 'Call', 'Put'][index]}
              </button>
            ))}
          </div>
        </div>
        {visibleRows.length ? (
          <div className="table-scroll">
            <table className="data-table opportunity-table">
              <thead><tr><th>نماد پایه / قرارداد</th><th>نوع</th><th>اعمال</th><th>سررسید</th><th>Bid / Ask</th><th>اسپرد</th><th>حجم / موقعیت باز</th><th>کیفیت مظنه</th></tr></thead>
              <tbody>
                {visibleRows.map(contract => {
                  const rankedContract = rankBySymbol.get(contract.symbol)?.item;
                  const isSelected = selected?.symbol === contract.symbol;
                  const expiryAt = /^\d{4}-\d{2}-\d{2}$/.test(contract.expiryDate)
                    ? Date.parse(`${contract.expiryDate}T09:00:00Z`)
                    : 0;
                  return (
                    <tr key={`${contract.insCode}:${contract.kind}`} className={isSelected ? 'selected' : ''}>
                      <td>
                        {rankedContract ? (
                          <button className="opportunity-select" onClick={() => setSelectedSymbol(contract.symbol)}>
                            <strong>{contract.underlyingSymbol}</strong>
                            <small><bdi dir="ltr">{shortSymbol(contract.symbol)}</bdi></small>
                          </button>
                        ) : (
                          <>
                            <strong>{contract.underlyingSymbol}</strong>
                            <small><bdi dir="ltr">{shortSymbol(contract.symbol)}</bdi></small>
                          </>
                        )}
                      </td>
                      <td><Kind kind={contract.kind} /></td>
                      <td><Money value={contract.strike} /></td>
                      <td>{expiryAt ? jDate(expiryAt) : `${fa(contract.daysToExpiry)} روز`}</td>
                      <td><Money value={contract.bid} /> / <Money value={contract.ask} /></td>
                      <td>{rankedContract ? `${num(rankedContract.spreadPercent, 1)}٪` : '—'}</td>
                      <td>{fa(num(contract.volume, 0))} / {fa(num(contract.openInterest, 0))}</td>
                      <td>{rankedContract ? <span className="tag">{fa(rankedContract.qualityScore)} / ۱۰۰</span> : <span className="muted">قابل رتبه‌بندی نیست</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={Search} title={market.live ? 'قراردادی در این فیلتر نیست' : 'هنوز دادهٔ زنده نداریم'} desc={market.live ? 'عبارت جستجو یا نوع قرارداد را تغییر دهید.' : market.error ?? 'اتصال بورس را تنظیم کنید تا زنجیره دریافت شود.'} />
        )}
        {pageCount > 1 && (
          <div className="opportunity-pagination">
            <button className="button compact outline" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>قبلی</button>
            <span>{fa(Math.min(page, pageCount))} / {fa(pageCount)}</span>
            <button className="button compact outline" disabled={page >= pageCount} onClick={() => setPage(p => Math.min(pageCount, p + 1))}>بعدی</button>
          </div>
        )}
      </section>

      <Hint warning>
        این ابزار نمادهای دارای مظنهٔ تازه را از نظر قابلیت بررسی مرتب می‌کند، نه از نظر بازدهٔ آینده. پیش‌بینی قطعی وجود ندارد؛
        فروش برهنه و اجرای استراتژی‌های چندپایه در موتور معامله فعال نیستند. همهٔ سفارش‌ها آزمایشی‌اند.
      </Hint>
      {activeTrade && <TradeDialog contract={market.board.contracts.find(c => c.symbol === activeTrade.contract.symbol)!} close={() => setActiveTrade(null)} />}
    </div>
  );
}
