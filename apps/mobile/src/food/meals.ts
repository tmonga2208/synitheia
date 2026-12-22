import type { MealType } from '@synitheia/shared';

/** In the order of a day, which is how they are listed and picked. */
export const MEALS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export function mealLabel(meal: MealType): string {
  return meal[0]!.toUpperCase() + meal.slice(1);
}

/** The meal it is time for, to save a tap. */
export function mealAt(hour: number): MealType {
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  if (hour < 22) return 'dinner';
  return 'snack';
}
