import { initialEnvelope, defaultDisplay } from './seed';
import { displaySchema, envelopeSchema } from './types';
import type { Envelope } from './types';

const prefix = 'option-bot.v1.';
export const ledgerKey = (scope: string) => prefix + 'ledger.' + scope;
export function parseEnvelope(value: string | null): Envelope | null {
  if (value === null) return initialEnvelope();
  try {
    const parsed = envelopeSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
export function readLedger(scope: string) {
  try {
    return parseEnvelope(localStorage.getItem(ledgerKey(scope)));
  } catch {
    return null;
  }
}
export function writeLedger(scope: string, value: Envelope) {
  try {
    const safe = envelopeSchema.parse(value);
    localStorage.setItem(ledgerKey(scope), JSON.stringify(safe));
    return true;
  } catch {
    return false;
  }
}
export function loadDisplay() {
  try {
    return displaySchema.parse(JSON.parse(localStorage.getItem(prefix + 'unit') ?? ''));
  } catch {
    return defaultDisplay;
  }
}
export function preference(key: 'unit' | 'asset' | 'lastRead' | 'baleDay', value?: string) {
  try {
    if (value !== undefined) localStorage.setItem(prefix + key, value);
    return localStorage.getItem(prefix + key);
  } catch {
    return null;
  }
}
