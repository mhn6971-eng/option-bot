import { gateway } from './cloud';
import type { Session } from './cloud';
import type { Report } from '../domain/ledger';
import { fa, jDate, price } from './format';

export async function sendToBale(session: Session, text: string) {
  if (!session.canNotify) throw new Error('درگاه بله پیکربندی نشده است.');
  const result = await gateway(session.credentials, session.account, {
    action: 'notify',
    text: text.slice(0, 1600),
  });
  if (typeof result !== 'object' || !result || !('ok' in result) || result.ok !== true)
    throw new Error('ارسال به بله انجام نشد.');
}
export function dailyMessage(r: Report) {
  return [
    `گزارش روزانهٔ آزمایشی ${jDate(r.now)}`,
    `اجرا: ${fa(r.filled)} • رد: ${fa(r.rejected)} • سیگنال: ${fa(r.signalCount)}`,
    `سود و زیان بسته‌شده: ${price(r.pnl)} USDC`,
    `کارمزد: ${price(r.fees)} USDC`,
  ].join('\n');
}
