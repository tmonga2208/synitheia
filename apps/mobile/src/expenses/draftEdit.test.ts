import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { WireCategory, WireDraft } from '../api/types.js';
import { forgetEdits, initialEdit, keepEdits, keptEdits, type DraftEdit } from './draftEdit.js';

const categories = [
  { _id: 'c-other', name: 'Other' },
  { _id: 'c-food', name: 'Food' },
] as WireCategory[];

const draft = {
  amountMinor: 45_000,
  currency: 'INR',
  merchant: 'BLUE TOKAI',
  suggestedCategoryName: 'food',
  duplicateOfExpenseId: null,
} as WireDraft;

describe('initialEdit', () => {
  it('starts from what was read', () => {
    expect(initialEdit(draft, categories, null, 'INR')).toEqual({
      include: true,
      amount: '450',
      share: '',
      isSaving: false,
      merchant: 'BLUE TOKAI',
      categoryId: 'c-food',
      remembered: false,
    });
  });

  it('leaves a likely second copy unticked', () => {
    const copy = { ...draft, duplicateOfExpenseId: 'e1' };
    expect(initialEdit(copy, categories, null, 'INR').include).toBe(false);
  });
});

describe('a review left halfway', () => {
  const edits: DraftEdit[] = [
    { ...initialEdit(draft, categories, null, 'INR'), share: '150', merchant: 'Coffee' },
    { ...initialEdit(draft, categories, null, 'INR'), include: false },
  ];

  it('comes back as it was left', () => {
    const client = new QueryClient();
    keepEdits(client, 'i1', edits);

    expect(keptEdits(client, 'i1', 2)).toEqual(edits);
    expect(keptEdits(client, 'i2', 2)).toBeNull();
  });

  it('starts over when it does not fit the payments', () => {
    const client = new QueryClient();
    keepEdits(client, 'i1', edits);

    expect(keptEdits(client, 'i1', 3)).toBeNull();
  });

  it('is forgotten once it is added or discarded', () => {
    const client = new QueryClient();
    keepEdits(client, 'i1', edits);
    forgetEdits(client, 'i1');

    expect(keptEdits(client, 'i1', 2)).toBeNull();
  });
});
