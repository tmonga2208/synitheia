import type { BillingCycle, UpdateSubscriptionInput } from '@synitheia/shared';
import { changedFields } from '../forms/changedFields.js';

/** What a bill's form holds. */
export interface BillFields {
  name: string;
  amountMinor: number;
  categoryId: string;
  autoPost: boolean;
  cycle: BillingCycle;
  /** The day of the month, or the weekday (0 = Monday) for a weekly bill. */
  anchorDay: number;
  /** 1 = January. Only for a bill that does not come every month. */
  anchorMonth: number | null;
}

/** Whether a bill needs to know which month it falls in, not only which day. */
export function hasMonth(cycle: BillingCycle): boolean {
  return cycle === 'quarterly' || cycle === 'yearly';
}

/** The month before or after, going round the year. 1 = January. */
export function stepMonth(month: number, by: 1 | -1): number {
  return ((month - 1 + by + 12) % 12) + 1;
}

/**
 * What to send for an edited bill: only what changed, except that the parts of its date go
 * together. The server works the next one out from them, and only when it is sent the day or
 * the cycle, so a changed month on its own would change nothing.
 */
export function billChanges(was: BillFields, next: BillFields): UpdateSubscriptionInput {
  const about = ({ name, amountMinor, categoryId, autoPost }: BillFields) => ({
    name,
    amountMinor,
    categoryId,
    autoPost,
  });
  const date = ({ cycle, anchorDay, anchorMonth }: BillFields) => ({
    cycle,
    anchorDay,
    anchorMonth: hasMonth(cycle) ? anchorMonth : null,
  });

  const moved = Object.keys(changedFields(date(was), date(next))).length > 0;
  return { ...changedFields(about(was), about(next)), ...(moved ? date(next) : {}) };
}
