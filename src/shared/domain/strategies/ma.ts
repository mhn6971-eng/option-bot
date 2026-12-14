import type { Bar, OptionKind } from '../types';
function mean(values: Bar[], end: number, n: number) {
  return values.slice(end - n, end).reduce((v, b) => v + b.c, 0) / n;
}
export function cross(bars: Bar[], fast: number, slow: number): OptionKind | null {
  const n = bars.length;
  if (fast < 1 || fast >= slow || n <= slow) return null;
  const prev = mean(bars, n - 1, fast) - mean(bars, n - 1, slow),
    now = mean(bars, n, fast) - mean(bars, n, slow);
  if (prev <= 0 && now > 0) return 'call';
  if (prev >= 0 && now < 0) return 'put';
  return null;
}
