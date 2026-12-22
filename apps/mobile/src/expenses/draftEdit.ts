import type { QueryClient } from '@tanstack/react-query';
import { recallPayment, type UsualExpenses } from '@synitheia/shared';
import type { WireCategory, WireDraft } from '../api/types.js';
import { moneyInputValue } from './moneyInput.js';

/** What the user is proposing to keep from a parsed draft, before anything is written. */
export interface DraftEdit {
  include: boolean;
  /** What left the account. */
  amount: string;
  /** How much of it was the user's; blank when all of it was. */
  share: string;
  isSaving: boolean;
  merchant: string;
  categoryId: string | null;
  /** A share or savings was filled in from last time, which the card says. */
  remembered: boolean;
}

export function initialEdit(
  draft: WireDraft,
  categories: WireCategory[],
  usual: UsualExpenses | null,
  currency: string,
): DraftEdit {
  // What the user did with this payment before beats what we would guess from its name.
  const before = usual
    ? recallPayment(
        usual.payees,
        draft.merchant,
        draft.currency === currency ? draft.amountMinor : null,
      )
    : null;
  const suggested = draft.suggestedCategoryName?.toLowerCase();

  const category =
    categories.find((c) => c._id === before?.categoryId) ??
    categories.find((c) => c.name.toLowerCase() === suggested) ??
    categories.find((c) => c.name === 'Other') ??
    categories[0];

  return {
    // A likely duplicate starts unchecked. The user opts INTO a second copy; they never
    // have to notice one and opt out.
    include: draft.duplicateOfExpenseId === null,
    amount: moneyInputValue(draft.amountMinor, draft.currency),
    share: before?.shareMinor != null ? moneyInputValue(before.shareMinor, draft.currency) : '',
    isSaving: before?.isSaving ?? false,
    merchant: before?.name ?? draft.merchant ?? '',
    categoryId: category?._id ?? null,
    remembered: before !== null && (before.shareMinor !== null || before.isSaving),
  };
}

/*
 * A review left halfway. Its answers stay on the phone with the rest of what the app keeps
 * (src/api/queryClient.ts), which is a week, as long as the server keeps the import, and
 * they go when the user signs out.
 */

const editsKey = (ingestionId: string) => ['ingestion-edits', ingestionId] as const;

export function keepEdits(client: QueryClient, ingestionId: string, edits: DraftEdit[]): void {
  client.setQueryData(editsKey(ingestionId), edits);
}

/** The answers so far, or null to start over. They go with the payments by position. */
export function keptEdits(
  client: QueryClient,
  ingestionId: string,
  payments: number,
): DraftEdit[] | null {
  const kept = client.getQueryData<DraftEdit[]>(editsKey(ingestionId));
  return kept?.length === payments ? kept : null;
}

export function forgetEdits(client: QueryClient, ingestionId: string): void {
  client.removeQueries({ queryKey: editsKey(ingestionId) });
}
