import { paidInFullMinor, type Participant } from '@synitheia/shared';
import { moneyInputValue } from './moneyInput.js';
import { readShare } from './myShare.js';

/** The parts of an expense the editor reads. */
export interface EditableExpense {
  amountMinor: number;
  currency: string;
  categoryId: string;
  merchant: string | null;
  note: string | null;
  paidBy: { name: string; contactId: string | null } | null;
  billAmountMinor?: number | null;
  participants: readonly Participant[];
  /** Absent from an API older than savings. */
  isSaving?: boolean;
}

/** What the editor's fields hold: text as typed, and the chosen category. */
export interface ExpenseForm {
  /** What left the account. */
  amount: string;
  /** How much of it was yours; blank when all of it was. */
  share: string;
  isSaving: boolean;
  categoryId: string;
  merchant: string;
  note: string;
}

/** The body of the PATCH: only what changed. */
export interface ExpenseChanges {
  amountMinor?: number;
  billAmountMinor?: number | null;
  isSaving?: boolean;
  categoryId?: string;
  merchant?: string | null;
  note?: string | null;
}

export type EditResult =
  | { ok: true; changes: ExpenseChanges }
  | { ok: false; field: 'paid' | 'share'; error: string };

/**
 * Whether the amount of a split expense stays as it was split.
 *
 * Split, the amount is one side of a sum: what you paid against what each person owes
 * you, or your share against the bill someone else paid. The server takes a new amount
 * without re-checking that sum, so a changed total could leave people owing more than the
 * bill. Until the split itself can be edited, its amount cannot be either.
 */
export function amountLocked(expense: Pick<EditableExpense, 'paidBy' | 'participants'>): boolean {
  return expense.paidBy != null || expense.participants.length > 0;
}

export function formFor(expense: EditableExpense): ExpenseForm {
  const paid = paidInFullMinor(expense);
  return {
    amount: moneyInputValue(paid ?? expense.amountMinor, expense.currency),
    share: paid === null ? '' : moneyInputValue(expense.amountMinor, expense.currency),
    isSaving: expense.isSaving === true,
    categoryId: expense.categoryId,
    merchant: expense.merchant ?? '',
    note: expense.note ?? '',
  };
}

/** A field left blank means "none", which the server stores as null, not "". */
function cleaned(text: string): string | null {
  const trimmed = text.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * What the form changes, or why it cannot be saved.
 *
 * Only what differs is sent. A save that changes the payee must not also rewrite the
 * amount, or the category, with whatever the screen last loaded.
 */
export function changesFrom(original: EditableExpense, form: ExpenseForm): EditResult {
  const changes: ExpenseChanges = {};

  if (!amountLocked(original)) {
    const read = readShare(form.amount, form.share, original.currency);
    if (!read.ok) return read;
    if (read.amountMinor !== original.amountMinor) changes.amountMinor = read.amountMinor;
    if (read.billAmountMinor !== paidInFullMinor(original)) changes.billAmountMinor = read.billAmountMinor;
  }

  if (form.isSaving !== (original.isSaving === true)) changes.isSaving = form.isSaving;

  if (form.categoryId !== original.categoryId) changes.categoryId = form.categoryId;

  const merchant = cleaned(form.merchant);
  if (merchant !== (original.merchant ?? null)) changes.merchant = merchant;

  const note = cleaned(form.note);
  if (note !== (original.note ?? null)) changes.note = note;

  return { ok: true, changes };
}
