import { queryOptions, type QueryClient } from '@tanstack/react-query';
import type { LocalDate, Macros, UsualMeal } from '@synitheia/shared';
import { api } from '../api/client.js';
import type { ListResponse } from '../api/types.js';
import type { EditableMeal } from './mealEdit.js';

export interface WireFoodEntry extends EditableMeal {
  _id: string;
  /** 'inferred' when it came from a photo estimate rather than being typed. */
  source: string;
}

export interface FoodResponse {
  items: WireFoodEntry[];
  daily: { totals: Macros; entryCount: number };
}

/** A day's meals. Null is today, whose key does not change at midnight (src/offline/newDay.ts). */
export function foodQuery(day: LocalDate | null) {
  return queryOptions({
    queryKey: day === null ? ['food'] : ['food', day],
    queryFn: () => api.get<FoodResponse>(day === null ? '/food' : `/food?localDate=${day}`),
  });
}

/**
 * What the user eats again and again. Only ever a shortcut: with no answer (offline, or an
 * older server) it is simply not offered, so it is not retried and its failure is not shown.
 */
export const usualMealsQuery = queryOptions({
  queryKey: ['food', 'usual'],
  queryFn: () => api.get<ListResponse<UsualMeal>>('/food/usual'),
  retry: false,
});

/** After any change to a meal: every day's list, Today, and the pages of past days. */
export function refreshFood(client: QueryClient): Promise<unknown> {
  return Promise.all(
    [['food'], ['today'], ['day'], ['month']].map((queryKey) =>
      client.invalidateQueries({ queryKey }),
    ),
  );
}
