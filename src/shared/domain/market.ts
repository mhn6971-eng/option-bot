import { useCallback, useEffect, useRef, useState } from 'react';
import archive from '../market-snapshot.json';
import { readBoard, readHistories } from '../utils/deribit';
import { assets } from './types';
import { fresh } from './calc';
import { preference } from './storage';
import type { Asset, Board, FeedState, Histories } from './types';

interface Feed {
  board: Board;
  histories: Histories;
  state: FeedState;
  historyLive: boolean;
  historyAsOf: number;
}
const fallback: Feed = {
  board: archive.board as Board,
  histories: archive.histories,
  state: 'loading',
  historyLive: false,
  historyAsOf: 0,
};
export function useMarket() {
  const [feed, setFeed] = useState<Feed>(fallback);
  const [now, setNow] = useState(fallback.board.at);
  const [asset, setAsset] = useState<Asset>('BTC');
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(feed);
  const fetching = useRef(false);
  const lastHistory = useRef(0);
  const selectAsset = useCallback((a: Asset) => {
    setAsset(a);
    preference('asset', a);
  }, []);
  const refresh = useCallback(async (force = true) => {
    if (fetching.current) return;
    fetching.current = true;
    setRefreshing(true);
    const requestedAt = Date.now();
    const loadHistory =
      force ||
      requestedAt - lastHistory.current > 50000 ||
      Math.floor(requestedAt / 300000) !== Math.floor(lastHistory.current / 300000);
    const [summary, charts] = await Promise.allSettled([
      readBoard(),
      loadHistory ? readHistories(requestedAt) : Promise.resolve(latest.current.histories),
    ]);
    const time = Date.now();
    const ok = summary.status === 'fulfilled' && fresh(summary.value.at, time);
    if (loadHistory && charts.status === 'fulfilled') lastHistory.current = requestedAt;
    const current: Feed = {
      board: ok ? summary.value : latest.current.board,
      histories: charts.status === 'fulfilled' ? charts.value : latest.current.histories,
      historyAsOf: lastHistory.current,
      historyLive: charts.status === 'fulfilled' && time - lastHistory.current < 90_000,
      state: ok ? 'live' : 'offline',
    };
    latest.current = current;
    setFeed(current);
    setNow(time);
    fetching.current = false;
    setRefreshing(false);
  }, []);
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
  return { ...feed, now, asset, selectAsset, refresh, refreshing, latest, live };
}
