import { paidInFullMinor } from './expense.js';

/**
 * What the user usually does with a payment, worked out from what they did before.
 *
 * Plain counting over their own expenses, no model. It only ever fills in a form or a
 * draft that the user still has to save, so a wrong guess is a tap to fix, not a wrong row.
 */

/** Someone an expense was split with. */
export interface UsualPerson {
  name: string;
  contactId: string | null;
}

/** An expense worth offering to add again. */
export interface RegularExpense {
  name: string;
  amountMinor: number;
}

/** The parts of a past expense this reads. */
export interface PastExpense {
  merchant: string | null;
  /** The name on the statement, when it was imported and may since have been renamed. */
  importedMerchant?: string | null;
  amountMinor: number;
  billAmountMinor?: number | null;
  paidBy?: UsualPerson | null;
  participants?: readonly UsualPerson[];
  categoryId: string;
  isSaving?: boolean | null;
}

/** What was done with one exact amount paid to someone. */
export interface UsualPayment {
  paidMinor: number;
  /** The user's part of it, or null when all of it was theirs. */
  shareMinor: number | null;
  name: string;
  categoryId: string;
  isSaving: boolean;
}

export interface UsualPayee {
  key: string;
  /** What the user calls them, or null when one statement name has stood for several. */
  name: string | null;
  /** Only known as a name on statements, so never offered while typing. */
  statementOnly: boolean;
  /** Null when their payments went to different categories with no clear favourite. */
  categoryId: string | null;
  isSaving: boolean;
  /** What it costs the user when it is nearly always the same, else null. */
  amountMinor: number | null;
  /** Newest first, one per amount. */
  payments: UsualPayment[];
}

export interface UsualExpenses {
  /** Most used first. */
  payees: UsualPayee[];
  /** Most used first. */
  categoryIds: string[];
  /** Who expenses are split with, most often first. */
  people: UsualPerson[];
  /** Paid more than once lately, most often first. */
  regulars: RegularExpense[];
}

/** What to fill in for a payment. */
export interface Recalled {
  name: string | null;
  categoryId: string | null;
  isSaving: boolean;
  shareMinor: number | null;
}

/** How many of a payee's latest payments decide what is usual for them. */
const RECENT = 5;
const RECENT_SAVINGS = 3;
const MAX_PAYEES = 300;
const MAX_PAYMENTS = 10;
/** Categories and regulars follow what the user does now, not what they did two years ago. */
const LATELY = 100;
const MAX_PEOPLE = 6;
const MAX_REGULARS = 4;

/**
 * "BLUE TOKAI*" and "Blue Tokai 40291837" are the same place. Case and punctuation go, and
 * so does any word with four or more digits in it: a reference number, new every time.
 */
export function payeeKey(name: string | null | undefined): string {
  return (name ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word !== '' && (word.match(/\p{N}/gu)?.length ?? 0) < 4)
    .join(' ');
}

/** The value more than half of these share, or null. */
function majority<T>(values: readonly T[]): T | null {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  for (const [value, count] of counts) if (count * 2 > values.length) return value;
  return null;
}

