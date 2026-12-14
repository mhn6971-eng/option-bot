import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useNotebook } from './auth';
import { useMarket } from './market';
import { dataSchema, displaySchema } from './types';
import type { ActionResult, AppData, Display, LogEvent, Signal } from './types';
import { defaultDisplay } from './seed';
import { loadDisplay, preference } from './storage';
import { execute, settle } from './engine';
import type { Intent } from './engine';
import { delivery, readBook } from '../utils/tsetmc';
import { fresh, portfolio } from './calc';
import { entryHalt, exitTrigger } from './risk';
import { scan } from './strategies';
import { addEvent, describe, ledger, report } from './ledger';
import { dayKey, timeZone } from '../utils/format';
import { dailyMessage, sendToBale } from '../utils/bale';
import { loadSavedCloud } from '../utils/cloud';
import { APP_VERSION, AUTO_UPDATE_ENABLED, applyAppUpdate, checkAppUpdate } from '../utils/updater';

const uid = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
const refuse = (message: string): ActionResult => ({ ok: false, message });
const success = (message: string): ActionResult => ({ ok: true, message });
const sourceError = 'قیمت زنده در دسترس نیست؛ سفارش اجرا نشد.';
const saveError = 'دفتر فقط خواندنی است یا ذخیره انجام نشد.';
function useService() {
  const notebook = useNotebook();
  const { book, change, ref, canEdit, connect, hydrated } = notebook;
  const data = book.record.data;
  const market = useMarket(book.session?.credentials);
  const { board, now, latest, live, state } = market;
  const [display, setDisplay] = useState<Display>(defaultDisplay);
  const [running, setRunning] = useState(false);
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const trading = useRef(false);
  const [toast, setToast] = useState<ActionResult | null>(null);
  const [bale, setBale] = useState(false);
  const [lastRead, setLastRead] = useState(0);
  const [hidden, setHidden] = useState(false);
  const autoConnected = useRef(false);

  // Mandatory PWA self-updates are enabled by default and cannot be accidentally disabled.
  const autoUpdate = AUTO_UPDATE_ENABLED;
  const [hasUpdate, setHasUpdate] = useState(false);
  const [remoteVersion, setRemoteVersion] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState(0);

  const notice = useCallback((r: ActionResult) => {
    setToast(r);
    return r;
  }, []);

  const applyNow = useCallback(async () => {
    if (active.current || trading.current) return;
    await applyAppUpdate();
  }, []);

  const checkNow = useCallback(
    async (silent = false) => {
      setCheckingUpdate(true);
      const res = await checkAppUpdate();
      setCheckingUpdate(false);
      setLastCheckedAt(res.checkedAt);
      if (res.remote?.version) setRemoteVersion(res.remote.version);
      if (res.hasUpdate) {
        setHasUpdate(true);
        if (AUTO_UPDATE_ENABLED && !active.current && !trading.current) {
          await applyAppUpdate();
          return res;
        }
        if (!silent) notice(success('نسخهٔ جدید محسن‌بات آمادهٔ نصب است.'));
      } else if (!silent) {
        notice(res.error ? refuse(res.error) : success('برنامه روی آخرین نسخه است.'));
      }
      return res;
    },
    [notice],
  );

  useEffect(() => {
    const onSwReady = () => {
      setHasUpdate(true);
      if (AUTO_UPDATE_ENABLED && !active.current && !trading.current) void applyAppUpdate();
    };
    window.addEventListener('option-bot:update-ready', onSwReady);
    const initialTimer = window.setTimeout(() => void checkNow(true), 4000);
    const interval = window.setInterval(() => {
      if (!document.hidden) void checkNow(true);
    }, 60000);
    const onFocus = () => {
      if (!document.hidden) void checkNow(true);
    };
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onFocus);
    window.addEventListener('online', onFocus);
    return () => {
      window.removeEventListener('option-bot:update-ready', onSwReady);
      clearTimeout(initialTimer);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onFocus);
      window.removeEventListener('online', onFocus);
    };
  }, [checkNow]);

  // Defer a ready update while the paper bot runs, then install it as soon as the user stops.
  useEffect(() => {
    if (AUTO_UPDATE_ENABLED && hasUpdate && !running && !busy && !active.current && !trading.current)
      void applyNow();
  }, [hasUpdate, running, busy, applyNow]);

  useEffect(() => {
    if (!hydrated || autoConnected.current || book.session) return;
    autoConnected.current = true;
    const saved = loadSavedCloud();
    if (saved.rememberToken && saved.token && saved.url && saved.key) {
      void connect({ url: saved.url, key: saved.key, token: saved.token });
    }
  }, [hydrated, book.session, connect]);
  const lines = useMemo(() => ledger(data), [data]);
  const account = useMemo(
    () => portfolio(data, live ? board : { ...board, contracts: [] }, now),
    [data, board, live, now],
  );
  const halt = live ? entryHalt(data, board, now) : sourceError;
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(null), 4800);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    setDisplay(loadDisplay());
    setLastRead(Number(preference('lastRead')) || 0);
  }, []);
  useEffect(() => {
    active.current = false;
    setRunning(false);
    setBale(false);
  }, [book.scope, canEdit]);
  const markRead = () => {
    const at = Date.now();
    preference('lastRead', String(at));
    setLastRead(at);
  };
  const send = useCallback(
    (text: string) => {
      const session = ref.current.session;
      if (!bale || !session?.canNotify) return;
      void sendToBale(session, text).catch(() => notice(refuse('ارسال اعلان به بله انجام نشد.')));
    },
    [bale, notice, ref],
  );
  const log = useCallback(
    (kind: LogEvent['kind'], message: string) => {
      const prev = ref.current.record.data.events[0];
      if (prev?.message === message && Date.now() - prev.at < 120000) return;
      const id = uid(),
        at = Date.now();
      if (change(d => addEvent(d, kind, message, at, id)) && (kind === 'risk' || kind === 'error'))
        send(message);
    },
    [change, ref, send],
  );
  const configure = useCallback(
    (partial: Partial<Pick<AppData, 'risk' | 'strategies' | 'capital' | 'feePct'>>, message: string) => {
      const current = ref.current.record.data;
      if (active.current || trading.current)
        return notice(refuse('برای تغییر تنظیمات، ربات را متوقف کنید و منتظر پایان سفارش بمانید.'));
      if (
        ((partial.capital !== undefined && current.capital !== partial.capital) ||
          (partial.feePct !== undefined && current.feePct !== partial.feePct)) &&
        (current.positions.length || current.trades.length)
      )
        return notice(refuse('پس از اولین معامله نمی‌توان سرمایه یا نرخ کارمزد را تغییر داد.'));
      const parsed = dataSchema.safeParse({ ...current, ...partial });
      if (!parsed.success)
        return notice(refuse('مقادیر واردشده معتبر نیستند. سقف‌ها نباید از سرمایه بیشتر باشند.'));
      const ok = change(() => addEvent(parsed.data, 'config', message, Date.now(), uid()));
      return notice(ok ? success(message) : refuse(saveError));
    },
    [notice, ref, change],
  );
  const setUnit = (unit: Display) => {
    const safe = displaySchema.safeParse(unit);
    if (!safe.success) return notice(refuse('واحد نمایش انتخاب‌شده معتبر نیست.'));
    setDisplay(safe.data);
    preference('unit', JSON.stringify(safe.data));
    return notice(success('واحد نمایش حساب ذخیره شد.'));
  };
  const stop = useCallback(
    (message = 'ربات متوقف شد. بررسی حدهای خروج ادامه دارد.', risk = false) => {
      if (!active.current) return;
      active.current = false;
      setRunning(false);
      log(risk ? 'risk' : 'system', message);
      notice({ ok: !risk, message });
    },
    [log, notice],
  );
  const start = () => {
    if (!canEdit) return notice(refuse(saveError));
    if (!data.strategies.some(s => s.enabled)) return notice(refuse('ابتدا یک استراتژی فعال کنید.'));
    if (halt || !market.historyLive) return notice(refuse(halt ?? 'تاریخچهٔ تازه دریافت نشده است.'));
    active.current = true;
    setRunning(true);
    log('system', 'اجرای خودکار آزمایشی آغاز شد.');
    return notice(success('ربات در حالت آزمایشی فعال شد.'));
  };
  const submit = useCallback(
    async (intent: Intent, mode: 'manual' | 'strategy' | 'risk' = 'manual'): Promise<ActionResult> => {
      if (trading.current) return notice(refuse('در حال بررسی یک سفارش دیگر هستید.'));
      if (!canEdit) return notice(refuse(saveError));
      const scope = ref.current.scope;
      setBusy(true);
      trading.current = true;
      try {
        const book =
          latest.current.state === 'live'
            ? await readBook(intent.symbol, latest.current.board).catch(() => null)
            : null;
        if (ref.current.scope !== scope || (mode === 'strategy' && (!active.current || document.hidden)))
          return refuse('درخواست لغو شد.');
        const feed = latest.current;
        const current = ref.current.record.data;
        const result = execute(
          current,
          feed.board,
          intent,
          feed.state === 'live' ? book : null,
          Date.now(),
          uid(),
        );
        if (!change(() => result.data)) return notice(refuse(saveError));
        const filled = result.order.status === 'filled';
        const message = filled
          ? intent.side === 'buy'
            ? 'خرید آزمایشی ثبت شد.'
            : `موقعیت بسته شد؛ ${intent.reason}`
          : result.order.reason;
        send(describe(ledger(result.data).find(line => line.id === result.order.id)!));
        if (!filled && mode === 'strategy') stop(`توقف ربات: ${message}`, true);
        return notice({ ok: filled, message });
      } finally {
        trading.current = false;
        setBusy(false);
      }
    },
    [canEdit, change, latest, ref, send, notice, stop],
  );
  const submitSignal = useCallback(
    async (signal: Signal) => {
      const base = { symbol: signal.symbol, reason: signal.reason, signalId: signal.id };
      if (signal.action === 'exit') {
        const p = ref.current.record.data.positions.find(
          p => p.symbol === signal.symbol && p.strategy === signal.strategy,
        );
        if (p) return submit({ ...base, side: 'sell', positionId: p.id }, 'strategy');
      } else
        return submit(
          { ...base, side: 'buy', lots: signal.lots, strategy: signal.strategy, limit: signal.price },
          'strategy',
        );
    },
    [ref, submit],
  );
  const evaluate = useCallback(
    async (auto = false) => {
      const feed = latest.current,
        current = ref.current.record.data;
      if (!canEdit) return notice(refuse(saveError));
      if (!current.strategies.some(p => p.enabled))
        return notice(refuse('استراتژی فعالی برای بررسی وجود ندارد.'));
      if (feed.state !== 'live' || !feed.historyLive || !fresh(feed.board.at, Date.now())) {
        if (auto) stop('دادهٔ تازهٔ کافی برای استراتژی وجود ندارد.', true);
        else notice(refuse('بازار یا تاریخچه در دسترس نیست؛ سیگنالی ساخته نشد.'));
        return;
      }
      const { signals, missing } = scan(current, feed.board, feed.histories, Date.now(), feed.historyAsOf);
      if (signals.length) {
        if (!change(d => ({ ...d, signals: [...signals, ...d.signals] }))) return notice(refuse(saveError));
        for (const s of signals) send(`سیگنال آزمایشی ${s.symbol}، ${s.reason} • ${s.price} ریال`);
      }
      if (missing.length) {
        const message = `دادهٔ کافی برای ${missing.join('، ')} موجود نیست.`;
        if (auto) {
          stop(message, true);
          return;
        }
        notice(refuse(message));
        return;
      }
      if (auto) {
        for (const s of signals) {
          if (!active.current || document.hidden) break;
          await submitSignal(s);
        }
      } else
        notice(
          success(
            signals.length ? 'سیگنال‌های جدید ثبت شدند.' : 'بررسی انجام شد؛ سیگنال تازه‌ای وجود ندارد.',
          ),
        );
    },
    [latest, ref, canEdit, notice, change, send, stop, submitSignal],
  );
  const monitoring = useRef(false);
  const monitor = useCallback(async () => {
    if (!canEdit || document.hidden || monitoring.current || trading.current) return;
    const feed = latest.current;
    if (feed.state !== 'live' || !fresh(feed.board.at, Date.now())) {
      if (active.current) stop('دادهٔ بازار قطع شد؛ ربات متوقف شد.', true);
      return;
    }
    const scope = ref.current.scope;
    monitoring.current = true;
    try {
      for (const pos of ref.current.record.data.positions) {
        if (scope !== ref.current.scope || document.hidden) return;
        const at = Date.now();
        if (pos.expiry <= at) {
          const price = await delivery(pos.asset, pos.expiry).catch(() => null);
          if (
            scope !== ref.current.scope ||
            !fresh(latest.current.board.at, Date.now()) ||
            latest.current.state !== 'live'
          )
            return;
          const result = settle(ref.current.record.data, pos.id, price, at, uid());
          if (result && change(() => result.data)) {
            send(result.order.reason);
            notice(success(result.order.reason));
          }
          if (!price) log('risk', `در انتظار نرخ تسویهٔ رسمی ${pos.symbol}`);
          continue;
        }
        const reason = exitTrigger(pos, ref.current.record.data, feed.board, at);
        if (reason) await submit({ side: 'sell', symbol: pos.symbol, positionId: pos.id, reason }, 'risk');
      }
      if (!active.current || document.hidden || scope !== ref.current.scope) return;
      const reason = entryHalt(ref.current.record.data, latest.current.board, Date.now());
      if (reason) stop(reason, true);
      else await evaluate(true);
    } finally {
      monitoring.current = false;
    }
  }, [canEdit, latest, ref, change, send, notice, log, submit, stop, evaluate]);
  useEffect(() => {
    if (state !== 'loading') void monitor();
  }, [board, state, running, monitor]);
  useEffect(() => {
    if (state === 'offline' && canEdit)
      log('error', 'ارتباط با بازار قطع شد؛ داده‌های قبلی فقط برای مشاهده‌اند.');
  }, [state, canEdit, log]);
  useEffect(() => {
    const session = book.session;
    if (!bale || !session?.canNotify) return;
    const hour = Number(
      new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(now),
    );
    const key = `${book.scope}.${dayKey(now)}`;
    if (hour < 20 || preference('baleDay') === key) return;
    preference('baleDay', key);
    send(dailyMessage(report(data, now, 1)));
  }, [bale, book.session, book.scope, data, now, send]);
  return {
    data,
    market,
    account,
    lines,
    notebook,
    canEdit,
    halt,
    display,
    setUnit,
    hidden,
    setHidden,
    toast,
    setToast,
    notice,
    bale,
    setBale,
    lastRead,
    markRead,
    running,
    start,
    stop,
    configure,
    submit,
    evaluate,
    busy,
    updater: {
      version: APP_VERSION,
      hasUpdate,
      remoteVersion,
      checking: checkingUpdate,
      lastCheckedAt,
      autoUpdate,
      checkNow,
      applyNow,
    },
  };
}
const AppContext = createContext<ReturnType<typeof useService> | null>(null);
export function AppProvider({ children }: { children: ReactNode }) {
  const value = useService();
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error('Missing AppProvider');
  return app;
}
