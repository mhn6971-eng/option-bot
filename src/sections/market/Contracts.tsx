import { useState } from 'react';
import { ArrowLeft, ArrowUpDown, Search } from '@/shared/components/icons';
import { AssetPicker, Empty, Kind, Money, NavLink, Pager } from '@/shared/components/ui';
import { Coin } from '@/shared/components/Coin';
import { useApp } from '@/shared/domain/store';
import { assetSymbols } from '@/shared/domain/types';
import type { Contract, OptionKind } from '@/shared/domain/types';
import { dayName, fa, jDate, normalDigits, num, shortSymbol } from '@/shared/utils/format';
import { TradeDialog } from './TradeDialog';

const columns = {
  strike: 'قیمت اعمال',
  bid: 'بهترین خرید',
  ask: 'بهترین فروش',
  iv: 'نوسان ضمنی',
  volume: 'حجم ۲۴ ساعته',
};
export function Contracts({ compact = false }: { compact?: boolean }) {
  const { market, data } = useApp();
  const [sort, setSort] = useState<keyof typeof columns>('volume');
  const [asc, setAsc] = useState(false);
  const [active, open] = useState<Contract | null>(null);
  const [filter, setFilter] = useState<OptionKind | 'all'>('all');
  const [expiry, chooseExpiry] = useState('');
  const [search, setSearch] = useState('');
  const [page, toPage] = useState(1);
  const rows = market.board.contracts.filter(c => c.asset === market.asset);
  const expiries = [...new Set(rows.map(c => c.expiry))].sort((a, b) => a - b);
  const q = normalDigits(search).toUpperCase();
  const filtered = rows
    .filter(
      c =>
        (filter === 'all' || filter === c.kind) &&
        (!expiry || String(c.expiry) === expiry) &&
        (!q || shortSymbol(c.symbol).includes(q) || c.symbol.includes(q)),
    )
    .sort((a, b) => {
      const x = a[sort],
        y = b[sort];
      if (x == null) return y == null ? 0 : 1;
      if (y == null) return -1;
      return asc ? x - y : y - x;
    });
  const pages = Math.max(1, Math.ceil(filtered.length / 12)),
    current = Math.min(pages, page);
  const visible = compact ? filtered.slice(0, 5) : filtered.slice((current - 1) * 12, current * 12);
  const pickFilter = (f: OptionKind | 'all') => {
    setFilter(f);
    toPage(1);
  };
  const filters = (
    <div className="segments kind-filter">
      {(['all', 'call', 'put'] as const).map((f, i) => (
        <button key={f} aria-pressed={f === filter} onClick={() => pickFilter(f)}>
          {['همه', 'خرید', 'فروش'][i]}
        </button>
      ))}
    </div>
  );
  return (
    <section className="panel contracts">
      {compact ? (
        <div className="contracts-head spread">
          <div className="row">
            <h2>قراردادهای پرمعامله</h2>
            <bdi className="asset-tag">{assetSymbols[market.asset]}</bdi>
          </div>
          <NavLink className="text-button" to="/market">
            مشاهده همه
            <ArrowLeft size={16} />
          </NavLink>
        </div>
      ) : (
        <>
          <div className="section-head">
            <AssetPicker
              value={market.asset}
              onSelect={a => {
                market.selectAsset(a);
                chooseExpiry('');
                toPage(1);
              }}
            />
            <span className="muted small">{fa(filtered.length)} قرارداد • قیمت‌ها به ریال</span>
          </div>
          <div className="filters">
            <label className="search">
              <Search size={17} />
              <input
                placeholder="جستجوی نماد یا قیمت اعمال"
                aria-label="جستجوی قرارداد"
                value={search}
                onChange={e => {
                  setSearch(e.target.value);
                  toPage(1);
                }}
              />
            </label>
            <select
              aria-label="سررسید"
              value={expiry}
              onChange={e => {
                chooseExpiry(e.target.value);
                toPage(1);
              }}
            >
              <option value="">همهٔ سررسیدها</option>
              {expiries.map(t => (
                <option key={t} value={t}>
                  {jDate(t)}
                </option>
              ))}
            </select>
            {filters}
            <select
              className="phone-sort"
              aria-label="مرتب‌سازی قراردادها"
              value={sort}
              onChange={e => {
                setSort(e.target.value as keyof typeof columns);
                setAsc(false);
                toPage(1);
              }}
            >
              {(Object.keys(columns) as (keyof typeof columns)[]).map(k => (
                <option key={k} value={k}>
                  بیشترین {columns[k]}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
      <div className="table-scroll">
        <table className="data-table option-table">
          <thead>
            <tr>
              <th>نماد قرارداد</th>
              <th>نوع</th>
              <th>سررسید</th>
              {(Object.keys(columns) as (keyof typeof columns)[]).map(k => (
                <th key={k} aria-sort={sort === k ? (asc ? 'ascending' : 'descending') : undefined}>
                  <button
                    className="sort"
                    onClick={() => {
                      setSort(k);
                      setAsc(sort === k ? !asc : false);
                      toPage(1);
                    }}
                  >
                    {columns[k]}
                    {(!compact || sort === k) && <ArrowUpDown size={13} />}
                  </button>
                </th>
              ))}
              <th className="action-col">عملیات</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(c => (
              <tr key={c.symbol} onClick={() => open(c)}>
                <td>
                  <span className="symbol">
                    <Coin asset={c.asset} size={25} />
                    <bdi dir="ltr">{shortSymbol(c.symbol)}</bdi>
                  </span>
                </td>
                <td>
                  <Kind kind={c.kind} />
                </td>
                <td data-label="سررسید" title={jDate(c.expiry)}>
                  {dayName(c.expiry)}
                </td>
                <td data-label="اعمال">
                  <Money value={c.strike} />
                </td>
                <td data-label="خرید" className="positive">
                  <Money value={c.bid} />
                </td>
                <td data-label="فروش" className="negative">
                  <Money value={c.ask} />
                </td>
                <td data-label="IV">
                  <bdi dir="ltr">{c.iv === null ? '—' : `${num(c.iv, 2)}%`}</bdi>
                </td>
                <td data-label="حجم">
                  <bdi dir="ltr">{num(c.volume, 4)}</bdi>
                </td>
                <td className="action-col">
                  <button
                    className="trade-link"
                    aria-label={`معامله ${shortSymbol(c.symbol)}`}
                    onClick={e => {
                      e.stopPropagation();
                      open(c);
                    }}
                  >
                    {data.positions.some(p => p.symbol === c.symbol) ? 'خروج' : 'معامله'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!visible.length && (
        <Empty
          title="قراردادی پیدا نشد"
          icon={Search}
          desc="نماد، تاریخ سررسید یا فیلتر نوع قرارداد را تغییر دهید."
        />
      )}
      {!compact && <Pager page={current} total={pages} onChange={toPage} />}
      {active && <TradeDialog contract={active} close={() => open(null)} />}
    </section>
  );
}
