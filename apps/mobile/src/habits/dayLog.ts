import type { QueryClient } from '@tanstack/react-query';
import type { LocalDate, TodayResponse } from '@synitheia/shared';
import type { HabitHistory, WireHabit } from '../api/types.js';
import { withHabitCount } from './logAmount.js';

type TodayHabit = TodayResponse['habits'][number];

/** A habit with how far it got on one day: what its card and the amount sheet work from. */
export function habitOn(habit: WireHabit, count: number): TodayHabit {
  return {
    ...habit,
    id: habit._id,
    createdAt: new Date(habit.createdAt),
    updatedAt: new Date(habit.updatedAt),
    archivedAt: habit.archivedAt ? new Date(habit.archivedAt) : null,
    todayCount: count,
    todayComplete: count >= habit.targetCount,
  };
}

/**
 * A habit's history with one day's count changed: the optimistic step, and its rollback.
 * Only the day itself. The rate and the streak come back from the server, which counts them.
 */
export function withDayCount(
  history: HabitHistory,
  localDate: LocalDate,
  targetCount: number,
  update: (count: number) => number,
): HabitHistory {
  const known = history.logs.find((l) => l.localDate === localDate);
  const count = Math.max(0, update(known?.count ?? 0));
  const log = { localDate, count, targetCount, complete: count >= targetCount };
  return {
    ...history,
    logs: known ? history.logs.map((l) => (l === known ? log : l)) : [...history.logs, log],
  };
}

/** Show a day's new count wherever that day is on screen: the habit's calendar, and Today. */
export function showDayCount(
  client: QueryClient,
  habit: { id: string; targetCount: number },
  localDate: LocalDate,
  update: (count: number) => number,
): void {
  client.setQueryData<TodayResponse>(['today'], (today) =>
    today?.localDate === localDate ? withHabitCount(today, habit.id, update) : today,
  );
  client.setQueryData<HabitHistory>(['habit-history', habit.id], (history) =>
    history ? withDayCount(history, localDate, habit.targetCount, update) : history,
  );
}
