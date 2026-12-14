import { fee, fresh, round } from './calc';
import type { OptionKind } from './types';
import type { TseOptionContract } from './tse';

export interface OptionOpportunity {
  contract: TseOptionContract;
  spreadPercent: number;
  qualityScore: number;
  oneLotCost: number;
  oneLotMaxLoss: number;
  breakEven: number | null;
}

const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));

/** Rank quotes by execution quality only, never by predicted profit or return. */
export function rankOptionOpportunities(
  contracts: TseOptionContract[],
  kind: OptionKind | 'all',
  now: number,
  feePct: number,
  maxTrade = Number.POSITIVE_INFINITY,
): OptionOpportunity[] {
  if (!Number.isFinite(feePct) || feePct < 0 || feePct > 5 || maxTrade <= 0) return [];
  return contracts
    .filter(c => {
      const mid = ((c.bid || 0) + (c.ask || 0)) / 2;
      return (
        (kind === 'all' || c.kind === kind) &&
        c.contractSizeVerified &&
        Number.isSafeInteger(c.contractSize) &&
        c.contractSize > 0 &&
        c.contractSize <= 1e12 &&
        fresh(c.at, now) &&
        c.daysToExpiry > 0 &&
        Number.isFinite(c.strike) &&
        c.strike > 0 &&
        c.strike <= 1e14 &&
        Number.isFinite(c.bid) &&
        Number.isFinite(c.ask) &&
        c.bid > 0 &&
        c.bid <= 1e14 &&
        c.ask >= c.bid &&
        c.ask <= 1e14 &&
        Number.isSafeInteger(c.bidQty) &&
        c.bidQty > 0 &&
        Number.isSafeInteger(c.askQty) &&
        c.askQty > 0 &&
        mid > 0
      );
    })
    .map(contract => {
      const bid = contract.bid ?? 0;
      const ask = contract.ask ?? 0;
      const mid = (bid + ask) / 2;
      const spreadPercent = ((ask - bid) / mid) * 100;
      const quantity = contract.contractSize;
      const premium = round(ask * quantity);
      const entryFee = fee(premium, feePct);
      const oneLotCost = round(premium + entryFee);
      const depth = Math.min(contract.bidQty, contract.askQty);
      const activity = contract.volume + contract.openInterest;
      const spreadScore = 1 - clamp(spreadPercent / 20);
      const depthScore = clamp(Math.log10(depth + 1) / 3);
      const activityScore = clamp(Math.log10(activity + 1) / 5);
      const qualityScore = Math.round(100 * (0.5 * spreadScore + 0.3 * depthScore + 0.2 * activityScore));
      const breakEvenMove = oneLotCost / (quantity * (1 - feePct / 100));
      const rawBreakEven =
        contract.kind === 'call' ? contract.strike + breakEvenMove : contract.strike - breakEvenMove;
      return {
        contract,
        spreadPercent,
        qualityScore,
        oneLotCost,
        oneLotMaxLoss: oneLotCost,
        breakEven: Number.isFinite(rawBreakEven) && rawBreakEven > 0 ? rawBreakEven : null,
      };
    })
    .filter(item => item.oneLotCost <= maxTrade)
    .sort(
      (a, b) =>
        b.qualityScore - a.qualityScore ||
        a.spreadPercent - b.spreadPercent ||
        b.contract.volume - a.contract.volume ||
        a.contract.ask - b.contract.ask,
    );
}

/** Paper-trade expiry P/L for one long option; assumes an executable exit and fees, not exercise. */
export function optionExpiryPnl(
  contract: TseOptionContract,
  entryAsk: number,
  lots: number,
  feePct: number,
  finalUnderlying: number,
): number {
  if (
    !Number.isSafeInteger(lots) || lots < 1 || lots > 10000 ||
    !Number.isFinite(entryAsk) || entryAsk <= 0 ||
    !Number.isFinite(contract.strike) || contract.strike <= 0 ||
    !Number.isFinite(feePct) || feePct < 0 || feePct > 5 ||
    !Number.isFinite(finalUnderlying) || finalUnderlying < 0 ||
    !Number.isSafeInteger(contract.contractSize) || contract.contractSize <= 0
  )
    throw new RangeError('مشخصات سناریوی اختیار معتبر نیست.');
  const quantity = contract.contractSize * lots;
  if (!Number.isSafeInteger(quantity) || quantity > 1e12) throw new RangeError('حجم سناریو بیش از حد مجاز است.');
  const intrinsic = Math.max(
    0,
    contract.kind === 'call' ? finalUnderlying - contract.strike : contract.strike - finalUnderlying,
  );
  const entryValue = entryAsk * quantity;
  const exitValue = intrinsic * quantity;
  return round(exitValue - fee(exitValue, feePct) - entryValue - fee(entryValue, feePct));
}
