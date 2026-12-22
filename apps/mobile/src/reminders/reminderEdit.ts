import type { ReminderKind, UpdateReminderInput } from '@synitheia/shared';
import type { WireReminder } from '../api/types.js';
import { changedFields } from '../forms/changedFields.js';

/** What a reminder's form holds. */
export interface ReminderFields {
  label: string;
  kind: ReminderKind;
  time: string;
  /** 0 = Monday. None is every day. */
  weekdays: readonly number[];
}

function inOrder(weekdays: readonly number[]): number[] {
  return [...weekdays].sort((a, b) => a - b);
}

/**
 * What to send for an edited reminder: only what changed. One that repeats through the day
 * has no clock or days in its form, so only its words can change.
 */
export function reminderChanges(was: WireReminder, next: ReminderFields): UpdateReminderInput {
  const words = changedFields(was, { label: next.label.trim(), kind: next.kind });
  if (was.repeat === 'interval') return words;

  const schedule = changedFields(
    { time: was.time, weekdays: inOrder(was.weekdays) },
    { time: next.time, weekdays: inOrder(next.weekdays) },
  );
  return { ...words, ...schedule };
}
