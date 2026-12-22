import { describe, expect, it } from 'vitest';
import { payeeKey, recallPayment, suggestPayees, usualExpenses, type PastExpense } from './usual.js';

const past = (merchant: string | null, amountMinor: number, extra: Partial<PastExpense> = {}): PastExpense => ({
  merchant,
  amountMinor,
  categoryId: 'food',
  ...extra,
});

describe('payeeKey', () => {
  it('sees one place through case, punctuation and reference numbers', () => {
    expect(payeeKey('BLUE TOKAI*')).toBe('blue tokai');
    expect(payeeKey(' Blue-Tokai 40291837 ')).toBe('blue tokai');
    expect(payeeKey('UPI/Ref4029183/Blue Tokai')).toBe('upi blue tokai');
  });

  it('keeps short numbers and other scripts', () => {
    expect(payeeKey('Studio 54')).toBe('studio 54');
    expect(payeeKey('चाय वाला')).toBe('चाय वाला');
    expect(payeeKey('40291837')).toBe('');
    expect(payeeKey(null)).toBe('');
  });
});

describe('recallPayment', () => {
  const { payees } = usualExpenses([
    past('Bank transfer', 1_050_000, { billAmountMinor: 4_200_000, categoryId: 'bills' }),
    past('Mum', 2_000_000, { isSaving: true, categoryId: 'other' }),
    past('Bank transfer', 500_000, { categoryId: 'shopping' }),
  ]);

  it('gives the same rent the same share', () => {
    expect(recallPayment(payees, 'BANK TRANSFER', 4_200_000)).toEqual({
      name: 'Bank transfer',
      categoryId: 'bills',
      isSaving: false,
      shareMinor: 1_050_000,
    });
  });

  it('never guesses a share, or a split category, for another amount', () => {
    expect(recallPayment(payees, 'Bank transfer', 900_000)).toEqual({
      name: 'Bank transfer',
      categoryId: null,
      isSaving: false,
      shareMinor: null,
    });
  });

  it('keeps money to Mum as savings whatever the amount', () => {
    expect(recallPayment(payees, 'Mum', 1_500_000)).toMatchObject({ isSaving: true, shareMinor: null });
  });

  it('knows nothing about someone new, or no name at all', () => {
    expect(recallPayment(payees, 'Uber', 100)).toBeNull();
    expect(recallPayment(payees, '', 4_200_000)).toBeNull();
    expect(recallPayment(payees, null, 4_200_000)).toBeNull();
  });

  it('follows the latest choice for an amount', () => {
    const { payees: latest } = usualExpenses([
      past('Landlord', 1_200_000, { billAmountMinor: 4_200_000 }),
      past('Landlord', 1_050_000, { billAmountMinor: 4_200_000 }),
    ]);
    expect(recallPayment(latest, 'Landlord', 4_200_000)?.shareMinor).toBe(1_200_000);
  });

  it('does not take a bill someone else paid for one that left your account', () => {
    const { payees: friends } = usualExpenses([
      past('Toit', 25_000, { billAmountMinor: 100_000, paidBy: { name: 'Ana' } }),
    ]);
    expect(recallPayment(friends, 'Toit', 100_000)).toMatchObject({ categoryId: 'food', shareMinor: null });
  });

  it('knows a renamed import by the name on the statement', () => {
    const { payees: renamed } = usualExpenses([
      past('Rent', 1_050_000, { billAmountMinor: 4_200_000, importedMerchant: 'NEFT RAVI K' }),
    ]);
    expect(recallPayment(renamed, 'neft ravi k', 4_200_000)).toMatchObject({ name: 'Rent', shareMinor: 1_050_000 });
    expect(suggestPayees(renamed, 'neft')).toEqual([]);
    expect(suggestPayees(renamed, 're').map((p) => p.name)).toEqual(['Rent']);
  });
});

describe('usualExpenses', () => {
  it('calls an amount usual only when most of the recent ones match', () => {
    const { payees } = usualExpenses([
      past('Metro', 4_000), past('Metro', 4_000), past('Metro', 6_000),
      past('Uber', 18_000), past('Uber', 24_000),
      past('Gym', 150_000),
    ]);
    const amounts = Object.fromEntries(payees.map((p) => [p.name, p.amountMinor]));
    expect(amounts).toEqual({ Metro: 4_000, Uber: null, Gym: null });
  });

  it('puts the most used categories first', () => {
    const { categoryIds } = usualExpenses([
      past(null, 1, { categoryId: 'bills' }), past('A', 1), past('B', 1, { categoryId: 'transport' }), past('C', 1),
    ]);
    expect(categoryIds).toEqual(['food', 'bills', 'transport']);
  });
});

describe('people and regulars', () => {
  const person = (name: string, contactId: string | null = null) => ({ name, contactId });

  it('offers who you split with most, once each, whoever paid', () => {
    const { people } = usualExpenses([
      past('Dinner', 1, { participants: [person('Dev'), person('Asha')] }),
      past('Lunch', 1, { paidBy: person('asha ', 'c1') }),
      past('Tea', 1),
    ]);
    expect(people).toEqual([person('Asha', 'c1'), person('Dev')]);
  });

  it('offers what is paid again and again, at its usual or else its latest price', () => {
    const { regulars } = usualExpenses([
      past('Uber', 24_000), past('Metro', 6_000), past('Gym', 1), past('Metro', 4_000),
      past('Uber', 18_000), past('Metro', 4_000), past(null, 5), past(null, 5),
      past('Cafe', 9, { paidBy: person('Dev') }), past('Cafe', 9),
    ]);
    expect(regulars).toEqual([
      { name: 'Metro', amountMinor: 4_000 },
      { name: 'Uber', amountMinor: 24_000 },
    ]);
  });
});

describe('suggestPayees', () => {
  const { payees } = usualExpenses([past('Uber', 1), past('Uber', 2), past('Blue Tokai', 1), past('Ubuntu cafe', 1)]);

  it('matches the start of any word, most used first', () => {
    expect(suggestPayees(payees, 'ub').map((p) => p.name)).toEqual(['Uber', 'Ubuntu cafe']);
    expect(suggestPayees(payees, 'tok').map((p) => p.name)).toEqual(['Blue Tokai']);
    expect(suggestPayees(payees, 'ber')).toEqual([]);
  });

  it('stays quiet with nothing typed, and once the name is there', () => {
    expect(suggestPayees(payees, ' ')).toEqual([]);
    expect(suggestPayees(payees, 'Uber')).toEqual([]);
  });
});
