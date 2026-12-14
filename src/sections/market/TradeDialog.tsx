import { useEffect, useState, type ReactNode } from 'react';
import { Calculator, Minus, Plus, RefreshCw, ShieldCheck } from '@/shared/components/icons';
import { Hint, IconButton, Kind, Loading, Modal, Money, Pairs } from '@/shared/components/ui';
import type { Book, Contract, Signal } from '@/shared/domain/types';
import { useApp } from '@/shared/domain/store';
import { assetSymbols } from '@/shared/domain/types';
import { readBook } from '@/shared/utils/tsetmc';
import { fa, jDate, num, parseNumber, price, shortSymbol, time } from '@/shared/utils/format';
import { blackScholes, fee, fresh, portfolio, round } from '@/shared/domain/calc';
import { entryEstimate, entryRisk } from '@/shared/domain/risk';

function Depth({ book, c }: { book: Book; c: Contract }) {
  const [mode, select] = useState<'book' | 'greeks'>('book');
  const theory = book.iv
    ? blackScholes(
        c.kind,
        book.underlying,
        c.strike,
        Math.max(0, c.expiry - book.at) / (365 * 86400000),
        book.iv / 100,
        0.32,
      )
    : null;
  const g = book.greeks;
  return (
    <div className="stack order-depth">
      <div className="segments">
        <button aria-pressed={mode === 'book'} onClick={() => select('book')}>
          عمق بازار
        </button>
        <button aria-pressed={mode === 'greeks'} onClick={() => select('greeks')}>
          یونانی‌ها
        </button>
      </div>
      {mode === 'book' ? (
        <div>
          <table className="depth-table">
            <thead>
              <tr>
                <th>حجم</th>
                <th>خرید</th>
                <th>فروش</th>
                <th>حجم</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.max(book.bids.length, book.asks.length, 1) }, (_, i) => (
                <tr key={i}>
                  <td>{num(book.bids[i]?.[1], 5)}</td>
                  <td className="positive">{price(book.bids[i]?.[0])}</td>
                  <td className="negative">{price(book.asks[i]?.[0])}</td>
                  <td>{num(book.asks[i]?.[1], 5)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="caption">
            اندازهٔ هر قرارداد:{' '}
            <bdi>
              {fa(num(c.lot, 0))} سهم {assetSymbols[c.asset]}
            </bdi>{' '}
            • قیمت‌ها به ریال
          </p>
        </div>
      ) : (
        <>
          <Pairs
            items={[
              ['دلتا (Δ)', num(g?.delta, 6)],
              ['گاما (Γ)', num(g?.gamma, 8)],
              ['تتا (Θ)', num(g?.theta, 6)],
              ['وگا (ν)', num(g?.vega, 6)],
              ['رو (ρ)', num(g?.rho, 6)],
            ]}
          />
          {theory && (
            <div className="theory">
              <strong className="row">
                <Calculator size={16} />
                ارزش نظری: <Money value={theory.price} suffix />
              </strong>
              <p>مدل بلک–شولز با نرخ بدون ریسک ایران و IV بازار؛ قیمت اجرایی نیست.</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
export function TradeDialog({
  contract,
  close,
  signal,
}: {
  contract: Contract;
  close: () => void;
  signal?: Signal;
}) {
  const { data, market, submit, busy, canEdit } = useApp();
  const c = market.board.contracts.find(q => q.symbol === contract.symbol) ?? contract;
  const pos = data.positions.find(p => p.symbol === c.symbol);
  const [book, setBook] = useState<Book | null>(null);
  const [count, setCount] = useState(String(signal?.lots ?? 1));
  const [error, setError] = useState('');
  const [nonce, retry] = useState(0);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    let alive = true;
    setBook(null);
    setError('');
    setConfirm(false);
    if (!market.live) {
      setError('سفارش با دادهٔ آرشیوی مجاز نیست.');
      return;
    }
    readBook(c.symbol, market.board)
      .then(value => {
        if (alive) setBook(value);
      })
      .catch(() => {
        if (alive) setError('عمق زندهٔ بازار دریافت نشد.');
      });
    return () => {
      alive = false;
    };
  }, [c.symbol, nonce, market.live, market.board]);
  const lots = parseNumber(count),
    quantity = pos?.quantity ?? round(lots * c.lot);
  const level = pos ? book?.bids[0] : book?.asks[0];
  const sum = level && Number.isFinite(quantity) ? round(quantity * level[0]) : null;
  const commission = sum === null ? null : fee(sum, data.feePct);
  const debit = sum === null || commission === null ? null : round(sum + (pos ? -commission : commission));
  const now = Date.now();
  const estimate = !pos && level ? entryEstimate(data, c, lots, level[0]) : null;
  const dailyRisk = portfolio(data, market.board, now);
  const riskItems: [ReactNode, ReactNode][] = pos
    ? []
    : [
        ['زیان برآوردی در حد ضرر', <Money value={estimate?.plannedLoss ?? null} suffix />],
        ['حداکثر زیان (کل پرداختی)', <Money value={estimate?.maxLoss ?? null} suffix />],
        ['سر‌به‌سر تقریبی در سررسید', <Money value={estimate?.breakEven ?? null} suffix />],
        [
          'ماندهٔ سقف زیان روزانه',
          <Money
            value={dailyRisk.known ? Math.max(0, data.risk.maxDailyLoss - dailyRisk.losses) : null}
            suffix
          />,
        ],
      ];
  const reason = !canEdit
    ? 'این حساب فقط امکان مشاهده دارد.'
    : !market.live
      ? 'دادهٔ بازار تازه نیست.'
      : !book
        ? null
        : !fresh(book.at, now, 60000)
          ? 'عمق بازار را دوباره دریافت کنید.'
            : !level
              ? 'قیمت اجرایی در دسترس نیست.'
              : !Number.isFinite(level[0]) || level[0] <= 0 || !Number.isSafeInteger(level[1]) || level[1] <= 0
                ? 'قیمت یا حجم ردیف اول دفتر سفارش معتبر نیست.'
                : !pos && (book.bids[0]?.[1] ?? 0) < quantity
                  ? 'عمق خرید ردیف اول برای برآورد خروج کل حجم کافی نیست.'
                  : signal?.action === 'exit' && !pos
              ? 'این موقعیت دیگر باز نیست.'
              : signal && signal.action !== 'exit' && pos
                ? 'این قرارداد موقعیت باز دارد.'
                : c.expiry <= now
                  ? 'قرارداد منقضی شده است.'
                  : level[1] < quantity
                    ? 'حجم ردیف اول بازار کافی نیست.'
                    : pos
                      ? null
                      : entryRisk(data, market.board, c, lots, level[0], book.bids[0]?.[0] ?? 0, now);
  const go = async () => {
    if (busy || reason || !level) return;
    if (!confirm) {
      setConfirm(true);
      return;
    }
    const base = { symbol: c.symbol, signalId: signal?.id, limit: level[0] };
    const result = await submit(
      pos
        ? { ...base, side: 'sell', positionId: pos.id, reason: signal?.reason ?? 'بستن دستی' }
        : {
            ...base,
            side: 'buy',
            lots,
            strategy: signal?.strategy ?? 'manual',
            reason: signal?.reason ?? 'خرید دستی',
          },
    );
    if (result.ok) close();
    else {
      setConfirm(false);
      setError(result.message);
    }
  };
  return (
    <Modal
      title={pos ? 'بستن موقعیت آزمایشی' : 'سفارش آزمایشی'}
      onClose={() => {
        if (!busy) close();
      }}
      wide
      className="trade-dialog"
    >
      <div className="stack">
        <div className="ticket-title spread">
          <span className="row">
            <Kind kind={c.kind} />
            <bdi dir="ltr">{shortSymbol(c.symbol)}</bdi>
          </span>
          <span className="row muted small">
            {book && time(book.at, true)}
            <IconButton
              icon={RefreshCw}
              label="دریافت دوباره عمق بازار"
              size={16}
              disabled={busy}
              onClick={() => retry(n => n + 1)}
            />
          </span>
        </div>
        <Pairs
          items={[
            ['قیمت اعمال', <Money value={c.strike} suffix />],
            ['سررسید', `${jDate(c.expiry)}، ${time(c.expiry)}`],
            ['نوسان ضمنی', <bdi>{num(book?.iv ?? c.iv)}%</bdi>],
          ]}
        />
        {!book && !error && <Loading text="بررسی دفتر سفارش‌های بازار…" />}
        {book && (
          <div className="ticket-grid">
            <Depth book={book} c={c} />
            <div className="stack ticket-input">
              {!pos && (
                <div>
                  <label htmlFor="lots" className="small">
                    تعداد بسته
                  </label>
                  <div className="stepper" dir="ltr">
                    <IconButton
                      icon={Minus}
                      label="کاهش تعداد"
                      disabled={lots <= 1 || busy || confirm}
                      onClick={() => setCount(String(Math.max(1, (lots || 1) - 1)))}
                    />
                    <input
                      id="lots"
                      value={count}
                      autoComplete="off"
                      disabled={busy || confirm}
                      inputMode="numeric"
                      onChange={e => setCount(e.target.value)}
                    />
                    <IconButton
                      icon={Plus}
                      label="افزایش تعداد"
                      disabled={lots >= 10000 || busy || confirm}
                      onClick={() => setCount(String(Math.min(10000, (lots || 0) + 1)))}
                    />
                  </div>
                </div>
              )}
              <Pairs
                items={[
                  [
                    'حجم کل',
                    <bdi>
                      {fa(num(quantity, 0))} سهم {assetSymbols[c.asset]}
                    </bdi>,
                  ],
                  [pos ? 'حداقل قیمت فروش' : 'حداکثر قیمت خرید', <Money value={level?.[0] ?? null} />],
                  ['کارمزد آزمایشی', <Money value={commission} />],
                  [pos ? 'خالص دریافتی' : 'جمع پرداختی', <Money value={debit} suffix />],
                  [
                    'حد ضرر / سود',
                    `${fa(pos?.stop ?? data.risk.stop)}٪ / ${fa(pos?.take ?? data.risk.take)}٪`,
                  ],
                  ...riskItems,
                ]}
              />
            </div>
          </div>
        )}
        {error || reason ? (
          <Hint warning>{error || reason}</Hint>
        ) : (
          book && (
            <Hint>
              <div>
                {confirm
                  ? 'با تأیید شما، عمق بازار و ریسک دوباره بررسی و فقط سفارش آزمایشی ثبت می‌شود.'
                  : 'اجرا فقط در ردیف اول بازار و با کنترل ریسک انجام می‌شود. پایش حدها به باز بودن صفحه و اتصال نیاز دارد.'}
                {!pos && (
                  <p className="caption">
                    زیانِ حد ضرر برآوردی است و تضمین اجرا نیست؛ گپ قیمت یا کمبود نقدشوندگی می‌تواند زیان را تا
                    کل وجه پرداختی افزایش دهد.
                  </p>
                )}
              </div>
            </Hint>
          )
        )}
        <div className="actions">
          <button
            disabled={!!reason || !book || busy || !!error}
            className="button primary"
            onClick={() => void go()}
          >
            <ShieldCheck size={17} />
            {busy
              ? 'در حال بررسی…'
              : confirm
                ? pos
                  ? 'تأیید فروش آزمایشی'
                  : 'تأیید خرید آزمایشی'
                : 'بررسی سفارش'}
          </button>
          <button
            className="button outline"
            disabled={busy}
            onClick={() => (confirm ? setConfirm(false) : close())}
          >
            {confirm ? 'بازگشت' : 'انصراف'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
