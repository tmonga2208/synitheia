import { describe, expect, it } from 'vitest';
import { updateHabitSchema } from './habit.js';
import { updateFoodEntrySchema } from './nutrition.js';
import { updateReminderSchema } from './reminder.js';
import { updateSubscriptionSchema } from './subscription.js';

/**
 * An edit sends only what changed. Were a default filled in for what was left out, renaming
 * a bill the user had set to ask first would quietly set it to be added by itself again.
 */
describe('an edit', () => {
  it.each([
    ['habit', updateHabitSchema, { name: 'Read' }],
    ['bill', updateSubscriptionSchema, { name: 'Rent' }],
    ['meal', updateFoodEntrySchema, { name: 'Dal rice' }],
    ['reminder', updateReminderSchema, { label: 'Stretch' }],
  ])('of a %s has nothing filled in for what was not sent', (_what, schema, patch) => {
    expect(schema.parse(patch)).toEqual(patch);
  });
});
