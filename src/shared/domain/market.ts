import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildBoardFromTseContracts,
  emptyTseBoard,
  loadTseConfig,
  readBoard,
  readCloudMarket,
  readHistories,
} from '../utils/tsetmc';
import type { Credentials } from '../utils/cloud';
import { parseTseOptionWatch } from './tse';
import type { TseOptionContract } from './tse';
import { assets } from './types';
import { fresh } from './calc';
import { preference } from './storage';
import type { Asset, Board, FeedState, Histories } from './types';

interface Feed {
  board: Board;
  rawContracts: TseOptionContract[];
  histories: Histories;
  state: FeedState;
  sourceLabel: string;
  historyLive: boolean;
  historyAsOf: number;
  error: string | null;
}

const initialFeed: Feed = {
  board: emptyTseBoard(0),
  rawContracts: [],
  histories: {},
  state: 'offline',
  sourceLabel: 'بورس ایران (TSETMC)',
  historyLive: false,
  historyAsOf: 0,
  error: null,
};

export function useMarket(cloudCredentials?: Credentials) {
  const [feed, setFeed] = useState<Feed>(initialFeed);
  const [now, setNow] = useState(() => Date.now());
  const [asset, setAsset] = useState<Asset>('AHROM');
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(feed);
  const fetching = useRef(false);
  const lastHistory = useRef(0);
  const cloudRef = useRef(cloudCredentials);
  cloudRef.current = cloudCredentials;

  const selectAsset = useCallback((a: Asset) => {
    setAsset(a);
    preference('asset', a);
  }, []);

  const importWatchPayload = useCallback((payload: unknown, fileName = 'فایل TSETMC') => {
    const nowAt = Date.now();
    const raw = parseTseOptionWatch(payload, nowAt, 1);
    if (!raw.length) return { ok: false, count: 0 };
    const board = buildBoardFromTseContracts(raw, nowAt);
    const current: Feed = {
      ...latest.current,
      board,
      rawContracts: raw,
      state: 'offline',
      error: null,
      sourceLabel: `فایل واردشده (${fileName})`,
    };
    latest.current = current;
    setFeed(current);
    setNow(nowAt);
    return { ok: true, count: raw.length };
  }, []);

  const refresh = useCallback(async (force = true) => {
    if (fetching.current) return;
    fetching.current = true;
    setRefreshing(true);
    const requestedAt = Date.now();
    const cfg = loadTseConfig();
    const loadHistory = force || requestedAt - lastHistory.current > 180000;
    const [summary, charts] = await Promise.allSettled([
      readBoard(cfg),
      loadHistory ? readHistories(cfg) : Promise.resolve(latest.current.histories),
    ]);
    let time = Date.now();
    let ok = summary.status === 'fulfilled' && fresh(summary.value.board.at, time);
    let error =
      summary.status === 'rejected'
        ? summary.reason instanceof Error
          ? summary.reason.message
          : 'دریافت دادهٔ زنده از بورس ناموفق بود.'
        : ok
          ? null
          : 'پاسخ بورس تازه نیست؛ منبع داده را بررسی کنید.';
    let board = ok && summary.status === 'fulfilled' ? summary.value.board : latest.current.board;
    let rawContracts = ok && summary.status === 'fulfilled' ? summary.value.raw : latest.current.rawContracts;
    let sourceLabel =
      ok && summary.status === 'fulfilled' ? summary.value.source : latest.current.sourceLabel;
    let histories =
      charts.status === 'fulfilled' && Object.keys(charts.value).length > 0
        ? charts.value
        : latest.current.histories;
    if (loadHistory && charts.status === 'fulfilled' && Object.keys(charts.value).length > 0) {
      lastHistory.current = requestedAt;
    }

    // Fallback to live Supabase Cloud Market Sync when local Iran relay is unavailable (e.g. mobile phone)
    if (!ok && cloudRef.current) {
      try {
        const cloud = await readCloudMarket(cloudRef.current);
        time = Date.now();
        if (cloud) {
          board = cloud.board;
          rawContracts = cloud.raw;
          sourceLabel = cloud.source;
          if (Object.keys(cloud.histories).length > 0) {
            histories = cloud.histories;
            lastHistory.current = cloud.at;
          }
          ok = fresh(cloud.board.at, time);
          error = ok ? null : 'تابلوی همگام‌سازی ابری قدیمی است؛ رلهٔ بورس را بررسی کنید.';
        } else {
          error = `${error ?? 'رلهٔ محلی در دسترس نیست.'} تابلوی ابری نیز هنوز داده‌ای ندارد.`;
        }
      } catch (err) {
        const cloudError = err instanceof Error ? err.message : 'خطای همگام‌سازی ابری';
        error = `${error ?? 'رلهٔ محلی در دسترس نیست.'} خطای تابلوی ابری: ${cloudError}`;
      }
    }

    const current: Feed = {
      board,
      rawContracts,
      sourceLabel,
      histories,
      historyAsOf: lastHistory.current,
      historyLive: Object.keys(histories).length > 0 && time - lastHistory.current < 300_000,
      state: ok ? 'live' : 'offline',
      error: ok ? null : error,
    };
    latest.current = current;
    setFeed(current);
    setNow(time);
    fetching.current = false;
    setRefreshing(false);
  }, []);

  useEffect(() => {
    if (cloudCredentials) void refresh(true);
  }, [cloudCredentials, refresh]);

  useEffect(() => {
    const preferred = preference('asset') as Asset;
    if (assets.includes(preferred)) setAsset(preferred);
    setNow(Date.now());
    void refresh();
    const periodic = () => {
      if (!document.hidden) void refresh(false);
    };
    const onVisible = () => {
      if (!document.hidden) {
        setNow(Date.now());
        void refresh();
      }
    };
    const t = window.setInterval(periodic, 30000);
    const tick = window.setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 10000);
    window.addEventListener('online', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(t);
      clearInterval(tick);
      window.removeEventListener('online', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const live = feed.state === 'live' && fresh(feed.board.at, now);
  return {
    ...feed,
    now,
    asset,
    selectAsset,
    refresh,
    importWatchPayload,
    refreshing,
    latest,
    live,
  };
}
