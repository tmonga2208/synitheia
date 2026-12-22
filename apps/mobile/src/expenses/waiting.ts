import { queryOptions } from '@tanstack/react-query';
import { formatShortDayLabel, toLocalDate, type IngestionChannel } from '@synitheia/shared';
import { api } from '../api/client.js';
import type { ListResponse, WireIngestion } from '../api/types.js';

/**
 * Imports read but not finished: a statement whose payments were left half reviewed.
 *
 * The server keeps one for a week. Until now nothing in the app led back to it, so leaving
 * the review meant importing the file again. Under 'expenses', so finishing one refreshes it.
 */
export const waitingQuery = queryOptions({
  queryKey: ['expenses', 'waiting'],
  queryFn: () => api.get<ListResponse<WireIngestion>>('/expenses/ingestions'),
});

const FROM: Record<IngestionChannel, string> = {
  pdf: 'a statement',
  csv: 'a statement',
  screenshot: 'a screenshot',
  text: 'a message',
  email: 'an email',
};

export interface WaitingImport {
  id: string;
  title: string;
  detail: string;
}

/** The ones with payments to go through. One still locked has none until it is opened. */
export function waitingImports(items: WireIngestion[], timezone: string): WaitingImport[] {
  return items
    .filter((i) => i.status === 'needs_review' && i.drafts.length > 0)
    .map((i) => ({
      id: i._id,
      title: `${i.drafts.length} ${i.drafts.length === 1 ? 'payment' : 'payments'} to review`,
      detail: `From ${FROM[i.channel]} · kept until ${formatShortDayLabel(toLocalDate(new Date(i.expiresAt), timezone))}`,
    }));
}
