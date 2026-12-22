import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it } from 'vitest';
import { asLocalDate, type LocalDate, type TodayResponse } from '@synitheia/shared';
import type { HabitHistory, WireHabit } from '../api/types.js';
import { habitOn, showDayCount, withDayCount } from './dayLog.js';

const monday = asLocalDate('2026-12-14');
const friday = asLocalDate('2026-12-18');
const today = asLocalDate('2026-12-22');

const history: HabitHistory = {
  logs: [{ localDate: monday, count: 20, targetCount: 20, complete: true }],
  scheduledPeriods: 30,
  completedPeriods: 1,
  completionRate: 1 / 30,
  currentStreak: 0,
  longestStreak: 1,
};

describe('withDayCount', () => {
  it('fills in a day that had nothing, and leaves the others', () => {
    expect(withDayCount(history, friday, 20, () => 20).logs).toEqual([
      { localDate: monday, count: 20, targetCount: 20, complete: true },
      { localDate: friday, count: 20, targetCount: 20, complete: true },
    ]);
  });

  it('changes a day that was already logged', () => {
    expect(withDayCount(history, monday, 20, (n) => n - 20).logs).toEqual([
      { localDate: monday, count: 0, targetCount: 20, complete: false },
    ]);
  });

  it('scores the day against the goal as it is now, as the server does', () => {
    expect(withDayCount(history, monday, 30, (n) => n).logs[0]).toMatchObject({
      targetCount: 30,
      complete: false,
    });
  });

  it('never goes below nothing', () => {
    expect(withDayCount(history, monday, 20, () => -5).logs[0]!.count).toBe(0);
  });
});

describe('showDayCount', () => {
  let client: QueryClient;
  const reading = { id: 'reading', targetCount: 20 };

  beforeEach(() => {
    client = new QueryClient();
    client.setQueryData(['today'], {
      localDate: today,
      habits: [{ id: 'reading', targetCount: 20, todayCount: 5, todayComplete: false }],
    } as unknown as TodayResponse);
    client.setQueryData(['habit-history', 'reading'], history);
  });

  const onToday = () => client.getQueryData<TodayResponse>(['today'])!.habits[0]!.todayCount;
  const onCalendar = (day: LocalDate) =>
    client
      .getQueryData<HabitHistory>(['habit-history', 'reading'])!
      .logs.find((l) => l.localDate === day)?.count;

  it('changes an earlier day on the habit’s calendar, and leaves Today alone', () => {
    showDayCount(client, reading, friday, () => 20);

    expect(onCalendar(friday)).toBe(20);
    expect(onToday()).toBe(5);
  });

  it('changes today in both places', () => {
    showDayCount(client, reading, today, () => 20);

    expect(onCalendar(today)).toBe(20);
    expect(onToday()).toBe(20);
  });

  it('is fine with neither loaded yet', () => {
    client.clear();
    showDayCount(client, reading, friday, () => 20);

    expect(client.getQueryData(['habit-history', 'reading'])).toBeUndefined();
  });
});

describe('habitOn', () => {
  const wire = {
    _id: 'reading',
    name: 'Reading',
    targetCount: 20,
    createdAt: '2026-10-01T09:00:00.000Z',
    updatedAt: '2026-10-01T09:00:00.000Z',
    archivedAt: null,
  } as WireHabit;

  it('is the habit with how far it got on one day', () => {
    expect(habitOn(wire, 20)).toMatchObject({ id: 'reading', todayCount: 20, todayComplete: true });
    expect(habitOn(wire, 5)).toMatchObject({ todayCount: 5, todayComplete: false });
  });
});
