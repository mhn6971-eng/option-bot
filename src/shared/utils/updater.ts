export const APP_VERSION = '1.3.0';

const AUTO_UPDATE_KEY = 'option-bot.v1.auto-update';

export interface BuildMeta {
  version: string;
  buildId: string;
  builtAt?: string;
}

declare global {
  interface Window {
    __OPTION_BOT_BUILD__?: { version?: string; buildId?: string };
    __optionBotUpdateReady?: boolean;
    __optionBotSw?: {
      check: () => Promise<boolean>;
      apply: () => Promise<void>;
    };
  }
}

export function currentBuild(): BuildMeta {
  if (typeof window !== 'undefined' && window.__OPTION_BOT_BUILD__) {
    return {
      version: window.__OPTION_BOT_BUILD__.version || APP_VERSION,
      buildId: window.__OPTION_BOT_BUILD__.buildId || 'dev',
    };
  }
  return { version: APP_VERSION, buildId: 'dev' };
}

export function loadAutoUpdate(): boolean {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUTO_UPDATE_KEY) : null;
    if (raw === null) return true;
    return raw === '1';
  } catch {
    return true;
  }
}

export function saveAutoUpdate(enabled: boolean) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(AUTO_UPDATE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function isNewerBuild(current: BuildMeta, remote: BuildMeta): boolean {
  if (!remote.version || !remote.buildId) return false;
  if (current.buildId === 'dev') return remote.version !== current.version;
  return remote.buildId !== current.buildId || remote.version !== current.version;
}

function versionEndpoint(): string {
  if (typeof window === 'undefined') return './version.json';
  const base = window.location.pathname.startsWith('/option-bot') ? '/option-bot/' : '/';
  return `${base}version.json?t=${Date.now()}`;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  remote: BuildMeta | null;
  checkedAt: number;
  error?: string;
}

export async function checkAppUpdate(): Promise<UpdateCheckResult> {
  const checkedAt = Date.now();
  const cur = currentBuild();
  try {
    const swFound =
      typeof window !== 'undefined' && window.__optionBotSw ? await window.__optionBotSw.check() : false;

    const res = await fetch(versionEndpoint(), {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return {
        hasUpdate: Boolean(swFound || (typeof window !== 'undefined' && window.__optionBotUpdateReady)),
        remote: null,
        checkedAt,
      };
    }

    const json = (await res.json()) as Partial<BuildMeta>;
    const remote: BuildMeta | null =
      typeof json.version === 'string' && typeof json.buildId === 'string'
        ? { version: json.version, buildId: json.buildId, builtAt: json.builtAt }
        : null;

    const hasUpdate = Boolean(
      swFound ||
        (typeof window !== 'undefined' && window.__optionBotUpdateReady) ||
        (remote && isNewerBuild(cur, remote)),
    );

    return { hasUpdate, remote, checkedAt };
  } catch {
    return {
      hasUpdate: Boolean(typeof window !== 'undefined' && window.__optionBotUpdateReady),
      remote: null,
      checkedAt,
      error: 'امکان بررسی نسخهٔ جدید در حالت آفلاین وجود ندارد.',
    };
  }
}

export async function applyAppUpdate(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (window.__optionBotSw) {
    await window.__optionBotSw.apply();
    return;
  }
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter(k => k.startsWith('option-bot-static-')).map(k => caches.delete(k)));
    }
  } catch {
    // ignore cache clear error
  }
  window.location.reload();
}
