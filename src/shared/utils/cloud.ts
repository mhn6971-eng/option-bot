import { z } from 'zod';
import { dataSchema } from '../domain/types';
import type { AppData } from '../domain/types';

export const DEFAULT_CLOUD_URL = 'https://nkcwstdzmtczmnumxhlx.supabase.co';
export const DEFAULT_CLOUD_KEY = 'sb_publishable_usAaViATxlPzEoEe00UEXA_76AfLWWa';

const CLOUD_PREF_KEY = 'option-bot.v1.cloud-pref';

export type SyncPlan = 'pull' | 'push' | 'up-to-date' | 'force-push';
export function planSync(
  server: { revision: number } | number,
  localRevision: number,
  dirty: boolean,
): SyncPlan {
  const remote = typeof server === 'number' ? server : server.revision;
  if (remote > localRevision) return dirty ? 'force-push' : 'pull';
  if (remote < localRevision) return 'push';
  return dirty ? 'push' : 'up-to-date';
}

export const connectSchema = z.object({
  url: z
    .string()
    .trim()
    .regex(/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/),
  key: z
    .string()
    .trim()
    .min(20)
    .max(2048)
    .refine(k => k.startsWith('sb_publishable_')),
  token: z.string().trim().min(24).max(256),
});
export type Credentials = z.infer<typeof connectSchema>;

export interface SavedCloudPref {
  url: string;
  key: string;
  token?: string;
  rememberToken: boolean;
}

export function loadSavedCloud(): SavedCloudPref {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CLOUD_PREF_KEY) : null;
    if (!raw) return { url: DEFAULT_CLOUD_URL, key: DEFAULT_CLOUD_KEY, rememberToken: false };
    const parsed = JSON.parse(raw) as Partial<SavedCloudPref>;
    return {
      url: typeof parsed.url === 'string' && parsed.url.trim() ? parsed.url.trim() : DEFAULT_CLOUD_URL,
      key: typeof parsed.key === 'string' && parsed.key.trim() ? parsed.key.trim() : DEFAULT_CLOUD_KEY,
      token: parsed.rememberToken && typeof parsed.token === 'string' ? parsed.token : undefined,
      rememberToken: Boolean(parsed.rememberToken),
    };
  } catch {
    return { url: DEFAULT_CLOUD_URL, key: DEFAULT_CLOUD_KEY, rememberToken: false };
  }
}

export function saveCloudPref(pref: SavedCloudPref) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      CLOUD_PREF_KEY,
      JSON.stringify({
        url: pref.url.trim() || DEFAULT_CLOUD_URL,
        key: pref.key.trim() || DEFAULT_CLOUD_KEY,
        rememberToken: pref.rememberToken,
        ...(pref.rememberToken && pref.token ? { token: pref.token.trim() } : {}),
      }),
    );
  } catch {
    // ignore storage errors
  }
}

export function clearSavedCloudToken() {
  const cur = loadSavedCloud();
  saveCloudPref({ url: cur.url, key: cur.key, rememberToken: false });
}

const scope = z.string().regex(/^[A-Za-z0-9_-]{1,60}$/);
export const serverSchema = z
  .object({
    revision: z.int().nonnegative(),
    data: dataSchema.nullable(),
    account: scope,
    accounts: z.array(scope),
    role: z.enum(['manager', 'accountant', 'member']),
    canNotify: z.boolean(),
  })
  .refine(r => r.accounts.includes(r.account) && (r.data !== null || r.revision === 0));
export type Remote = z.infer<typeof serverSchema>;
export type Session = {
  credentials: Credentials;
  account: string;
  accounts: string[];
  role: Remote['role'];
  canNotify: boolean;
};

export async function gateway(credentials: Credentials, account?: string, body?: unknown) {
  const c = connectSchema.parse(credentials);
  const url = new URL('/functions/v1/sync', c.url);
  if (account) url.searchParams.set('account', scope.parse(account));
  const r = await fetch(url, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(15000),
    headers: { 'content-type': 'application/json', apikey: c.key, 'x-sync-token': c.token },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok)
    throw new Error(r.status === 409 ? 'تداخل نسخه‌ها؛ دوباره همگام کنید.' : 'درخواست سرویس پذیرفته نشد.');
  return r.json() as Promise<unknown>;
}

export async function cloudGet(c: Credentials, account?: string): Promise<Remote> {
  return serverSchema.parse(await gateway(c, account));
}

export async function cloudPost(session: Session, baseRevision: number, data: AppData) {
  const result = await gateway(session.credentials, session.account, {
    baseRevision,
    data: dataSchema.parse(data),
  });
  return z.object({ revision: z.int().positive() }).parse(result).revision;
}

export interface CloudMarketSnapshot {
  channel: string;
  payload: unknown;
  source: string;
  captured_at: number;
  updated_at?: string;
}

export async function cloudMarketGet(credentials: Credentials): Promise<{
  watch: CloudMarketSnapshot | null;
  history: CloudMarketSnapshot | null;
}> {
  const c = connectSchema.parse(credentials);
  const url = new URL('/functions/v1/market-sync?channel=all', c.url);
  const r = await fetch(url, {
    method: 'GET',
    redirect: 'error',
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(12000),
    headers: { apikey: c.key, 'x-sync-token': c.token },
  });
  if (!r.ok) throw new Error('دریافت تابلوی ابری بورس ناموفق بود.');
  const json = (await r.json()) as { snapshots?: CloudMarketSnapshot[] };
  const list = Array.isArray(json.snapshots) ? json.snapshots : [];
  return {
    watch: list.find(s => s.channel === 'tse-watch') ?? null,
    history: list.find(s => s.channel === 'tse-history') ?? null,
  };
}

export async function scopeId(c: Credentials, account: string) {
  const bytes = new TextEncoder().encode(`${c.url}\n${c.token}\n${account}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest.slice(0, 16), n => n.toString(16).padStart(2, '0')).join('');
}
