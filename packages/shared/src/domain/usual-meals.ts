import { perServing, type Macros, type MealType } from './nutrition.js';
import { byUse, payeeKey, startsAWord } from './usual.js';

/**
 * What the user usually eats, by counting what they logged before: the same dal rice most
 * days should be one tap, not a form. Like usual expenses, plain counting and no model.
 */

/** The parts of a logged meal this reads. */
export interface PastMeal {
  name: string;
  mealType: MealType;
  servings: number;
  /** Totals for `servings`, as they are stored. */
  macros: Macros;
}

/** A meal worth offering to add again, with the amounts it had last time. */
export interface UsualMeal {
  name: string;
  /** The meals it is eaten at, most often first. */
  mealTypes: MealType[];
  servings: number;
  macros: Macros;
}

const MAX_USUAL_MEALS = 12;

/** @param past newest first. */
export function usualMeals(past: readonly PastMeal[]): UsualMeal[] {
  // Keyed as payees are: "Dal Rice" and "dal rice " are the same meal.
  const groups = new Map<string, PastMeal[]>();
  for (const meal of past) {
    const key = payeeKey(meal.name);
    if (key !== '') groups.set(key, [...(groups.get(key) ?? []), meal]);
  }

  return [...groups.values()]
    .filter((meals) => meals.length > 1)
    .sort((a, b) => b.length - a.length)
    .slice(0, MAX_USUAL_MEALS)
    .map((meals) => ({
      name: meals[0]!.name.trim(),
      mealTypes: byUse(meals.map((m) => m.mealType)),
      servings: meals[0]!.servings,
      macros: meals[0]!.macros,
    }));
}

/**
 * The few to show: what is eaten at this meal first, then the rest.
 * @param meal the meal it is time for, or null when adding to an earlier day.
 */
export function mealsToOffer(
  usual: readonly UsualMeal[],
  meal: MealType | null,
  limit = 4,
): UsualMeal[] {
  const eatenNow = (m: UsualMeal) => meal !== null && m.mealTypes.includes(meal);
  return [...usual.filter(eatenNow), ...usual.filter((m) => !eatenNow(m))].slice(0, limit);
}

/**
 * Usual meals to offer for what has been typed so far. Unlike a payee, one typed in full is
 * still offered: it is how its calories are filled in.
 */
export function suggestMeals(usual: readonly UsualMeal[], typed: string, limit = 3): UsualMeal[] {
  const key = payeeKey(typed);
  return usual.filter((meal) => startsAWord(key, payeeKey(meal.name))).slice(0, limit);
}

/**
 * The same meal again, ready to send. It counts as the meal it is time for when it is ever
 * eaten then. Otherwise it is its usual one, added late: breakfast tapped at dinner time.
 */
export function mealToLog(usual: UsualMeal, meal: MealType | null) {
  return {
    name: usual.name,
    mealType: meal !== null && usual.mealTypes.includes(meal) ? meal : usual.mealTypes[0]!,
    servings: usual.servings,
    macrosPerServing: perServing(usual.macros, usual.servings),
  };
}
