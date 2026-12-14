import type { Bar, OptionKind } from '../types';
export function breakout(bars: Bar[], period: number): OptionKind | null {
  if (period < 2 || bars.length <= period) return null;
  const history = bars.slice(-period - 1, -1),
    last = bars[bars.length - 1].c;
  if (last > Math.max(...history.map(x => x.h))) return 'call';
  if (last < Math.min(...history.map(x => x.l))) return 'put';
  return null;
}
