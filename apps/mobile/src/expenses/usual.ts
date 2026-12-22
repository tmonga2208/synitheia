import { queryOptions } from '@tanstack/react-query';
import type { UsualExpenses } from '@synitheia/shared';
import { api } from '../api/client.js';

/**
 * What the user usually does with each payee. Under 'expenses', so any change to one
 * refreshes it.
 *
 * Only ever a head start: with no answer (offline, or an older server) the forms work as
 * they would for someone new, so it is not retried and its failure is not shown.
 */
export const usualQuery = queryOptions({
  queryKey: ['expenses', 'usual'],
  queryFn: () => api.get<UsualExpenses>('/expenses/usual'),
  retry: false,
});
