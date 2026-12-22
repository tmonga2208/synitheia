import { describe, expect, it } from 'vitest';
import { billWarnings, type WarnedBill } from './billWarnings.js';

// Monday 26 October 2026, 08:00 on the phone.
const NOW = new Date(2026, 9, 26, 8, 0, 0);

function bill(overrides: Partial<WarnedBill> = {}): WarnedBill {
  return {
    name: 'Netflix',
    amountMinor: 64_900,
    cycle: 'monthly',
    anchorDay: 30,
    anchorMonth: null,
    nextDueDate: '2026-10-30',
    autoPost: true,
    ...overrides,
  };
}

const warn = (bills: WarnedBill[], now = NOW) =>
  billWarnings({ now, bills, currency: 'INR', horizonDays: 14 });

describe('billWarnings', () => {
  it('warns at nine the morning before, with the amount and what the app will do', () => {
    const [warning, ...rest] = warn([bill()]);

    expect(rest).toEqual([]);
    expect(warning).toMatchObject({
      date: new Date(2026, 9, 29, 9, 0, 0),
      title: 'Netflix is due tomorrow',
      body: '₹649. It will be added to your expenses.',
      data: { source: 'synitheia-reminder', kind: 'bill', route: '/subscriptions' },
    });
  });

  it('says it will ask first, for a bill that is not added by itself', () => {
    expect(warn([bill({ autoPost: false })])[0]!.body).toBe(
      '₹649. You’ll be asked before it’s added.',
    );
  });

  it('puts bills due the same day in one warning', () => {
    const warnings = warn([bill(), bill({ name: 'Rent', amountMinor: 1_050_000 })]);

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      title: '2 bills are due tomorrow',
      body: 'Netflix and Rent: ₹11,149 in all.',
    });
  });

  it('warns every week for a weekly bill', () => {
    // Due on Fridays.
    const warnings = warn([bill({ cycle: 'weekly', anchorDay: 4 })]);

    expect(warnings.map((w) => w.date)).toEqual([
      new Date(2026, 9, 29, 9, 0, 0),
      new Date(2026, 10, 5, 9, 0, 0),
    ]);
    expect(new Set(warnings.map((w) => w.identifier)).size).toBe(2);
  });

  it('says nothing once that morning has gone', () => {
    const tomorrow = bill({ anchorDay: 27, nextDueDate: '2026-10-27' });

    expect(warn([tomorrow])).toHaveLength(1);
    expect(warn([tomorrow], new Date(2026, 9, 26, 9, 0, 1))).toEqual([]);
  });

  it('says nothing about a bill further off than the plan reaches', () => {
    expect(warn([bill({ nextDueDate: '2026-11-30' })])).toEqual([]);
  });

  it('moves past a date the server has not caught up with yet', () => {
    // Due yesterday, not yet added; the next one is what there is to warn about.
    const warnings = warn([bill({ cycle: 'weekly', anchorDay: 6, nextDueDate: '2026-10-25' })]);

    expect(warnings[0]!.date).toEqual(new Date(2026, 9, 31, 9, 0, 0));
  });
});
