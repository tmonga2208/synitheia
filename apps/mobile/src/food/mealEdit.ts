import {
  ZERO_MACROS,
  perServing,
  toLocalDate,
  type LocalDate,
  type Macros,
  type MealType,
  type UpdateFoodEntryInput,
} from '@synitheia/shared';
import { changedFields } from '../forms/changedFields.js';
import { MEAL_HOUR, momentOn } from '../today/pastDay.js';

/** The parts of a logged meal its form can change. */
export interface EditableMeal {
  name: string;
  mealType: MealType;
  servings: number;
  /** Totals for `servings`, as they are stored. */
  macros: Macros;
  loggedAt: string;
}

/** The form as it stands. Amounts are what is typed, for one serving. */
export interface MealFields {
  name: string;
  mealType: MealType;
  servings: number;
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
  day: LocalDate;
}

const AMOUNTS = [
  { field: 'calories', macro: 'calories' },
  { field: 'protein', macro: 'proteinG' },
  { field: 'carbs', macro: 'carbsG' },
  { field: 'fat', macro: 'fatG' },
] as const;

/** A typed amount. Empty, or anything that is not a number, is none. */
function readAmount(text: string): number {
  const n = Number(text.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

type AmountTexts = Pick<MealFields, (typeof AMOUNTS)[number]['field']>;

/** Empty for none, so an amount nobody gave does not read as a measured 0. */
function amountText(n: number, decimals: 0 | 1): string {
  const rounded = Number(n.toFixed(decimals));
  return rounded === 0 ? '' : String(rounded);
}

function amountTexts(meal: EditableMeal): AmountTexts {
  const one = perServing(meal.macros, meal.servings);
  return {
    calories: amountText(one.calories, 0),
    protein: amountText(one.proteinG, 1),
    carbs: amountText(one.carbsG, 1),
    fat: amountText(one.fatG, 1),
  };
}

export function mealFields(meal: EditableMeal, timezone: string): MealFields {
  return {
    name: meal.name,
    mealType: meal.mealType,
    servings: meal.servings,
    ...amountTexts(meal),
    day: toLocalDate(new Date(meal.loggedAt), timezone),
  };
}

/**
 * What one serving holds.
 *
 * The form shows it rounded, but only the total is stored, so the amounts an edit left alone
 * are worked out from that exactly. Sent as shown, a 100 kcal meal of 3 servings would become
 * 99 by changing its name.
 */
export function servingAmounts(typed: AmountTexts, meal?: EditableMeal): Macros {
  const amounts = meal ? perServing(meal.macros, meal.servings) : { ...ZERO_MACROS };
  const shown = meal && amountTexts(meal);
  for (const { field, macro } of AMOUNTS) {
    if (typed[field] !== shown?.[field]) amounts[macro] = readAmount(typed[field]);
  }
  return amounts;
}

/** What to send for an edited meal: only what changed. */
export function mealChanges(
  meal: EditableMeal,
  fields: MealFields,
  { timezone, today, now = new Date() }: { timezone: string; today: LocalDate; now?: Date },
): UpdateFoodEntryInput {
  const was = mealFields(meal, timezone);

  const changes: UpdateFoodEntryInput = changedFields(
    { name: was.name, mealType: was.mealType, servings: was.servings },
    { name: fields.name.trim(), mealType: fields.mealType, servings: fields.servings },
  );

  // The server multiplies, so servings and amounts are changed together.
  const retyped = AMOUNTS.some(({ field }) => fields[field] !== was[field]);
  if (changes.servings !== undefined || retyped) {
    changes.macrosPerServing = servingAmounts(fields, meal);
  }

  if (fields.day !== was.day) {
    changes.loggedAt =
      fields.day === today ? now : momentOn(fields.day, timezone, MEAL_HOUR[fields.mealType]);
  }

  return changes;
}
