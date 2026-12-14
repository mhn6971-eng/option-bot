import { useState } from 'react';
import {
  Bell,
  Cloud,
  Database,
  FlaskConical,
  LockKeyhole,
  LogOut,
  RefreshCw,
  Save,
  Send,
  Wallet,
} from '@/shared/components/icons';
import { Field, Hint, NumberField, Pairs, Toggle } from '@/shared/components/ui';
import { useApp } from '@/shared/domain/store';
import { roles } from '@/shared/domain/auth';
import type { Display } from '@/shared/domain/types';
import { fa, parseNumber, stamp, unitNames } from '@/shared/utils/format';
import { connectSchema } from '@/shared/utils/cloud';
import { sendToBale } from '@/shared/utils/bale';

function PaperSettings() {
  const { data, configure, canEdit, running, busy } = useApp();
  const [capital, setCapital] = useState(String(data.capital));
  const [commission, setCommission] = useState(String(data.feePct));
  const fixed = !!(data.positions.length || data.trades.length);
  const disabled = !canEdit || fixed || running || busy;
  return (
    <section className="panel settings-card stack">
      <div className="row">
        <span className="stat-icon mint">
          <Wallet size={20} />
        </span>
        <h2>حساب آزمایشی</h2>
      </div>
      <div className="setting-line">
        <div>
          <strong className="row">
            <FlaskConical size={17} />
            معاملهٔ آزمایشی
          </strong>
          <p>بدون اتصال به کیف پول و ثبت سفارش واقعی</p>
        </div>
        <span className="tag ok">فعال</span>
      </div>
      <div className="form-grid">
        <NumberField
          label="سرمایهٔ اولیه"
          unit="USDC"
          value={capital}
          onChange={setCapital}
          disabled={disabled}
        />
        <NumberField
          label="کارمزد هر سمت"
          unit="٪"
          value={commission}
          onChange={setCommission}
          disabled={disabled}
        />
      </div>
      <p className="caption">
        {fixed
          ? 'برای حفظ صحت دفتر، سرمایه و کارمزد پس از اولین خرید ثابت می‌مانند.'
          : 'کارمزد شبیه‌سازی درصدی از ارزش حق اختیار است؛ تعرفهٔ واقعی کارگزار نیست. سرمایه باید حداقل برابر سقف هر معامله و سقف زیان روزانه باشد.'}
      </p>
      {!fixed && (
        <button
          className="button primary fit"
          disabled={disabled}
          onClick={() =>
            configure(
              { capital: parseNumber(capital), feePct: parseNumber(commission) },
              `تغییر سرمایه به ${parseNumber(capital)} و کارمزد آزمایشی به ${parseNumber(commission)}٪`,
            )
          }
        >
          <Save size={16} />
          ذخیرهٔ حساب
        </button>
      )}
    </section>
  );
}
function DisplaySettings() {
  const { display, setUnit } = useApp();
  const [unit, choose] = useState<Display['unit']>(display.unit);
  const [rate, setRate] = useState(display.rials ? String(display.rials) : '');
  return (
    <section className="panel settings-card stack">
      <div className="row">
        <span className="stat-icon blue">
          <Database size={20} />
        </span>
        <h2>نمایش موجودی</h2>
      </div>
      <div className="form-grid">
        <Field label="واحد کارت‌های حساب">
          <select value={unit} onChange={e => choose(e.target.value as Display['unit'])}>
            {Object.entries(unitNames).map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        {unit !== 'USDC' && (
          <NumberField label="نرخ مرجع هر USDC" unit="ریال" value={rate} onChange={setRate} />
        )}
      </div>
      <p className="caption">
        تبدیل به ریال یا تومان فقط برای نمایش، با نرخ مرجع خودتان است. اجرای آزمایشی، سقف‌ها و دفتر معاملات
        همیشه به USDC محاسبه می‌شوند.
      </p>
      <button
        className="button outline fit"
        onClick={() => setUnit({ unit, rials: unit === 'USDC' ? 0 : parseNumber(rate) })}
      >
        <Save size={16} />
        ذخیرهٔ واحد
      </button>
    </section>
  );
}
function CloudSettings() {
  const { notebook, running, busy, notice } = useApp();
  const { book, state, connect, disconnect, sync } = notebook;
  const { session, record } = book;
  const [url, setUrl] = useState(''),
    [key, setKey] = useState(''),
    [token, setToken] = useState('');
  const [copy, check] = useState(false);
  const disabled = busy || running || state === 'syncing';
  async function signIn() {
    const c = connectSchema.safeParse({ url, key, token });
    if (!c.success) {
      notice({ ok: false, message: 'آدرس HTTPS پروژه، کلید عمومی و توکن اختصاصی معتبر وارد کنید.' });
      return;
    }
    const result = await connect(c.data, undefined, copy);
    if (result.ok) {
      setToken('');
      setKey('');
      check(false);
    }
    notice(result);
  }
  return (
    <section className="panel settings-card stack">
      <div className="spread">
        <div className="row">
          <span className="stat-icon blue">
            <Cloud size={20} />
          </span>
          <h2>همگام‌سازی ابری</h2>
        </div>
        <span className={`tag ${state === 'error' ? 'bad' : session ? 'ok' : ''}`}>
          {state === 'syncing'
            ? 'در حال اتصال'
            : state === 'error'
              ? 'خطای اتصال'
              : session
                ? record.dirty
                  ? 'در صف ارسال'
                  : 'متصل'
                : 'محلی'}
        </span>
      </div>
      {session ? (
        <>
          <Pairs
            items={[
              ['نقش', roles[session.role]],
              ['نسخهٔ دفتر', fa(record.revision)],
              ['حساب', <bdi>{session.account}</bdi>],
            ]}
          />
          {session.accounts.length > 1 && (
            <Field label="انتخاب دفتر">
              <select
                disabled={disabled || record.dirty}
                value={session.account}
                onChange={e => void connect(session.credentials, e.target.value).then(notice)}
              >
                {session.accounts.map(a => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </Field>
          )}
          <Hint>
            همگام‌سازی خودکار فعال است. با بستن صفحه، اطلاعات ورود از حافظه حذف و دفتر محلی جداگانه نمایش داده
            می‌شود.
          </Hint>
          <div className="actions">
            <button className="button primary" disabled={disabled} onClick={() => void sync().then(notice)}>
              <RefreshCw size={16} />
              همگام‌سازی
            </button>
            <button className="button outline" disabled={disabled} onClick={() => notice(disconnect())}>
              <LogOut size={16} />
              خروج از حساب
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="caption">
            اختیاری؛ تنها برای درگاه اختصاصی همین ربات. دفتر محلی از حساب ابری جداست. اطلاعات اتصال فقط در
            حافظهٔ همین صفحه می‌ماند.
          </p>
          <Field label="آدرس پروژهٔ اختصاصی Supabase">
            <input
              dir="ltr"
              type="url"
              autoComplete="off"
              value={url}
              onChange={e => setUrl(e.target.value)}
              placeholder="https://….supabase.co"
            />
          </Field>
          <Field label="کلید عمومی (Publishable)">
            <input
              dir="ltr"
              type="password"
              autoComplete="new-password"
              value={key}
              onChange={e => setKey(e.target.value)}
              placeholder="sb_publishable_…"
            />
          </Field>
          <Field label="توکن همگام‌سازی">
            <input
              dir="ltr"
              type="password"
              autoComplete="new-password"
              value={token}
              onChange={e => setToken(e.target.value)}
              placeholder="حداقل ۲۴ نویسه"
            />
          </Field>
          <label className="row small">
            <input type="checkbox" checked={copy} onChange={e => check(e.target.checked)} />
            فقط اگر سرور خالی است، نسخهٔ محلی را ارسال کن.
          </label>
          <button className="button primary fit" disabled={disabled} onClick={() => void signIn()}>
            <Cloud size={17} />
            اتصال به دفتر ابری
          </button>
        </>
      )}
    </section>
  );
}
function NotificationsSettings() {
  const { notebook, bale, setBale, notice } = useApp();
  const session = notebook.book.session;
  async function test() {
    if (!session) return;
    try {
      await sendToBale(session, 'آزمایش اتصال ربات آپشن • حساب آزمایشی');
      notice({ ok: true, message: 'پیام آزمایشی ارسال شد.' });
    } catch {
      notice({ ok: false, message: 'درگاه بله پاسخ نداد.' });
    }
  }
  return (
    <section className="panel settings-card stack">
      <div className="row">
        <span className="stat-icon lilac">
          <Bell size={20} />
        </span>
        <h2>اعلان‌های بله</h2>
      </div>
      <div className="setting-line">
        <strong>ارسال اعلان‌ها در این نشست</strong>
        <Toggle label="ارسال اعلان بله" checked={bale} disabled={!session?.canNotify} onChange={setBale} />
      </div>
      <p className="caption">
        {session?.canNotify
          ? 'سیگنال، نتیجهٔ سفارش و هشدار ریسک ارسال می‌شود. پس از ساعت ۲۰ به وقت تهران، گزارش روزانه با فعال بودن صفحه ارسال می‌شود.'
          : 'ابتدا درگاه همگام‌سازی و شناسهٔ گفت‌وگو را روی سرور اختصاصی ربات فعال کنید. توکن بله در مرورگر یا کد برنامه ذخیره نمی‌شود.'}
      </p>
      {session?.canNotify && (
        <button className="button outline fit" onClick={() => void test()}>
          <Send size={16} />
          ارسال پیام آزمایشی
        </button>
      )}
    </section>
  );
}
export function Settings() {
  const { market, notebook } = useApp();
  return (
    <div className="settings-grid">
      <div className="stack">
        <PaperSettings key={notebook.book.scope} />
        <section className="panel settings-card stack">
          <div className="spread">
            <div className="row">
              <span className={`pulse-dot ${market.live ? 'online' : ''}`} />
              <h2>منبع دادهٔ بازار</h2>
            </div>
            <bdi className="tag">Deribit</bdi>
          </div>
          <Pairs
            items={[
              [
                'وضعیت',
                market.live
                  ? 'متصل • فقط خواندنی'
                  : market.state === 'loading'
                    ? 'در حال اتصال'
                    : 'دادهٔ ذخیره‌شده',
              ],
              ['زمان آخرین قیمت', stamp(market.board.at)],
              ['به‌روزرسانی بازار', 'هر ۳۰ ثانیه در صفحهٔ فعال'],
              ['نمودار پایه', 'قرارداد دائمی USDC'],
              ['بازار اختیار', 'اختیار خطی USDC'],
            ]}
          />
          <button className="text-button" disabled={market.refreshing} onClick={() => void market.refresh()}>
            <RefreshCw size={16} />
            دریافت قیمت‌های تازه
          </button>
          <div className="setting-line">
            <div>
              <strong className="row">
                <LockKeyhole size={16} />
                معامله با پول واقعی
              </strong>
              <p>اتصال به کارگزار و تأیید صریح لازم است. این نسخه هیچ مسیر ارسال سفارش واقعی ندارد.</p>
            </div>
            <span className="tag">غیرفعال</span>
          </div>
        </section>
        <DisplaySettings />
      </div>
      <div className="stack">
        <CloudSettings />
        <NotificationsSettings />
      </div>
    </div>
  );
}
