import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { Coin } from '@/shared/components/Coin';
import { ChartCandlestick, ChartLine, Maximize2, RefreshCw } from '@/shared/components/icons';
import { AssetPicker, Change, IconButton, Loading, Modal } from '@/shared/components/ui';
import { useApp } from '@/shared/domain/store';
import { assets, assetNames } from '@/shared/domain/types';
import type { Bar, Range } from '@/shared/domain/types';
import { readHistory, ranges } from '@/shared/utils/deribit';
import { dayName, num, price, time } from '@/shared/utils/format';

const teal = '#079c83',
  red = '#ea5968';
const toPath = (points: number[][]) =>
  points
    .map(([x, y], i) => {
      const p = points[i - 1];
      if (!p) return `M${x.toFixed(2)},${y.toFixed(2)}`;
      const dx = (x - p[0]) * 0.36;
      return `C${(p[0] + dx).toFixed(2)},${p[1].toFixed(2)} ${(x - dx).toFixed(2)},${y.toFixed(2)} ${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
function Spark({ data, change }: { data: Bar[]; change: number | null }) {
  const id = 'spark' + useId().replace(/[^a-z0-9]/gi, '');
  const stroke = change === null ? '#82919f' : change >= 0 ? teal : red;
  if (data.length < 2) return <span />;
  const sampled = data
    .filter((_, i) => i % Math.ceil(data.length / 48) === 0 || i === data.length - 1)
    .map(b => b.c);
  const lo = Math.min(...sampled),
    hi = Math.max(...sampled);
  const path = toPath(
    sampled.map((value, i) => [
      (i / (sampled.length - 1)) * 94 + 1,
      28 - ((value - lo) / (hi - lo || 1)) * 23,
    ]),
  );
  return (
    <svg className="spark" viewBox="0 0 96 34" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor={stroke} stopOpacity="0.20" />
          <stop offset="1" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + ' L95 34 H1 Z'} fill={`url(#${id})`} />
      <path
        d={path}
        stroke={stroke}
        strokeWidth="1.55"
        vectorEffect="non-scaling-stroke"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
export function Watchlist() {
  const { market } = useApp();
  return (
    <section className="panel watchlist">
      <div className="watch-header spread">
        <h2>دیده‌بان بازار</h2>
        <IconButton
          icon={RefreshCw}
          size={17}
          label="تازه‌سازی دیده‌بان"
          disabled={market.refreshing}
          className={market.refreshing ? 'rotating' : ''}
          onClick={() => void market.refresh()}
        />
      </div>
      <div className="watch-rows">
        {assets.map(a => {
          const q = market.board.tickers[a];
          return (
            <button
              key={a}
              className="watch-row"
              onClick={() => market.selectAsset(a)}
              aria-pressed={market.asset === a}
              title={`نمایش نمودار ${assetNames[a]}`}
            >
              <span className="watch-name">
                <Coin asset={a} size={34} />
                <span>
                  <strong>{assetNames[a]}</strong>
                  <bdi dir="ltr">{a}</bdi>
                </span>
              </span>
              <Spark data={market.histories[a] ?? []} change={q.change} />
              <span className="watch-value">
                <bdi dir="ltr">{num(q.price, q.price >= 100 ? 2 : q.price >= 1 ? 3 : 4, 2)}</bdi>
                <Change value={q.change} />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
const tickUnit = (span: number, steps: number) => {
  const coarse = span / steps,
    scale = Math.pow(10, Math.floor(Math.log10(coarse)));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * scale >= coarse) ?? 10) * scale;
};
function PricePlot({ bars, range, candles }: { bars: Bar[]; range: Range; candles: boolean }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [size, resize] = useState({ width: 700, height: 244 });
  const [cursor, hover] = useState<number | null>(null);
  const id = 'price' + useId().replace(/[^a-z0-9]/gi, '');
  useEffect(() => {
    if (!wrapper.current) return;
    const obs = new ResizeObserver(([e]) =>
      resize({ width: Math.max(230, e.contentRect.width), height: Math.max(165, e.contentRect.height) }),
    );
    obs.observe(wrapper.current);
    return () => obs.disconnect();
  }, []);
  const { width: w, height: h } = size;
  const compact = w < 470;
  const right = compact ? 58 : 76,
    end = w - right - 8,
    top = 15,
    bottom = h - 31;
  const data = useMemo(() => {
    if (!candles) return bars;
    const group = Math.ceil(bars.length / (w < 440 ? 48 : 85));
    if (group < 2) return bars;
    const aggregated: Bar[] = [];
    for (let i = 0; i < bars.length; i += group) {
      const slice = bars.slice(i, i + group);
      aggregated.push({
        t: slice[0].t,
        o: slice[0].o,
        c: slice[slice.length - 1].c,
        h: Math.max(...slice.map(b => b.h)),
        l: Math.min(...slice.map(b => b.l)),
        v: slice.reduce((s, b) => s + b.v, 0),
      });
    }
    return aggregated;
  }, [bars, candles, w]);
  if (!data.length) return null;
  const last = data[data.length - 1];
  const min = Math.min(...data.map(b => (candles ? b.l : b.c))),
    max = Math.max(...data.map(b => (candles ? b.h : b.c)));
  const span = max - min || min * 0.01;
  const low = min - span * 0.07,
    high = max + span * 0.055;
  const step = tickUnit(high - low, h < 200 ? 4 : 5.6);
  const ticks = Array.from({ length: 8 }, (_, i) => step * (Math.ceil(low / step) + i)).filter(
    v => v <= high,
  );
  const x = (i: number) => 4 + (i * (end - 4)) / (data.length - 1 || 1);
  const y = (v: number) => top + ((high - v) / (high - low)) * (bottom - top);
  const pointerY = y(last.c);
  const line = toPath(data.map((b, i) => [x(i), y(b.c)]));
  const freq = compact ? 4 : 6;
  const maxV = Math.max(...data.map(b => b.v), 0.01);
  const textValue = (n: number) => num(n, n >= 1000 ? 1 : n >= 10 ? 2 : n >= 1 ? 3 : 4);
  const tooltip = cursor !== null ? data[cursor] : null;
  function move(e: PointerEvent) {
    const xVal = e.clientX - e.currentTarget.getBoundingClientRect().left;
    hover(Math.max(0, Math.min(data.length - 1, Math.round(((xVal - 4) / (end - 4)) * (data.length - 1)))));
  }
  return (
    <div className="plot" ref={wrapper} dir="ltr">
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`نمودار قیمت ${ranges[range].label} به USDC`}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => hover(null)}
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#12bb98" stopOpacity=".24" />
            <stop offset=".66" stopColor="#14b797" stopOpacity=".08" />
            <stop offset="1" stopColor="#15b895" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {ticks.map(t => (
          <g key={t}>
            <line x1={0} x2={end + 5} y1={y(t)} y2={y(t)} stroke="#e6ebef" strokeDasharray="4 4" />
            {Math.abs(y(t) - pointerY) > 19 && (
              <text x={w - 5} y={y(t) + 4} textAnchor="end">
                {textValue(t)}
              </text>
            )}
          </g>
        ))}
        {Array.from({ length: freq }, (_, i) => Math.round((i * (data.length - 1)) / (freq - 1))).map(
          (idx, i) => (
            <g key={idx}>
              <text x={x(idx)} textAnchor={!i ? 'start' : i === freq - 1 ? 'end' : 'middle'} y={h - 5}>
                {range === '1w' || range === '1m' ? dayName(data[idx].t) : time(data[idx].t)}
              </text>
            </g>
          ),
        )}
        {data.map((b, i) => (
          <rect
            key={b.t}
            x={x(i) - Math.max(0.6, (end / data.length) * 0.32)}
            y={bottom - (b.v / maxV) * (bottom - top) * 0.16}
            width={Math.max(1, (end / data.length) * 0.68)}
            height={(b.v / maxV) * (bottom - top) * 0.16}
            fill={b.c >= b.o ? teal : red}
            fillOpacity=".16"
          />
        ))}
        {candles ? (
          data.map((b, i) => {
            const color = b.c >= b.o ? teal : red;
            const width = ((end - 4) / data.length) * 0.64;
            return (
              <g key={b.t} fill={color}>
                <line x1={x(i)} x2={x(i)} y1={y(b.h)} y2={y(b.l)} stroke={color} />
                <rect
                  x={x(i) - width / 2}
                  y={y(Math.max(b.c, b.o))}
                  width={width}
                  height={Math.max(1, Math.abs(y(b.c) - y(b.o)))}
                  rx="0.8"
                />
              </g>
            );
          })
        ) : (
          <>
            <path d={line + ` L ${end} ${bottom} L 4 ${bottom} Z`} fill={`url(#${id})`} />
            <path
              d={line}
              fill="none"
              stroke={teal}
              strokeWidth={compact ? 1.8 : 2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}
        <path d={`M0 ${pointerY} H${end + 11}`} stroke={teal} strokeDasharray="4 4" opacity=".56" />
        {!candles && (
          <>
            <circle cx={end} cy={pointerY} r={8} fill={teal} fillOpacity=".16" />
            <circle cx={end} cy={pointerY} r={4.4} fill={teal} stroke="white" strokeWidth={1.5} />
          </>
        )}
        <rect x={w - right + 2} y={pointerY - 11} rx="5" width={right - 2} height="22" fill="#07997f" />
        <text className="chart-tag" x={w - right / 2 + 1} y={pointerY + 4} textAnchor="middle">
          {textValue(last.c)}
        </text>
        {tooltip && cursor !== null && (
          <g>
            <line x1={x(cursor)} x2={x(cursor)} y1={top} y2={bottom} stroke="#90a7a4" strokeDasharray="4 3" />
            <circle cx={x(cursor)} cy={y(tooltip.c)} r={5} stroke="white" fill={teal} strokeWidth={2} />
          </g>
        )}
      </svg>
      {tooltip && cursor !== null && (
        <div
          className="plot-tooltip"
          style={{
            left: Math.max(0, Math.min(w - 155, x(cursor) - 70)),
            top: y(tooltip.c) > h * 0.48 ? 8 : h - 126,
          }}
        >
          <span dir="rtl">
            {dayName(tooltip.t)} • {time(tooltip.t)}
          </span>
          <b>{price(tooltip.c, true)} USDC</b>
          {candles && (
            <span>
              H {price(tooltip.h)} · L {price(tooltip.l)}
              <br />O {price(tooltip.o)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
export function MarketChart() {
  const { market } = useApp();
  const { asset, board, histories, selectAsset } = market;
  const [range, setRange] = useState<Range>('1d');
  const [candles, setCandles] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [extra, setExtra] = useState<{ key: string; data: Bar[] } | null>(null);
  const key = asset + range;
  useEffect(() => {
    if (range === '1d') return;
    let alive = true;
    readHistory(asset, range)
      .then(data => {
        if (alive) setExtra({ key, data });
      })
      .catch(() => {
        if (alive) setExtra({ key, data: [] });
      });
    return () => {
      alive = false;
    };
  }, [range, asset, key, board.at]);
  const bars = range === '1d' ? histories[asset] : extra?.key === key ? extra.data : null;
  const q = board.tickers[asset];
  const chart = (
    <div className="market-chart">
      <div className="spread chart-title">
        <AssetPicker value={asset} onSelect={selectAsset} />
        <div className="chart-tools row">
          <div className="style-toggles">
            <IconButton
              icon={ChartLine}
              label="نمودار خطی"
              size={18}
              aria-pressed={!candles}
              onClick={() => setCandles(false)}
            />
            <IconButton
              icon={ChartCandlestick}
              label="نمودار شمعی"
              size={18}
              aria-pressed={candles}
              onClick={() => setCandles(true)}
            />
          </div>
          {!expanded && (
            <IconButton
              icon={Maximize2}
              size={18}
              label="بزرگ‌نمایی نمودار"
              onClick={() => setExpanded(true)}
            />
          )}
        </div>
      </div>
      <div className="spread price-tools">
        <div className="quote row" title="قیمت قرارداد دائمی به USDC و تغییر ۲۴ ساعته">
          <bdi dir="ltr">
            <strong>{num(q.price, q.price >= 100 ? 2 : q.price >= 1 ? 3 : 4, 2)}</strong>
          </bdi>
          <Change value={q.change} chip />
        </div>
        <div className="time-frames">
          {(Object.keys(ranges) as Range[]).map(r => (
            <button key={r} onClick={() => setRange(r)} aria-pressed={r === range}>
              {ranges[r].label}
            </button>
          ))}
        </div>
      </div>
      {!market.historyLive && range === '1d' && (
        <small className="chart-warning">
          {market.state === 'loading'
            ? 'در حال دریافت دادهٔ زنده • نمای آرشیوی'
            : 'نمودار آرشیوی • به‌روزرسانی تاریخچه انجام نشد'}
        </small>
      )}
      {!bars ? (
        <div className="plot-loading">
          <Loading text="دریافت کندل‌ها…" />
        </div>
      ) : bars.length ? (
        <PricePlot key={key} bars={bars} candles={candles} range={range} />
      ) : (
        <div className="empty">
          تاریخچهٔ این بازه در دسترس نیست.
          <button className="text-button" onClick={() => setRange('1d')}>
            نمایش یک روز
          </button>
        </div>
      )}
    </div>
  );
  return (
    <section className="panel chart-panel">
      {chart}
      {expanded && (
        <Modal title="نمودار قیمت" onClose={() => setExpanded(false)} wide className="full-chart">
          {chart}
        </Modal>
      )}
    </section>
  );
}
