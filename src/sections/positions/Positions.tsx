import { useState } from 'react';
import { ArrowLeft, ChartLine, History, Layers, Wallet } from '@/shared/components/icons';
import { Empty, Hint, Kind, Money, NavLink, Pager } from '@/shared/components/ui';
import { Coin } from '@/shared/components/Coin';
import { Summary } from '@/shared/components/Summary';
import { useApp } from '@/shared/domain/store';
import { strategyNames } from '@/shared/domain/types';
import type { Contract } from '@/shared/domain/types';
import { displayNumber, fa, jDate, num, shortSymbol, stamp, tone, unitNames } from '@/shared/utils/format';
import { realized } from '@/shared/domain/calc';
import { TradeDialog } from '../market/TradeDialog';

export function Positions() {
  const { data, market, account, display, canEdit } = useApp();
  const [closed, select] = useState(false);
  const [ticket, open] = useState<Contract | null>(null);
  const [page, setPage] = useState(1);
  const view = (n: number | null, signed = false) => (
    <bdi dir="ltr" className={signed ? tone(n) : ''}>
      {displayNumber(n, display, signed)} <span className="unit">{unitNames[display.unit]}</span>
    </bdi>
  );
  return (
    <div className="stack">
      <Summary
        metrics={[
          { icon: Wallet, color: 'mint', title: 'ارزش کل حساب', value: view(account.equity) },
          { icon: Layers, color: 'blue', title: 'سود و زیان باز', value: view(account.unrealized, true) },
          {
            icon: ChartLine,
            color: 'lilac',
            title: 'سود و زیان محقق‌شده',
            value: view(account.closed, true),
          },
          { icon: History, color: 'amber', title: 'موجودی آزاد', value: view(account.available) },
        ]}
      />
      <section className="panel">
        <div className="section-head">
          <div className="segments">
            <button onClick={() => select(false)} aria-pressed={!closed}>
              باز ({fa(data.positions.length)})
            </button>
            <button onClick={() => select(true)} aria-pressed={closed}>
              بسته‌شده ({fa(data.trades.length)})
            </button>
          </div>
          <NavLink to="/market" className="text-button">
            بازار آپشن
            <ArrowLeft size={16} />
          </NavLink>
        </div>
        {closed ? (
          data.trades.length ? (
            <>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>قرارداد</th>
                      <th>استراتژی</th>
                      <th>حجم</th>
                      <th>ورود</th>
                      <th>خروج</th>
                      <th>کل کارمزد</th>
                      <th>سود و زیان</th>
                      <th>زمان خروج</th>
                      <th>علت خروج</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.trades.slice((page - 1) * 12, page * 12).map(t => (
                      <tr key={t.id}>
                        <td>
                          <bdi dir="ltr">{shortSymbol(t.symbol)}</bdi>
                        </td>
                        <td>{strategyNames[t.strategy]}</td>
                        <td>{num(t.quantity, 6)}</td>
                        <td>
                          <Money value={t.entry} />
                        </td>
                        <td>
                          <Money value={t.exit} />
                        </td>
                        <td>
                          <Money value={t.entryFee + t.exitFee} />
                        </td>
                        <td>
                          <Money value={realized(t)} signed />
                        </td>
                        <td>{stamp(t.closedAt)}</td>
                        <td>{t.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={page} total={Math.ceil(data.trades.length / 12)} onChange={setPage} />
            </>
          ) : (
            <Empty
              icon={History}
              title="موقعیت بسته‌شده‌ای ندارید"
              desc="پس از بستن یا تسویهٔ هر قرارداد، سود و زیان خالص آن اینجا نمایش داده می‌شود."
            />
          )
        ) : data.positions.length ? (
          <div className="position-list">
            {data.positions.map((p, i) => {
              const c = market.board.contracts.find(c => c.symbol === p.symbol),
                q = account.marks[i];
              return (
                <article className="position-row" key={p.id}>
                  <div className="spread">
                    <div className="row">
                      <Coin asset={p.asset} size={32} />
                      <bdi dir="ltr">{shortSymbol(p.symbol)}</bdi>
                      <Kind kind={p.kind} />
                    </div>
                    <button
                      className="button compact outline"
                      disabled={!market.live || !c || !canEdit || p.expiry <= market.now}
                      onClick={() => c && open(c)}
                    >
                      بستن موقعیت
                    </button>
                  </div>
                  <div className="position-numbers">
                    <div>
                      حجم
                      <strong>
                        <bdi>
                          {num(p.quantity, 6)} {p.asset}
                        </bdi>
                      </strong>
                    </div>
                    <div>
                      قیمت ورود
                      <strong>
                        <Money value={p.entry} />
                      </strong>
                    </div>
                    <div>
                      قیمت خروج
                      <strong>
                        <Money value={q?.bid ?? null} />
                      </strong>
                    </div>
                    <div>
                      ارزش خالص
                      <strong>
                        <Money value={q?.value ?? null} />
                      </strong>
                    </div>
                    <div>
                      سود و زیان
                      <strong>
                        <Money value={q?.net ?? null} signed />
                      </strong>
                    </div>
                    <div>
                      حد ضرر / سود
                      <strong>
                        {fa(p.stop)}٪ / {fa(p.take)}٪
                      </strong>
                    </div>
                  </div>
                  <div className="spread caption">
                    <span>
                      {strategyNames[p.strategy]} • {stamp(p.openedAt)}
                    </span>
                    <span>سررسید: {jDate(p.expiry)}</span>
                  </div>
                  {!q && (
                    <Hint warning>
                      {p.expiry <= market.now
                        ? 'در انتظار نرخ رسمی تسویهٔ سررسید.'
                        : 'قیمت خروج تازه در دسترس نیست؛ ارزش حساب محاسبه نشده است.'}
                    </Hint>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <Empty
            icon={Layers}
            title="هنوز موقعیت بازی ندارید"
            desc="برای اولین خرید آزمایشی، یک قرارداد از بازار انتخاب کنید و هزینه و ریسک آن را بررسی کنید."
          >
            <NavLink className="button primary" to="/market">
              مشاهدهٔ قراردادها
              <ArrowLeft size={17} />
            </NavLink>
          </Empty>
        )}
      </section>
      <Hint>
        قیمت‌ها به USDC هستند. ارزش باز بر مبنای بهترین قیمت خرید، پس از کسر کارمزد خروج برآورد می‌شود. حدها
        فقط با صفحهٔ فعال و دادهٔ تازه بررسی می‌شوند و قیمت خروج تضمین نمی‌شود.
      </Hint>
      {ticket && <TradeDialog contract={ticket} close={() => open(null)} />}
    </div>
  );
}
