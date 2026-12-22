import { describe, expect, it } from 'vitest';
import { billChanges, type BillFields, stepMonth } from './billEdit.js';

const rent: BillFields = {
  name: 'Rent',
  amountMinor: 1_050_000,
  categoryId: 'cat-bills',
  autoPost: true,
  cycle: 'monthly',
  anchorDay: 1,
  anchorMonth: null,
};

const insurance: BillFields = { ...rent, name: 'Insurance', cycle: 'yearly', anchorDay: 14, anchorMonth: 3 };

describe('billChanges', () => {
  it('is empty when nothing was changed', () => {
    expect(billChanges(rent, rent)).toEqual({});
  });

  it('leaves the date alone when something else changes', () => {
    expect(billChanges(rent, { ...rent, name: 'Flat rent', amountMinor: 1_100_000 })).toEqual({
      name: 'Flat rent',
      amountMinor: 1_100_000,
    });
  });

  it('sends the whole date when any part of it changes, so the next one is worked out from all of it', () => {
    expect(billChanges(insurance, { ...insurance, anchorMonth: 4 })).toEqual({
      cycle: 'yearly',
      anchorDay: 14,
      anchorMonth: 4,
    });
    expect(billChanges(rent, { ...rent, anchorDay: 5 })).toEqual({
      cycle: 'monthly',
      anchorDay: 5,
      anchorMonth: null,
    });
  });

  it('does not count a month a monthly bill still has from before', () => {
    // Added as yearly, made monthly since: the month is still on it, and means nothing.
    expect(billChanges({ ...rent, anchorMonth: 3 }, rent)).toEqual({});
  });
});

describe('stepMonth', () => {
  it('goes to the month before or after', () => {
    expect(stepMonth(3, 1)).toBe(4);
    expect(stepMonth(3, -1)).toBe(2);
  });

  it('goes round the year', () => {
    expect(stepMonth(12, 1)).toBe(1);
    expect(stepMonth(1, -1)).toBe(12);
  });
});
