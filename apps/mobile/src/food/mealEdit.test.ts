import { describe, expect, it } from 'vitest';
import { asLocalDate, scaleMacros } from '@synitheia/shared';
import { mealChanges, mealFields, servingAmounts, type EditableMeal } from './mealEdit.js';

const INDIA = 'Asia/Kolkata';
const today = asLocalDate('2026-12-22');
const now = new Date('2026-12-22T14:05:10.000Z');

// 100 kcal over 3 servings: 33.33… each, which no form shows in full.
const meal: EditableMeal = {
  name: 'Dal rice',
  mealType: 'lunch',
  servings: 3,
  macros: { calories: 100, proteinG: 10, carbsG: 20, fatG: 1 },
  loggedAt: '2026-12-22T08:00:12.345Z',
};

const edit = (change: Partial<ReturnType<typeof mealFields>>, entry = meal) =>
  mealChanges(entry, { ...mealFields(entry, INDIA), ...change }, { timezone: INDIA, today, now });

describe('mealFields', () => {
  it('fills the form with what one serving holds, rounded to read', () => {
    expect(mealFields(meal, INDIA)).toEqual({
      name: 'Dal rice',
      mealType: 'lunch',
      servings: 3,
      calories: '33',
      protein: '3.3',
      carbs: '6.7',
      fat: '0.3',
      day: today,
    });
  });

  it('leaves a missing amount empty, not 0, so it does not read as one that was given', () => {
    const caloriesOnly = { ...meal, macros: { calories: 90, proteinG: 0, carbsG: 0, fatG: 0 } };
    expect(mealFields(caloriesOnly, INDIA)).toMatchObject({ protein: '', carbs: '', fat: '' });
  });
});

describe('mealChanges', () => {
  it('is empty when nothing was changed', () => {
    expect(edit({})).toEqual({});
  });

  it('sends a new name alone', () => {
    expect(edit({ name: '  Dal chawal ' })).toEqual({ name: 'Dal chawal' });
  });

  it('works from the exact amounts when only the servings change', () => {
    const sent = edit({ servings: 6 });

    // Twice the servings is twice the meal: 200, not 6 × 33 = 198.
    expect(scaleMacros(sent.macrosPerServing!, sent.servings!)).toEqual({
      calories: 200,
      proteinG: 20,
      carbsG: 40,
      fatG: 2,
    });
  });

  it('keeps the exact amounts beside one that was retyped', () => {
    const sent = edit({ calories: '40' });

    expect(scaleMacros(sent.macrosPerServing!, 3)).toEqual({
      calories: 120,
      proteinG: 10,
      carbsG: 20,
      fatG: 1,
    });
    expect(sent.servings).toBeUndefined();
  });

  it('moves a meal to a usual time on the day picked', () => {
    expect(edit({ day: asLocalDate('2026-12-21') })).toEqual({
      loggedAt: new Date('2026-12-21T07:30:00.000Z'),
    });
  });

  it('moves a meal to now when the day picked is today', () => {
    const yesterday = { ...meal, loggedAt: '2026-12-21T07:30:00.000Z' };
    expect(edit({ day: today }, yesterday)).toEqual({ loggedAt: now });
  });
});

describe('servingAmounts', () => {
  it('is what was typed, for a new meal', () => {
    const typed = { calories: '250', protein: '8,5', carbs: '', fat: 'x' };
    expect(servingAmounts(typed)).toEqual({ calories: 250, proteinG: 8.5, carbsG: 0, fatG: 0 });
  });

  it('is what was stored, to the last decimal, where an edit left it alone', () => {
    const { calories, proteinG } = servingAmounts({ ...mealFields(meal, INDIA), protein: '5' }, meal);

    expect(calories).toBeCloseTo(100 / 3, 10);
    expect(proteinG).toBe(5);
  });
});
