import { useCallback, useEffect, useRef, useState } from 'react';
import { cloudGet, cloudPost, planSync, scopeId } from '../utils/cloud';
import type { Credentials, Session } from '../utils/cloud';
import type { ActionResult, AppData, Envelope } from './types';
import { ledgerKey, readLedger, writeLedger } from './storage';
import { initialEnvelope } from './seed';

export const roles = { manager: 'مدیر', member: 'عضو', accountant: 'حسابدار' };
interface Notebook {
  scope: string;
  record: Envelope;
  session?: Session;
  locked: boolean;
}
const localNotebook = (): Notebook => ({ scope: 'local', record: initialEnvelope(), locked: true });
export function useNotebook() {
  const [book, setBook] = useState<Notebook>(localNotebook);
  const ref = useRef(book);
  const [hydrated, setHydrated] = useState(false);
  const [state, setState] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const loading = useRef(false);
  const set = useCallback((next: Notebook) => {
    ref.current = next;
    setBook(next);
  }, []);
  const openLocal = useCallback(() => {
    const saved = readLedger('local');
    set({ ...localNotebook(), record: saved ?? initialEnvelope(), locked: saved === null });
    setHydrated(true);
    setState('local');
  }, [set]);
  useEffect(() => {
    openLocal();
    // Only one tab may change a particular ledger. Never overwrite another tab's work silently.
    const onStorage = (e: StorageEvent) => {
      if (e.key === ledgerKey(ref.current.scope)) set({ ...ref.current, locked: true });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [openLocal, set]);
  const save = useCallback(
    (record: Envelope) => {
      const current = ref.current;
      if (current.locked || current.session?.role === 'accountant') return false;
      if (!writeLedger(current.scope, record)) {
        set({ ...current, locked: true });
        return false;
      }
      set({ ...current, record });
      return true;
    },
    [set],
  );
  const change = useCallback(
    (update: (d: AppData) => AppData) => {
      const { record, session } = ref.current;
      return save({ ...record, data: update(record.data), dirty: !!session });
    },
    [save],
  );
  const connect = useCallback(
    async (c: Credentials, account?: string, copy = false): Promise<ActionResult> => {
      if (loading.current || ref.current.record.dirty)
        return { ok: false, message: 'ابتدا تغییرات فعلی را همگام کنید.' };
      loading.current = true;
      setState('syncing');
      try {
        const previous = ref.current;
        const remote = await cloudGet(c, account);
        const scope = await scopeId(c, remote.account);
        const cache = readLedger(scope);
        if (previous !== ref.current) throw new Error('busy');
        const session: Session = {
          credentials: c,
          account: remote.account,
          accounts: remote.accounts,
          role: remote.role,
          canNotify: remote.canNotify,
        };
        // Pull on first sign-in. Only explicitly seed an empty server from a local ledger.
        const seed = copy && !previous.session && !remote.data && remote.role !== 'accountant';
        const record: Envelope =
          cache?.dirty && remote.role !== 'accountant'
            ? cache
            : {
                revision: remote.revision,
                dirty: seed,
                data: remote.data ?? (seed ? previous.record.data : initialEnvelope().data),
              };
        if (remote.role !== 'accountant' && !writeLedger(scope, record)) throw new Error('storage');
        set({ scope, record, session, locked: false });
        setState('synced');
        return { ok: true, message: 'حساب همگام‌سازی متصل شد.' };
      } catch {
        setState('error');
        return { ok: false, message: 'اتصال برقرار نشد. آدرس، مجوز و پیکربندی درگاه را بررسی کنید.' };
      } finally {
        loading.current = false;
      }
    },
    [set],
  );
  const sync = useCallback(async (): Promise<ActionResult> => {
    const start = ref.current;
    const { session } = start;
    if (!session || start.locked || loading.current)
      return { ok: false, message: 'همگام‌سازی در دسترس نیست.' };
    loading.current = true;
    setState('syncing');
    try {
      const remote = await cloudGet(session.credentials, session.account);
      if (
        ref.current.session !== session ||
        ref.current.locked ||
        remote.role !== session.role ||
        remote.account !== session.account
      )
        throw new Error('session');
      const { record } = ref.current;
      const action = planSync(remote, record.revision, record.dirty);
      if (session.role === 'accountant') {
        set({
          ...ref.current,
          record: { revision: remote.revision, dirty: false, data: remote.data ?? initialEnvelope().data },
        });
      } else if (action === 'pull') {
        if (!remote.data || !save({ data: remote.data, revision: remote.revision, dirty: false }))
          throw new Error('invalid');
      } else if (action === 'push' || action === 'force-push') {
        // Even a local-wins write uses CAS. The Edge function versions the old server copy atomically.
        const revision = await cloudPost(session, remote.revision, record.data);
        if (
          ref.current.session !== session ||
          !save({ ...ref.current.record, revision, dirty: ref.current.record !== record })
        )
          throw new Error('session');
      }
      setState('synced');
      return { ok: true, message: 'دفتر با سرور همگام است.' };
    } catch {
      setState('error');
      return { ok: false, message: 'همگام‌سازی انجام نشد؛ نسخهٔ محلی حفظ شد.' };
    } finally {
      loading.current = false;
    }
  }, [save, set]);
  useEffect(() => {
    if (!hydrated || !book.session || book.locked || state === 'syncing') return;
    const timer = window.setTimeout(() => void sync(), book.record.dirty && state !== 'error' ? 1200 : 60000);
    return () => clearTimeout(timer);
  }, [book, hydrated, sync, state]);
  const disconnect = useCallback(() => {
    if (loading.current || ref.current.record.dirty)
      return { ok: false, message: 'تغییرات محلی هنوز همگام نشده‌اند.' };
    openLocal();
    return { ok: true, message: 'به دفتر محلی برگشتید.' };
  }, [openLocal]);
  const canEdit = hydrated && !book.locked && book.session?.role !== 'accountant';
  return { book, ref, hydrated, state, change, sync, connect, disconnect, canEdit };
}
