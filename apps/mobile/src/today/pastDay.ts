import {
  addLocalDays,
  formatShortDayLabel,
  startOfLocalDay,
  toLocalDate,
  type LocalDate,
  type MealType,
} from '@synitheia/shared';

/**
 * Adding to an earlier day: a glass of water or a meal that was forgotten.
 *
 * Nobody is asked what time it was. A usual hour stands in, which files it under the right
 * day, and the lists leave that time out rather than show it as one the user gave.
 */

export const WATER_HOUR = 12;

export const MEAL_HOUR: Record<MealType, number> = {
  breakfast: 8,
  lunch: 13,
  snack: 17,
  dinner: 20,
};

/** `hour` o'clock on that day, where the user lives. */
export function momentOn(day: LocalDate, timezone: string, hour: number): Date {
  return new Date(startOfLocalDay(day, timezone).getTime() + hour * 60 * 60 * 1000);
}

/** When a meal on that day was eaten: its usual hour. Null is today, which the server stamps. */
export function mealTime(day: LocalDate | null, meal: MealType, timezone: string): Date | undefined {
  return day === null ? undefined : momentOn(day, timezone, MEAL_HOUR[meal]);
}

/**
 * Whether a time is one filled in here. The moment something is logged is never on the hour
 * to the millisecond.
 */
export function isStandIn(instant: Date, timezone: string): boolean {
  const day = toLocalDate(instant, timezone);
  return [WATER_HOUR, ...Object.values(MEAL_HOUR)].some(
    (hour) => momentOn(day, timezone, hour).getTime() === instant.getTime(),
  );
}

/** A day on its own, over a list: "Yesterday", "Fri, Dec 18". */
export function dayName(day: LocalDate, today: LocalDate): string {
  if (day === today) return 'Today';
  if (day === addLocalDays(today, -1)) return 'Yesterday';
  return formatShortDayLabel(day);
}

/** A day as said in a sentence: "yesterday", "on Fri, Dec 18". */
export function dayInWords(day: LocalDate, today: LocalDate): string {
  const name = dayName(day, today);
  return name === 'Today' || name === 'Yesterday' ? name.toLowerCase() : `on ${name}`;
}
