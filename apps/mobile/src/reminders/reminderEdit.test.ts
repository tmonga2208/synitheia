import { describe, expect, it } from 'vitest';
import type { WireReminder } from '../api/types.js';
import { reminderChanges } from './reminderEdit.js';

const daily: WireReminder = {
  _id: 'r1',
  userId: 'u1',
  kind: 'water',
  refId: null,
  label: 'Drink water',
  repeat: 'daily',
  time: '19:30',
  weekdays: [4, 0],
  intervalMinutes: null,
  windowStart: null,
  windowEnd: null,
  enabled: true,
  lastFiredAt: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
};

const unchanged = { label: 'Drink water', kind: 'water', time: '19:30', weekdays: [0, 4] } as const;

describe('reminderChanges', () => {
  it('is only what changed', () => {
    expect(reminderChanges(daily, { ...unchanged, time: '20:00' })).toEqual({ time: '20:00' });
  });

  it('is nothing when the same days were picked in another order', () => {
    expect(reminderChanges(daily, unchanged)).toEqual({});
  });

  it('goes back to every day when the days are cleared', () => {
    expect(reminderChanges(daily, { ...unchanged, weekdays: [] })).toEqual({ weekdays: [] });
  });

  it('ignores space around the words', () => {
    expect(reminderChanges(daily, { ...unchanged, label: ' Drink water ' })).toEqual({});
  });

  it('leaves the schedule of one that repeats through the day alone', () => {
    // Its form has no clock and no days, so what they hold means nothing.
    const hourly: WireReminder = {
      ...daily,
      repeat: 'interval',
      time: null,
      weekdays: [],
      intervalMinutes: 60,
    };

    expect(reminderChanges(hourly, { ...unchanged, label: 'Sip' })).toEqual({ label: 'Sip' });
  });
});