/** Most used first; a tie goes to the one used last, which is seen first here. */
export function byUse<T extends string>(ids: readonly T[]): T[] {
  const counts = new Map<T, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

function usualPeople(past: readonly PastExpense[]): UsualPerson[] {
  // By name: the same friend may be a contact on one expense and typed in on another.
  const known = new Map<string, UsualPerson>();
  const seen: string[] = [];
  for (const expense of past) {
    for (const person of [...(expense.participants ?? []), ...(expense.paidBy ? [expense.paidBy] : [])]) {
      const name = person.name.trim();
      const key = name.toLowerCase();
      if (key === '') continue;
      seen.push(key);
      const before = known.get(key);
      if (!before) known.set(key, { name, contactId: person.contactId });
      else before.contactId ??= person.contactId;
    }
  }
  return byUse(seen).slice(0, MAX_PEOPLE).map((key) => known.get(key)!);
}

function regularExpenses(past: readonly PastExpense[]): RegularExpense[] {
  const groups = new Map<string, PastExpense[]>();
  for (const expense of past) {
    const key = payeeKey(expense.merchant);
    // Someone else paid, so there is no payment of the user's to repeat.
    if (key === '' || expense.paidBy) continue;
    groups.set(key, [...(groups.get(key) ?? []), expense]);
  }
  return [...groups.values()]
    .filter((expenses) => expenses.length > 1)
    .sort((a, b) => b.length - a.length)
    .slice(0, MAX_REGULARS)
    .map((expenses) => ({
      name: expenses[0]!.merchant!.trim(),
      amountMinor: majority(expenses.slice(0, RECENT).map((e) => e.amountMinor)) ?? expenses[0]!.amountMinor,
    }));
}

/** @param past newest first. */
export function usualExpenses(past: readonly PastExpense[]): UsualExpenses {
  const groups = new Map<string, { expenses: PastExpense[]; statementOnly: boolean }>();

  const file = (key: string, expense: PastExpense, byStatement: boolean): void => {
    if (key === '') return;
    const group = groups.get(key) ?? { expenses: [], statementOnly: true };
    group.expenses.push(expense);
    if (!byStatement) group.statementOnly = false;
    groups.set(key, group);
  };

  for (const expense of past) {
    if (!expense.merchant?.trim()) continue;
    const key = payeeKey(expense.merchant);
    file(key, expense, false);
    // Renamed after an import: next month's statement will still use the old name.
    const imported = payeeKey(expense.importedMerchant);
    if (imported !== key) file(imported, expense, true);
  }

  const payees = [...groups]
    .sort((a, b) => b[1].expenses.length - a[1].expenses.length)
    .slice(0, MAX_PAYEES)
    .map(([key, { expenses, statementOnly }]): UsualPayee => {
      const recent = expenses.slice(0, RECENT);
      const amount = majority(recent.map((e) => e.amountMinor));

      const payments = new Map<number, UsualPayment>();
      for (const expense of expenses) {
        // Someone else paid, so this amount never left the user's account.
        if (expense.paidBy) continue;
        const bill = paidInFullMinor(expense);
        const paidMinor = bill ?? expense.amountMinor;
        if (payments.has(paidMinor) || payments.size === MAX_PAYMENTS) continue;
        payments.set(paidMinor, {
          paidMinor,
          shareMinor: bill === null ? null : expense.amountMinor,
          name: expense.merchant!.trim(),
          categoryId: expense.categoryId,
          isSaving: expense.isSaving === true,
        });
      }

      return {
        key,
        name: statementOnly
          ? majority(recent.map((e) => e.merchant!.trim()))
          : expenses.find((e) => payeeKey(e.merchant) === key)!.merchant!.trim(),
        statementOnly,
        categoryId: majority(recent.map((e) => e.categoryId)),
        isSaving: expenses.slice(0, RECENT_SAVINGS).every((e) => e.isSaving === true),
        // Once is not "usually".
        amountMinor: expenses.length > 1 ? amount : null,
        payments: [...payments.values()],
      };
    });

  return {
    payees,
    categoryIds: byUse(past.slice(0, LATELY).map((e) => e.categoryId)),
    people: usualPeople(past),
    regulars: regularExpenses(past.slice(0, LATELY)),
  };
}

/**
 * What was done last time with this payment, or null when it is new.
 *
 * The user's share is only ever recalled for the exact same amount. "Bank transfer" is
 * rent one day and a gift the next, and a share guessed onto the wrong one would hide
 * real spending.
 */
export function recallPayment(
  payees: readonly UsualPayee[],
  merchant: string | null,
  paidMinor: number | null,
): Recalled | null {
  const key = payeeKey(merchant);
  if (key === '') return null;
  const payee = payees.find((p) => p.key === key);
  if (!payee) return null;

  const same = payee.payments.find((p) => p.paidMinor === paidMinor);
  if (same) {
    return {
      name: same.name,
      categoryId: same.categoryId,
      isSaving: same.isSaving,
      shareMinor: same.shareMinor,
    };
  }
  return {
    name: payee.name,
    categoryId: payee.categoryId,
    isSaving: payee.isSaving,
    shareMinor: null,
  };
}

/** Whether what was typed starts the name, or a word in it. Both as `payeeKey` gives them. */
export function startsAWord(typedKey: string, nameKey: string): boolean {
  return typedKey !== '' && ` ${nameKey}`.includes(` ${typedKey}`);
}

/** Payees to offer for what has been typed so far. None once the name is complete. */
export function suggestPayees(
  payees: readonly UsualPayee[],
  typed: string,
  limit = 3,
): (UsualPayee & { name: string })[] {
  const key = payeeKey(typed);
  return payees
    .filter(
      (p): p is UsualPayee & { name: string } =>
        !p.statementOnly && p.name !== null && p.name !== typed.trim() && startsAWord(key, p.key),
    )
    .slice(0, limit);
}
