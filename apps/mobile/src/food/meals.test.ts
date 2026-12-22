import { describe, expect, it } from 'vitest';
import { mealAt, mealLabel } from './meals.js';

describe('mealAt', () => {
  it('is the meal it is time for', () => {
    expect([8, 13, 20, 23].map(mealAt)).toEqual(['breakfast', 'lunch', 'dinner', 'snack']);
  });
});

describe('mealLabel', () => {
  it('is the meal as a heading', () => {
    expect(mealLabel('breakfast')).toBe('Breakfast');
  });
});
