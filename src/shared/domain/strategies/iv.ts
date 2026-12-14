export function volatility(iv: number | null, low: number, high: number): 'call' | 'exit' | null {
  if (iv === null || !Number.isFinite(iv) || iv <= 0 || low >= high) return null;
  return iv <= low ? 'call' : iv >= high ? 'exit' : null;
}
