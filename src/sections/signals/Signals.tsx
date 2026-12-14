import { useState } from 'react';
import { Radio, ScanLine, SlidersHorizontal } from '@/shared/components/icons';
import { Empty, Hint, Kind, Money, NavLink, Pager } from '@/shared/components/ui';
import { strategyNames } from '@/shared/domain/types';
import type { Signal } from '@/shared/domain/types';
import { useApp } from '@/shared/domain/store';
import { fa, shortSymbol, stamp } from '@/shared/utils/format';
import { TradeDialog } from '../market/TradeDialog';
export function Signals() {
  const { data, market, evaluate, running, canEdit, busy } = useApp();
  const [page, select] = useState(1);
  const [signal, setSignal] = useState<Signal | null>(null);
  const [filter, choose] = useState('all');
  const filtered = data.signals.filter(s => filter === 'all' || s.strategy === filter);
  const active = market.board.contracts.find(c => c.symbol === signal?.symbol);
  return (
    <div className="stack">
      <section className="panel">
        <div className="section-head">
          <div>
            <h2>سیگنال‌های استراتژی</h2>
            <p>{fa(filtered.length)} سیگنال ثبت‌شده • بازهٔ ۵ دقیقه</p>
          </div>
          <div className="row">
            <NavLink className="button compact outline" to="/strategies">
              <SlidersHorizontal size={16} />
              استراتژی‌ها
            </NavLink>
            <button
              className="button compact primary"
              disabled={running || busy || !canEdit || !market.live || !market.historyLive}
              onClick={() => void evaluate()}
            >
              <ScanLine size={16} />
              بررسی اکنون
            </button>
          </div>
        </div>
        <div className="filters">
          <select
            value={filter}
            aria-label="فیلتر استراتژی"
            onChange={e => {
              choose(e.target.value);
              select(1);
            }}
          >
            <option value="all">همهٔ استراتژی‌ها</option>
            {data.strategies.map(s => (
              <option key={s.id} value={s.id}>
                {strategyNames[s.id]}
              </option>
            ))}
          </select>
        </div>
        {!filtered.length ? (
          <Empty
            icon={Radio}
            title="سیگنالی ثبت نشده است"
            desc="بررسی دستی فقط در صورت برقرار بودن شرایط استراتژی و وجود دادهٔ زنده سیگنال می‌سازد. بررسی دستی به معنی ثبت سفارش نیست."
          />
        ) : (
          <>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>زمان</th>
                    <th>قرارداد</th>
                    <th>استراتژی</th>
                    <th>اقدام</th>
                    <th>قیمت</th>
                    <th>دلیل</th>
                    <th>وضعیت</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice((page - 1) * 12, page * 12).map(s => {
                    const filled = data.orders.some(o => o.signalId === s.id && o.status === 'filled');
                    const recent = market.now - s.candleAt < 600000 && market.now >= s.candleAt + 300000;
                    return (
                      <tr key={s.id}>
                        <td>{stamp(s.at)}</td>
                        <td>
                          <bdi>{shortSymbol(s.symbol)}</bdi>
                        </td>
                        <td>{strategyNames[s.strategy]}</td>
                        <td>{s.action === 'exit' ? 'خروج' : <Kind kind={s.action} />}</td>
                        <td>
                          <Money value={s.price} />
                        </td>
                        <td>{s.reason}</td>
                        <td>
                          {filled ? (
                            <span className="tag ok">اجرا شد</span>
                          ) : !recent ? (
                            <span className="tag">منقضی</span>
                          ) : (
                            <button
                              className="trade-link"
                              disabled={
                                running ||
                                !market.live ||
                                !market.board.contracts.some(c => c.symbol === s.symbol)
                              }
                              onClick={() => setSignal(s)}
                            >
                              بررسی
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager total={Math.ceil(filtered.length / 12)} page={page} onChange={select} />
          </>
        )}
      </section>
      <Hint>
        هر استراتژی در هر کندل حداکثر یک سیگنال ثبت می‌کند. قیمت‌ها از بازارند؛ نتیجهٔ آتی یا امکان اجرای
        سفارش تضمین نمی‌شود.
      </Hint>
      {signal && active && <TradeDialog contract={active} signal={signal} close={() => setSignal(null)} />}
    </div>
  );
}
