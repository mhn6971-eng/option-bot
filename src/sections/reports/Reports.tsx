import { useMemo, useState } from 'react';
import { ChartLine, Coins, FileDown, FileSpreadsheet, Layers, Radio, Send } from '@/shared/components/icons';
import { Money } from '@/shared/components/ui';
import { Summary } from '@/shared/components/Summary';
import { useApp } from '@/shared/domain/store';
import { report } from '@/shared/domain/ledger';
import { dayKey, fa, jDate } from '@/shared/utils/format';
import { sendToBale, dailyMessage } from '@/shared/utils/bale';
import { LedgerTable } from '../orders/Ledger';

export function Reports() {
  const { data, market, notice, notebook } = useApp();
  const session = notebook.book.session;
  const [days, select] = useState<1 | 7>(1);
  const [busy, setBusy] = useState(false);
  const { now } = market;
  const r = useMemo(() => report(data, now, days), [data, now, days]);
  async function download(format: 'pdf' | 'xlsx') {
    setBusy(true);
    try {
      const bytes =
        format === 'xlsx'
          ? (await import('@/shared/utils/excel')).buildExcel(r)
          : await (await import('@/shared/utils/pdf')).buildPDF(r);
      const type =
        format === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `option-bot-${dayKey(now)}-${days}d.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      notice({ ok: true, message: 'فایل گزارش آماده شد.' });
    } catch {
      notice({ ok: false, message: 'ساخت فایل انجام نشد. اتصال و فضای ذخیره را بررسی کنید.' });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <div className="panel section-head report-head">
        <div>
          <div className="segments">
            <button onClick={() => select(1)} aria-pressed={days === 1}>
              امروز
            </button>
            <button onClick={() => select(7)} aria-pressed={days === 7}>
              ۷ روز اخیر
            </button>
          </div>
          <p>
            {days === 7 && `${jDate(now - 6 * 86400000)} تا `}
            {jDate(now)} • زمان تهران
          </p>
        </div>
        <div className="actions">
          {session?.canNotify && days === 1 && (
            <button
              className="button outline"
              onClick={() =>
                void sendToBale(session, dailyMessage(r))
                  .then(() => notice({ ok: true, message: 'گزارش به بله ارسال شد.' }))
                  .catch(() => notice({ ok: false, message: 'ارسال گزارش ناموفق بود.' }))
              }
            >
              <Send size={16} />
              ارسال به بله
            </button>
          )}
          <button disabled={busy} className="button outline" onClick={() => void download('xlsx')}>
            <FileSpreadsheet size={17} />
            خروجی اکسل
          </button>
          <button disabled={busy} className="button primary" onClick={() => void download('pdf')}>
            <FileDown size={17} />
            دریافت PDF
          </button>
        </div>
      </div>
      <Summary
        metrics={[
          {
            title: 'سود و زیان محقق‌شده',
            icon: ChartLine,
            color: 'mint',
            value: <Money value={r.pnl} signed suffix />,
          },
          { title: 'کارمزد بازه', icon: Coins, color: 'amber', value: <Money value={r.fees} suffix /> },
          { title: 'سفارش اجراشده', icon: Layers, color: 'blue', value: fa(r.filled) },
          { title: 'سیگنال‌ها', icon: Radio, color: 'lilac', value: fa(r.signalCount) },
        ]}
      />
      <section className="panel">
        <div className="section-head">
          <div>
            <h2>جزئیات دوره</h2>
            <p>
              {fa(r.closed)} موقعیت بسته‌شده • {fa(r.rejected)} سفارش ردشده • مبالغ به ریال
            </p>
          </div>
        </div>
        <LedgerTable key={days} lines={r.lines} />
      </section>
    </div>
  );
}
