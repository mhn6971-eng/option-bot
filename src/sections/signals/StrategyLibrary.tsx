import { useMemo, useState } from 'react';
import { BookOpenText, Search, ShieldAlert } from '@/shared/components/icons';
import { Hint } from '@/shared/components/ui';
import {
  optionStrategyCatalog,
  searchOptionStrategies,
  strategyBiasNames,
  strategyCategoryNames,
  strategyRiskNames,
} from '@/shared/domain/option-strategy-catalog';
import type { StrategyCategory } from '@/shared/domain/option-strategy-catalog';
import type { Asset, Board } from '@/shared/domain/types';
import { fa } from '@/shared/utils/format';
import { PayoffCalculator } from './PayoffCalculator';

const categories: Array<StrategyCategory | 'all'> = [
  'all',
  'directional',
  'income',
  'volatility',
  'vertical',
  'time',
  'synthetic',
  'advanced',
];

export function StrategyLibrary({ board, asset, live }: { board: Board; asset: Asset; live: boolean }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<StrategyCategory | 'all'>('all');
  const [selectedId, setSelectedId] = useState(optionStrategyCatalog[0].id);
  const results = useMemo(() => searchOptionStrategies(query, category), [query, category]);
  const selected = results.find(item => item.id === selectedId) ?? results[0];
  const spot = board.tickers[asset]?.price;

  return (
    <section className="panel option-library" aria-labelledby="option-library-title">
      <div className="section-head">
        <div>
          <h2 id="option-library-title">
            <BookOpenText size={20} /> کتابخانهٔ استراتژی‌های آپشن
          </h2>
          <p>الگوهای رایج اختیار معامله؛ جست‌وجو با نام فارسی، انگلیسی یا نوع استراتژی</p>
        </div>
        <span className="tag">{fa(optionStrategyCatalog.length)} الگو</span>
      </div>

      <div className="catalog-toolbar">
        <label className="catalog-search">
          <span className="sr-only">جست‌وجوی استراتژی</span>
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="مثلاً استرادل، کالر، butterfly…"
          />
        </label>
        <label className="catalog-category">
          <span>دسته</span>
          <select value={category} onChange={event => setCategory(event.target.value as typeof category)}>
            {categories.map(item => (
              <option key={item} value={item}>
                {item === 'all' ? 'همهٔ دسته‌ها' : strategyCategoryNames[item]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {results.length ? (
        <>
          <div className="catalog-grid" aria-label="فهرست استراتژی‌ها">
            {results.map(strategy => (
              <button
                type="button"
                key={strategy.id}
                className={`catalog-card ${selected?.id === strategy.id ? 'selected' : ''}`}
                onClick={() => setSelectedId(strategy.id)}
                aria-pressed={selected?.id === strategy.id}
              >
                <span className="catalog-card-top">
                  <span className={`risk-dot risk-${strategy.risk}`} />
                  <span>{strategyCategoryNames[strategy.category]}</span>
                </span>
                <strong>{strategy.name}</strong>
                <span className="catalog-english" dir="ltr">{strategy.englishName}</span>
                <span className="catalog-badges">
                  <span>{strategyBiasNames[strategy.bias]}</span>
                  <span>{strategyRiskNames[strategy.risk]}</span>
                </span>
              </button>
            ))}
          </div>

          {selected && (
            <article className="catalog-detail" aria-live="polite">
              <div className="catalog-detail-heading">
                <div>
                  <span className="eyebrow">{strategyCategoryNames[selected.category]} · {strategyBiasNames[selected.bias]}</span>
                  <h3>{selected.name} <small dir="ltr">{selected.englishName}</small></h3>
                </div>
                <span className={`risk-label risk-${selected.risk}`}>{strategyRiskNames[selected.risk]}</span>
              </div>
              <p className="catalog-outlook">{selected.outlook}</p>
              <dl className="catalog-facts">
                <div><dt>ساختار پایه</dt><dd>{selected.structure}</dd></div>
                <div><dt>حداکثر سود</dt><dd>{selected.maxProfit}</dd></div>
                <div><dt>حداکثر زیان</dt><dd>{selected.maxLoss}</dd></div>
                <div><dt>نقطهٔ سربه‌سر</dt><dd>{selected.breakeven}</dd></div>
              </dl>
              <p className="catalog-caution"><ShieldAlert size={17} />{selected.caution}</p>
              <p className="market-reference">
                {live && Number.isFinite(spot)
                  ? `بازار متصل است · ${asset} · قیمت پایهٔ فعلی: ${fa(spot ?? 0)} ریال`
                  : 'قیمت زندهٔ معتبر برای محاسبهٔ سفارش در دسترس نیست؛ این صفحه فقط ساختار استراتژی را توضیح می‌دهد.'}
              </p>
            </article>
          )}
        </>
      ) : (
        <p className="catalog-empty">استراتژی‌ای با این عبارت پیدا نشد؛ نام فارسی یا انگلیسی را امتحان کنید.</p>
      )}

      <PayoffCalculator referenceSpot={live && Number.isFinite(spot) ? spot : null} />

      <Hint warning>
        این کتابخانه مرجع آموزشی است، نه توصیهٔ خریدوفروش. موتور فعلی فقط معاملهٔ آزمایشی تک‌قراردادی دارد؛ فروش اختیار,
        استراتژی چندپایه، وجه تضمین سبدی، ریسک اعمال و اجرای هم‌زمان پایه‌ها تا زمان پیاده‌سازی و آزمون جداگانه سفارش نمی‌گیرند.
      </Hint>
    </section>
  );
}
