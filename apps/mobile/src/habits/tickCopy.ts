import { formatHabitProgress, measureOf, type HabitMeasure } from '@synitheia/shared';

/**
 * What a habit tap did, for the toast that offers to undo it: "Reading done".
 * @param when the day it was for, when that was not today: "yesterday", "on Fri, Dec 18".
 */
export function tickMessage(
  habit: { name: string; measure?: HabitMeasure | null; targetCount: number; unit?: string | null },
  count: number,
  when?: string,
): string {
  const day = when ? ` ${when}` : '';
  if (count >= habit.targetCount) return `${habit.name} done${day}`;
  // A tick has no amount to report, only that it is off.
  if (measureOf(habit) === 'check') return `${habit.name} not done${day}`;
  return `${habit.name}${day}: ${formatHabitProgress(habit, count)}`;
}
