import { describe, expect, it } from 'vitest';
import { amountLocked, changesFrom, formFor, type EditableExpense } from './expenseEdit.js';

const coffee: EditableExpense = {
  amountMinor: 31_200,
  currency: 'INR',
  categoryId: 'food',
  merchant: 'Third Wave Coffee',
  note: null,
  paidBy: null,
  participants: [],
};

describe('formFor', () => {
  it('opens on the expense as it is, amount written the way the app writes money', () => {
    expect(formFor(coffee)).toEqual({
      amount: '312',
      share: '',
      isSaving: false,
      categoryId: 'food',
      merchant: 'Third Wave Coffee',
      note: '',
    });
    expect(formFor({ ...coffee, amountMinor: 103_750 }).amount).toBe('1,037.50');
  });
});

describe('changesFrom', () => {
  it('sends nothing when nothing changed', () => {
    expect(changesFrom(coffee, formFor(coffee))).toEqual({ ok: true, changes: {} });
  });

  it('sends only what changed', () => {
    const form = { ...formFor(coffee), amount: '350', categoryId: 'shopping' };
    expect(changesFrom(coffee, form)).toEqual({
      ok: true,
      changes: { amountMinor: 35_000, categoryId: 'shopping' },
    });
  });

  it('reads an amount typed with grouping commas', () => {
    const form = { ...formFor(coffee), amount: '1,250' };
    expect(changesFrom(coffee, form)).toEqual({ ok: true, changes: { amountMinor: 125_000 } });
  });

  it('clears the payee or note when it is emptied, and trims what is typed', () => {
    const form = { ...formFor(coffee), merchant: '   ', note: '  with Ana ' };
    expect(changesFrom(coffee, form)).toEqual({
      ok: true,
      changes: { merchant: null, note: 'with Ana' },
    });
  });

  it('refuses an amount that is not one, or is not above zero', () => {
    expect(changesFrom(coffee, { ...formFor(coffee), amount: 'abc' })).toEqual({
      ok: false,
      field: 'paid',
      error: 'That does not look like an amount',
    });
    expect(changesFrom(coffee, { ...formFor(coffee), amount: '0' })).toEqual({
      ok: false,
      field: 'paid',
      error: 'Enter more than zero',
    });
  });

  const rent: EditableExpense = { ...coffee, amountMinor: 4_200_000 };

  it('keeps your share and what was paid', () => {
    expect(changesFrom(rent, { ...formFor(rent), share: '10,500' })).toEqual({
      ok: true,
      changes: { amountMinor: 1_050_000, billAmountMinor: 4_200_000 },
    });
  });

  it('opens on a share already set, changes it alone, and clears it', () => {
    const shared = { ...rent, amountMinor: 1_050_000, billAmountMinor: 4_200_000 };
    const form = formFor(shared);
    expect(form).toMatchObject({ amount: '42,000', share: '10,500' });
    expect(changesFrom(shared, form)).toEqual({ ok: true, changes: {} });
    expect(changesFrom(shared, { ...form, share: '11,000' })).toEqual({
      ok: true,
      changes: { amountMinor: 1_100_000 },
    });
    expect(changesFrom(shared, { ...form, share: '' })).toEqual({
      ok: true,
      changes: { amountMinor: 4_200_000, billAmountMinor: null },
    });
  });

  it('refuses a share bigger than what was paid', () => {
    expect(changesFrom(rent, { ...formFor(rent), share: '43,000' })).toEqual({
      ok: false,
      field: 'share',
      error: 'That is more than was paid',
    });
  });

  it('marks money as saved, and back', () => {
    expect(changesFrom(rent, { ...formFor(rent), isSaving: true })).toEqual({ ok: true, changes: { isSaving: true } });
    const saved = { ...rent, isSaving: true };
    expect(changesFrom(saved, { ...formFor(saved), isSaving: false })).toEqual({ ok: true, changes: { isSaving: false } });
  });

  it('never sends the amount of a split expense', () => {
    const split: EditableExpense = {
      ...coffee,
      participants: [{ name: 'Ana', contactId: null, shareMinor: 15_600, settledAt: null }],
    };
    const form = { ...formFor(split), amount: '999', note: 'split' };
    expect(changesFrom(split, form)).toEqual({ ok: true, changes: { note: 'split' } });
  });
});

describe('amountLocked', () => {
  it('locks the amount when people owe you a share of it, or someone else paid', () => {
    expect(amountLocked(coffee)).toBe(false);
    expect(
      amountLocked({
        ...coffee,
        participants: [{ name: 'Ana', contactId: null, shareMinor: 1, settledAt: null }],
      }),
    ).toBe(true);
    expect(amountLocked({ ...coffee, paidBy: { name: 'Ana', contactId: null } })).toBe(true);
  });
});
