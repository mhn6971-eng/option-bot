import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { usePathname } from 'expo-router';
import {
  Activity,
  ArrowLeft,
  Bell,
  BookOpenText,
  Bot,
  CalendarDays,
  ChartCandlestick,
  ChartColumn,
  ChartNoAxesCombined,
  CheckCheck,
  ChevronLeft,
  CircleAlert,
  CircleCheck,
  FlaskConical,
  LayoutDashboard,
  Layers,
  Menu,
  Pause,
  Play,
  Radio,
  Radar,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from './icons';
import type { LucideIcon } from './icons';
import { Brand } from './Coin';
import { Empty, Hint, IconButton, Modal, NavLink, Pairs } from './ui';
import type { Path } from './ui';
import { useApp } from '../domain/store';
import { roles } from '../domain/auth';
import { fa, fullDate, price, stamp, time } from '../utils/format';
import { assetSymbols, strategyNames } from '../domain/types';
import { describe } from '../domain/ledger';

const pages: { to: Path; label: string; icon: LucideIcon }[] = [
  { to: '/', label: 'داشبورد', icon: LayoutDashboard },
  { to: '/iran', label: 'زنجیره و محاسبه‌گر', icon: ChartNoAxesCombined },
  { to: '/market', label: 'بازار اختیار', icon: ChartCandlestick },
  { to: '/opportunities', label: 'فرصت‌های بازار', icon: Radar },
  { to: '/expert', label: 'کارشناس نماد و آپشن', icon: Sparkles },
  { to: '/positions', label: 'موقعیت‌ها', icon: Layers },
  { to: '/orders', label: 'دفتر معاملات', icon: BookOpenText },
  { to: '/strategies', label: 'استراتژی‌ها', icon: Bot },
  { to: '/signals', label: 'سیگنال‌ها', icon: Radio },
  { to: '/risk', label: 'مدیریت ریسک', icon: ShieldCheck },
  { to: '/reports', label: 'گزارش‌ها', icon: ChartColumn },
  { to: '/settings', label: 'تنظیمات', icon: Settings },
];
function Sidebar({ path, drawer, close }: { path: string; drawer: boolean; close: () => void }) {
  const { market, data, notebook, running } = useApp();
  const session = notebook.book.session;
  return (
    <>
      {drawer && <button aria-label="بستن منو" className="scrim" onClick={close} />}
      <aside className={`sidebar ${drawer ? 'show' : ''}`}>
        <div className="side-logo">
          <NavLink to="/" onClick={close}>
            <Brand />
          </NavLink>
          <IconButton icon={X} label="بستن منو" className="mobile-only" onClick={close} />
        </div>
        <nav className="main-nav" aria-label="منوی اصلی">
          {pages.map(({ to, label, icon: Icon }, index) => (
            <div key={to}>
              {(index === 5 || index === 9) && <div className="nav-divider" />}
              <NavLink
                title={label}
                to={to}
                onClick={close}
                className={`nav-item ${to === path ? 'current' : ''}`}
                current={to === path}
              >
                <Icon size={21} />
                <span>{label}</span>
                {to === '/positions' && data.positions.length > 0 && (
                  <b className="nav-count">{fa(data.positions.length)}</b>
                )}
              </NavLink>
            </div>
          ))}
        </nav>
        <div className="sidebar-end">
          <div className="market-status">
            <div className="spread">
              <span className="row">
                <span className={`pulse-dot ${market.live ? 'online' : ''}`} />
                {market.live
                  ? 'بازار متصل است'
                  : market.state === 'loading'
                    ? 'در حال اتصال'
                    : 'بازار آفلاین است'}
              </span>
              <IconButton
                icon={RefreshCw}
                size={15}
                label="به‌روزرسانی بازار"
                disabled={market.refreshing}
                className={market.refreshing ? 'rotating' : ''}
                onClick={() => void market.refresh()}
              />
            </div>
            <div className="spread source-line">
              <span>بورس ایران (TSETMC)</span>
              <span>{market.board.at ? time(market.board.at, true) : '—'}</span>
            </div>
            <div className="spread robot-line">
              <span className="row">
                <Activity size={15} />
                وضعیت ربات
              </span>
              <strong className={running ? 'positive' : ''}>{running ? 'فعال' : 'متوقف'}</strong>
            </div>
          </div>
          <NavLink className="profile" to="/settings" onClick={close} title="تنظیمات حساب">
            <span className="avatar">
              <UserRound size={21} />
            </span>
            <div>
              <strong>{session ? session.account : 'حساب محلی'}</strong>
              <small>{roles[session?.role ?? 'manager']}</small>
            </div>
            <ChevronLeft size={17} />
          </NavLink>
        </div>
      </aside>
    </>
  );
}
function BotStart({ close }: { close: () => void }) {
  const { data, market, canEdit, start, halt } = useApp();
  const enabled = data.strategies.filter(s => s.enabled);
  const blocked = !canEdit
    ? 'امکان تغییر این دفتر وجود ندارد.'
    : !enabled.length
      ? 'یک استراتژی را در بخش استراتژی‌ها فعال کنید.'
      : halt || (!market.historyLive ? 'تاریخچهٔ زنده در دسترس نیست.' : null);
  return (
    <Modal title="شروع ربات آزمایشی" onClose={close}>
      <div className="stack">
        <Hint>
          فقط با اعتبار آزمایشی معامله می‌شود. اجرای خودکار و پایش حدها فقط هنگام باز و فعال بودن همین صفحه و
          اتصال به بازار انجام می‌شود.
        </Hint>
        <Pairs
          items={[
            [
              'استراتژی‌های فعال',
              enabled.map(s => `${strategyNames[s.id]} (${assetSymbols[s.asset]})`).join('، ') || '—',
            ],
            ['منبع داده', 'بورس ایران (TSETMC)'],
            ['سقف هر سفارش', <bdi>{price(data.risk.maxTrade)} ریال</bdi>],
            ['بیشترین زیان روزانه', <bdi>{price(data.risk.maxDailyLoss)} ریال</bdi>],
            ['حد ضرر / حد سود', `${fa(data.risk.stop)}٪ / ${fa(data.risk.take)}٪`],
          ]}
        />
        {blocked && <Hint warning>{blocked}</Hint>}
        <div className="actions">
          <button
            className="button primary"
            disabled={!!blocked}
            onClick={() => {
              if (start().ok) close();
            }}
          >
            <Play size={17} />
            تأیید و شروع
          </button>
          <NavLink className="button outline" to="/strategies" onClick={close}>
            تنظیم استراتژی‌ها
          </NavLink>
        </div>
      </div>
    </Modal>
  );
}
function Notifications({ close }: { close: () => void }) {
  const { lines, markRead, lastRead } = useApp();
  return (
    <Modal title="اعلان‌ها" onClose={close}>
      <div className="stack">
        {lines.length > 0 ? (
          <>
            <button className="text-button" onClick={markRead}>
              <CheckCheck size={16} />
              علامت‌گذاری همه به‌عنوان خوانده‌شده
            </button>
            <div className="notice-list">
              {lines.slice(0, 20).map(l => (
                <div className={`notice-row ${l.at > lastRead ? 'unread' : ''}`} key={l.id}>
                  <strong>{describe(l)}</strong>
                  <span>{stamp(l.at)}</span>
                </div>
              ))}
            </div>
            <NavLink to="/orders" className="text-button" onClick={close}>
              دفتر کامل معاملات
              <ArrowLeft size={16} />
            </NavLink>
          </>
        ) : (
          <Empty
            icon={Bell}
            title="اعلان جدیدی ندارید"
            desc="سیگنال‌ها، وضعیت سفارش‌ها و هشدارهای ریسک اینجا ثبت می‌شوند."
          />
        )}
      </div>
    </Modal>
  );
}
export function Shell({ children }: { children: ReactNode }) {
  const { market, notebook, lines, running, stop, toast, setToast, lastRead, updater } = useApp();
  const raw =
    usePathname()
      .replace(/\.html$/, '')
      .replace(/\/$/, '') || '/';
  const page =
    pages.find(p => p.to === raw) ?? pages.find(p => p.to !== '/' && raw.endsWith(p.to)) ?? pages[0];
  const [dialog, setDialog] = useState<'start' | 'notices' | 'drawer' | null>(null);
  const close = () => setDialog(null);
  useEffect(() => {
    document.documentElement.dir = 'rtl';
    document.documentElement.lang = 'fa';
    document.title = page.label + ' | محسن‌بات';
    window.scrollTo(0, 0);
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDialog(null);
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [page]);
  return (
    <View nativeID="app-shell" style={{ flex: 1, minWidth: 0 }}>
      <div className="app-frame" dir="rtl">
        <Sidebar path={page.to} drawer={dialog === 'drawer'} close={close} />
        <header className="topbar">
          <div className="bar-inner">
            <div className="bar-title row">
              <IconButton
                icon={Menu}
                className="mobile-only"
                label="باز کردن منو"
                onClick={() => setDialog('drawer')}
              />
              <h1>{page.label}</h1>
              <span className="paper-tag">
                <FlaskConical size={15} />
                آزمایشی
              </span>
            </div>
            <div className="bar-controls row">
              <span className="today">
                <CalendarDays size={17} />
                {fullDate(market.now)}
              </span>
              <span className="bell-wrap">
                <IconButton
                  className="bell"
                  icon={Bell}
                  size={20}
                  label="اعلان‌ها"
                  onClick={() => setDialog('notices')}
                />
                {lines[0]?.at > lastRead && <i />}
              </span>
              <button
                className={`button robot-button ${running ? 'stop' : 'primary'}`}
                onClick={() => (running ? stop() : setDialog('start'))}
              >
                {running ? (
                  <>
                    <Pause size={17} />
                    توقف ربات
                  </>
                ) : (
                  <>
                    <Play size={16} />
                    شروع ربات
                  </>
                )}
              </button>
            </div>
          </div>
        </header>
        <main className="workspace">
          {updater.hasUpdate && (
            <div className="offline-row update-row" role="status">
              <span>
                نسخهٔ تازهٔ محسن‌بات{updater.remoteVersion ? ` (${updater.remoteVersion})` : ''} آمادهٔ نصب
                است.
              </span>
              <button className="button primary" disabled={running} onClick={() => void updater.applyNow()}>
                {running ? 'ابتدا ربات را متوقف کنید' : 'نصب و بازخوانی اکنون'}
              </button>
            </div>
          )}
          {notebook.hydrated && notebook.book.locked && (
            <Hint warning>
              دفتر در برگهٔ دیگری تغییر کرده یا حافظه در دسترس نیست. معامله متوقف است؛ پیش از ادامه صفحه را
              دوباره بارگذاری کنید.
            </Hint>
          )}
          {!market.live && market.state !== 'loading' && (
            <div className="offline-row" role="status">
              <span>
                {market.board.at > 0
                  ? `بورس ایران در دسترس نیست. آخرین دادهٔ ذخیره‌شده: ${stamp(market.board.at)} • فقط برای مشاهده`
                  : 'در انتظار اتصال به دادهٔ زندهٔ بورس ایران (TSETMC) • برای شروع، رلهٔ محلی را اجرا یا فایل JSON بورس را وارد کنید'}
                {market.error && <small className="caption">جزئیات: {market.error}</small>}
              </span>
              <div className="row" style={{ gap: 8 }}>
                <NavLink to="/iran" className="text-button">
                  تنظیم اتصال بورس
                </NavLink>
                <button onClick={() => void market.refresh()} disabled={market.refreshing}>
                  تلاش دوباره
                </button>
              </div>
            </div>
          )}
          {children}
        </main>
        {dialog === 'start' && <BotStart close={close} />}
        {dialog === 'notices' && <Notifications close={close} />}
        {toast && (
          <div className={`toast ${toast.ok ? '' : 'error'}`} role="status">
            {toast.ok ? <CircleCheck size={20} /> : <CircleAlert size={20} />}
            <span>{toast.message}</span>
            <IconButton icon={X} size={16} label="بستن پیام" onClick={() => setToast(null)} />
          </div>
        )}
      </div>
    </View>
  );
}
