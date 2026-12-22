import { parseMoneyInput } from '@synitheia/shared';

export type ShareResult =
  | { ok: true; amountMinor: number; billAmountMinor: number | null }
  | { ok: false; field: 'paid' | 'share'; error: string };

/**
 * What was paid and how much of it was yours, as typed, into what is stored.
 *
 * The share left blank, or equal to the payment, means all of it was yours. Otherwise your
 * share is the expense, and the full payment is kept beside it.
 */
export function readShare(paid: string, share: string, currency: string): ShareResult {
  const paidMinor = parseMoneyInput(paid, currency);
  if (paidMinor === null) return { ok: false, field: 'paid', error: 'That does not look like an amount' };
  if (paidMinor <= 0) return { ok: false, field: 'paid', error: 'Enter more than zero' };
  if (share.trim() === '') return { ok: true, amountMinor: paidMinor, billAmountMinor: null };

  const shareMinor = parseMoneyInput(share, currency);
  if (shareMinor === null) return { ok: false, field: 'share', error: 'That does not look like an amount' };
  if (shareMinor <= 0) return { ok: false, field: 'share', error: 'Enter more than zero' };
  if (shareMinor > paidMinor) return { ok: false, field: 'share', error: 'That is more than was paid' };

  return {
    ok: true,
    amountMinor: shareMinor,
    billAmountMinor: shareMinor < paidMinor ? paidMinor : null,
  };
}
