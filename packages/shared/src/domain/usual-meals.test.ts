import { describe, expect, it } from 'vitest';
import { scaleMacros, type MealType } from './nutrition.js';
import { mealToLog, mealsToOffer, suggestMeals, usualMeals, type PastMeal } from './usual-meals.js';

const meal = (name: string, mealType: MealType, calories: number, servings = 1): PastMeal => ({
  name,
  mealType,
  servings,
  macros: { calories, proteinG: 0, carbsG: 0, fatG: 0 },
});

describe('usualMeals', () => {
  it('offers what was eaten more than once, most often first', () => {
    const past = [
      meal('Dal rice', 'lunch', 420),
      meal('Poha', 'breakfast', 250),
      meal('Birthday cake', 'snack', 380),
      meal('Poha', 'breakfast', 250),
      meal('Dal rice', 'lunch', 420),
      meal('Poha', 'breakfast', 250),
    ];
    expect(usualMeals(past).map((m) => m.name)).toEqual(['Poha', 'Dal rice']);
  });

  it('is the same meal however it was typed, and takes the latest amounts', () => {
    const past = [meal('Dal Rice', 'lunch', 450, 1.5), meal('dal rice ', 'lunch', 300)];
    expect(usualMeals(past)).toEqual([
      {
        name: 'Dal Rice',
        mealTypes: ['lunch'],
        servings: 1.5,
        macros: { calories: 450, proteinG: 0, carbsG: 0, fatG: 0 },
      },
    ]);
  });

  it('knows which meals it is eaten at, the usual one first', () => {
    const past = [meal('Dal rice', 'dinner', 420), meal('Dal rice', 'lunch', 420), meal('Dal rice', 'lunch', 420)];
    expect(usualMeals(past)[0]!.mealTypes).toEqual(['lunch', 'dinner']);
  });

  it('is empty for someone new', () => {
    expect(usualMeals([])).toEqual([]);
  });
});

describe('mealsToOffer', () => {
  const usual = usualMeals([
    meal('Dal rice', 'lunch', 420),
    meal('Dal rice', 'lunch', 420),
    meal('Dal rice', 'dinner', 420),
    meal('Poha', 'breakfast', 250),
    meal('Poha', 'breakfast', 250),
    meal('Roti sabzi', 'dinner', 380),
    meal('Roti sabzi', 'dinner', 380),
  ]);

  it('puts what is eaten at this meal first', () => {
    expect(mealsToOffer(usual, 'breakfast').map((m) => m.name)).toEqual(['Poha', 'Dal rice', 'Roti sabzi']);
    expect(mealsToOffer(usual, 'dinner').map((m) => m.name)).toEqual(['Dal rice', 'Roti sabzi', 'Poha']);
  });

  it('offers only a few', () => {
    expect(mealsToOffer(usual, 'lunch', 2)).toHaveLength(2);
  });
});

describe('suggestMeals', () => {
  const twice = (name: string) => [meal(name, 'lunch', 400), meal(name, 'lunch', 400)];
  const usual = usualMeals([...twice('Dal, rice & sabzi'), ...twice('Rajma chawal'), ...twice('Rice bowl')]);
  const names = (typed: string) => suggestMeals(usual, typed).map((m) => m.name);

  it('finds a usual meal by the start of any of its words', () => {
    expect(names('ric')).toEqual(['Dal, rice & sabzi', 'Rice bowl']);
    expect(names('dal rice')).toEqual(['Dal, rice & sabzi']);
    expect(names('ice')).toEqual([]);
  });

  it('still offers a meal typed in full, whose calories are yet to be filled in', () => {
    expect(names('Rajma chawal')).toEqual(['Rajma chawal']);
  });

  it('waits until something is typed', () => {
    expect(names(' ')).toEqual([]);
  });
});

describe('mealToLog', () => {
  const [dal, poha] = usualMeals([
    meal('Dal rice', 'lunch', 450, 1.5),
    meal('Dal rice', 'lunch', 450, 1.5),
    meal('Dal rice', 'dinner', 450, 1.5),
    meal('Poha', 'breakfast', 250),
    meal('Poha', 'breakfast', 250),
  ]);

  it('adds up to the same meal again', () => {
    const again = mealToLog(dal!, 'lunch');
    expect(again).toMatchObject({ name: 'Dal rice', mealType: 'lunch', servings: 1.5 });
    expect(scaleMacros(again.macrosPerServing, again.servings)).toEqual(dal!.macros);
  });

  it('is logged as the meal it is now when it is eaten then, and as its usual one when not', () => {
    expect(mealToLog(dal!, 'dinner').mealType).toBe('dinner');
    // Poha tapped at dinner time is this morning's breakfast, added late.
    expect(mealToLog(poha!, 'dinner').mealType).toBe('breakfast');
  });
});
