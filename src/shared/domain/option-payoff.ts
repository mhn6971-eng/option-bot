export type PayoffInstrument = 'call' | 'put' | 'underlying';
export type PayoffSide = 'long' | 'short';

export interface PayoffLeg {
  instrument: PayoffInstrument;
  side: PayoffSide;
  quantity: number;
  strike: number;
  entryPrice: number;
  multiplier: number;
}

export interface PayoffScenario {
  underlyingPrice: number;
  grossPnl: number;
}

/** Gross expiry P&L in IRR before commission, exercise fees, margin, slippage or funding. */
export function expirationPnl(legs: PayoffLeg[], finalUnderlyingPrice: number): number {
  if (!Number.isFinite(finalUnderlyingPrice) || finalUnderlyingPrice < 0 || !legs.length)
    throw new RangeError('قیمت پایانی و تعداد پایه‌ها معتبر نیست.');

  let result = 0;
  for (const leg of legs) {
    if (
      !Number.isFinite(leg.quantity) || leg.quantity <= 0 ||
      !Number.isFinite(leg.entryPrice) || leg.entryPrice < 0 ||
      !Number.isFinite(leg.multiplier) || leg.multiplier <= 0 ||
      (leg.instrument !== 'underlying' && (!Number.isFinite(leg.strike) || leg.strike <= 0))
    )
      throw new RangeError('مشخصات یکی از پایه‌های ترکیب معتبر نیست.');

    const terminalValue =
      leg.instrument === 'underlying'
        ? finalUnderlyingPrice
        : Math.max(
            0,
            leg.instrument === 'call'
              ? finalUnderlyingPrice - leg.strike
              : leg.strike - finalUnderlyingPrice,
          );
    const direction = leg.side === 'long' ? 1 : -1;
    result += direction * leg.quantity * leg.multiplier * (terminalValue - leg.entryPrice);
  }
  if (!Number.isFinite(result)) throw new RangeError('نتیجهٔ محاسبه خارج از محدوده است.');
  return Math.round(result * 100) / 100;
}

export function payoffScenarios(legs: PayoffLeg[], maximumUnderlyingPrice: number, steps = 8): PayoffScenario[] {
  if (!Number.isFinite(maximumUnderlyingPrice) || maximumUnderlyingPrice <= 0 || !Number.isInteger(steps) || steps < 2 || steps > 100)
    throw new RangeError('بازهٔ سناریو باید مثبت باشد و تعداد نقاط بین ۲ و ۱۰۰ قرار بگیرد.');
  return Array.from({ length: steps + 1 }, (_, index) => {
    const underlyingPrice = (maximumUnderlyingPrice * index) / steps;
    return { underlyingPrice, grossPnl: expirationPnl(legs, underlyingPrice) };
  });
}
