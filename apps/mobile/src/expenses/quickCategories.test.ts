import { describe, expect, it } from 'vitest';
import { quickCategories } from './quickCategories.js';

const items = ['Bills', 'Food', 'Groceries', 'Shopping', 'Transport'].map((name) => ({ _id: name.toLowerCase(), name }));
const names = (usual: string[], chosen: string | null) => quickCategories(items, usual, chosen).map((c) => c.name);

describe('quickCategories', () => {
  it('starts from everyday ones, not from whichever sorts first', () => {
    expect(names([], null)).toEqual(['Food', 'Groceries', 'Transport']);
  });

  it('puts the most used first, and skips one that is gone', () => {
    expect(names(['shopping', 'deleted', 'bills'], null)).toEqual(['Shopping', 'Bills', 'Food']);
  });

  it('always shows the chosen one, without moving the others', () => {
    expect(names([], 'groceries')).toEqual(['Food', 'Groceries', 'Transport']);
    expect(names([], 'bills')).toEqual(['Food', 'Groceries', 'Bills']);
  });
});
