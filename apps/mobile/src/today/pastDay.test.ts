import { describe, expect, it } from 'vitest';
import { asLocalDate, toLocalDate } from '@synitheia/shared';
import {
  MEAL_HOUR,
  WATER_HOUR,
  dayInWords,
  dayName,
  isStandIn,
  mealTime,
  momentOn,
} from './pastDay.js';

const INDIA = 'Asia/Kolkata';
const friday = asLocalDate('2026-12-18');

describe('momentOn', () => {
  it('is that hour on that day where the user lives', () => {
    expect(momentOn(friday, INDIA, 13).toISOString()).toBe('2026-12-18T07:30:00.000Z');
  });

  it('stays on the day for every hour used, on days the clocks change too', () => {
    const hours = [WATER_HOUR, ...Object.values(MEAL_HOUR)];
    // New York loses an hour on 8 March 2026 and gains one on 1 November.
    for (const day of ['2026-03-08', '2026-11-01', '2026-12-18'].map(asLocalDate)) {
      for (const hour of hours) {
        const moment = momentOn(day, 'America/New_York', hour);
        expect(toLocalDate(moment, 'America/New_York')).toBe(day);
      }
    }
  });
});

describe('isStandIn', () => {
  it('knows a time we filled in, so it is not shown as one the user gave', () => {
    // Whichever meal it was for: one added as lunch may be changed to dinner later.
    for (const hour of [WATER_HOUR, ...Object.values(MEAL_HOUR)]) {
      expect(isStandIn(momentOn(friday, INDIA, hour), INDIA)).toBe(true);
    }
  });

  it('is false for a real time', () => {
    expect(isStandIn(new Date('2026-12-18T07:30:12.345Z'), INDIA)).toBe(false);
    expect(isStandIn(new Date('2026-12-18T09:00:00.000Z'), INDIA)).toBe(false);
  });
});

describe('mealTime', () => {
  it('is the meal’s usual hour on an earlier day', () => {
    expect(mealTime(friday, 'dinner', INDIA)).toEqual(new Date('2026-12-18T14:30:00.000Z'));
  });

  it('is left to the server today, which knows the time', () => {
    expect(mealTime(null, 'dinner', INDIA)).toBeUndefined();
  });
});

describe('a day’s name', () => {
  const today = asLocalDate('2026-12-22');
  const yesterday = asLocalDate('2026-12-21');

  it('stands on its own over a list', () => {
    expect(dayName(today, today)).toBe('Today');
    expect(dayName(yesterday, today)).toBe('Yesterday');
    expect(dayName(friday, today)).toBe('Fri, Dec 18');
  });

  it('and is said differently in a sentence', () => {
    expect(dayInWords(today, today)).toBe('today');
    expect(dayInWords(yesterday, today)).toBe('yesterday');
    expect(dayInWords(friday, today)).toBe('on Fri, Dec 18');
  });
});
