import { useState } from 'react';
import { BookOpenText, ChevronLeft, FileChartColumn, Search } from '@/shared/components/icons';
import { Empty, Modal, Money, NavLink, Pager, Pairs } from '@/shared/components/ui';
import { useApp } from '@/shared/domain/store';
import { strategyNames } from '@/shared/domain/types';
import { eventNames } from '@/shared/domain/ledger';
import type { LedgerLine } from '@/shared/domain/ledger';
import { fa, normalDigits, num, shortSymbol, stamp } from '@/shared/utils/format';

function EntryDialog({ line, close }: { line: LedgerLine; close: () => void }) {
  return (
    <Modal title={line.title} subtitle={stamp(line.at)} onClose={close}>
      <div className="stack">
        <Pairs
          items={[
            ['شناسه', <bdi dir="ltr">{line.id}</bdi>],
            ['نوع', eventNames[line.kind]],
            ['قرارداد', <bdi dir="ltr">{line.symbol ?? '—'}</bdi>],
            ['استراتژی', line.strategy ? strategyNames[line.strategy] : '—'],
            ['حجم', num(line.quantity, 6)],
            ['قیمت', <Money value={line.price ?? null} suffix />],
            ['کارمزد', <Money value={line.fee ?? null} suffix />],
            ['سود و زیان', <Money value={line.pnl ?? null} suffix signed />],
            ['شناسهٔ موقعیت', <bdi>{line.positionId ?? '—'}</bdi>],
            ['شناسهٔ سیگنال', <bdi>{line.signalId ?? '—'}</bdi>],
          ]}
        />
        <p className="entry-explanation">{line.reason}</p>
      </div>
    </Modal>
  );
}
export function LedgerTable({ lines, limit = 12 }: { lines: LedgerLine[]; limit?: number }) {
  const [line, setLine] = useState<LedgerLine | null>(null);
  const [page, setPage] = useState(1);
  const total = Math.max(1, Math.ceil(lines.length / limit)),
    current = Math.min(total, page);
  if (!lines.length)
    return (
      <Empty
        icon={BookOpenText}
        title="رویدادی برای نمایش وجود ندارد"
        desc="سیگنال‌ها، سفارش‌ها، تغییر تنظیمات و هشدارهای ریسک با زمان و شناسه در این دفتر ثبت می‌شوند."
      />
    );
  return (
    <>
      <div className="table-scroll">
        <table className="data-table ledger-table">
          <thead>
            <tr>
              <th>زمان تهران</th>
              <th>رویداد</th>
              <th>نماد</th>
              <th>استراتژی</th>
              <th>حجم</th>
              <th>قیمت</th>
              <th>کارمزد</th>
              <th>سود و زیان</th>
              <th>جزئیات</th>
            </tr>
          </thead>
          <tbody>
            {lines.slice((current - 1) * limit, current * limit).map(l => (
              <tr key={l.id} onClick={() => setLine(l)}>
                <td>{stamp(l.at)}</td>
                <td>
                  <span
                    className={`tag ${l.kind === 'risk' || l.kind === 'error' ? 'bad' : l.kind === 'order' ? 'ok' : l.kind === 'signal' ? 'purple' : ''}`}
                  >
                    {l.title}
                  </span>
                </td>
                <td>{l.symbol ? <bdi dir="ltr">{shortSymbol(l.symbol)}</bdi> : '—'}</td>
                <td>{l.strategy ? strategyNames[l.strategy] : '—'}</td>
                <td>{num(l.quantity, 6)}</td>
                <td>
                  <Money value={l.price ?? null} />
                </td>
                <td>
                  <Money value={l.fee ?? null} />
                </td>
                <td>
                  <Money signed value={l.pnl ?? null} />
                </td>
                <td>
                  <button className="text-button" onClick={() => setLine(l)} aria-label={'جزئیات ' + l.title}>
                    <ChevronLeft size={18} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager total={total} page={current} onChange={setPage} />
      {line && <EntryDialog line={line} close={() => setLine(null)} />}
    </>
  );
}
export function Orders() {
  const { lines } = useApp();
  const [filter, setFilter] = useState('all'),
    [search, setSearch] = useState('');
  const q = normalDigits(search).toUpperCase();
  const filtered = lines.filter(
    l =>
      (filter === 'all' || l.kind === filter || (filter === 'order' && l.status)) &&
      (!q ||
        normalDigits(
          [
            l.id,
            l.reason,
            l.title,
            l.symbol,
            shortSymbol(l.symbol ?? ''),
            stamp(l.at),
            l.strategy ? strategyNames[l.strategy] : '',
          ].join(' '),
        )
          .toUpperCase()
          .includes(q)),
  );
  return (
    <section className="panel">
      <div className="section-head">
        <div>
          <h2>دفتر رویدادها</h2>
          <p>{fa(filtered.length)} رکورد • مبالغ به ریال</p>
        </div>
        <NavLink to="/reports" className="button outline compact">
          <FileChartColumn size={17} />
          گزارش و خروجی
        </NavLink>
      </div>
      <div className="filters">
        <label className="search">
          <Search size={17} />
          <input
            placeholder="جستجوی نماد، تاریخ یا شناسه"
            aria-label="جستجوی دفتر"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </label>
        <select aria-label="نوع رویداد" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">همهٔ رویدادها</option>
          {Object.entries(eventNames).map(([k, name]) => (
            <option key={k} value={k}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <LedgerTable key={filter + search} lines={filtered} />
    </section>
  );
}
