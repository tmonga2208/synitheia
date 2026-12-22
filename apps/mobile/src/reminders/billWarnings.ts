import {
  asLocalDate,
  asMinor,
  formatMoney,
  nextDueAfter,
  type BillingCycle,
  type LocalDate,
} from '@synitheia/shared';
import { nameList } from './nameList.js';
import type { PlannedNotification } from './plan.js';

/** The parts of a bill a warning needs. */
export interface WarnedBill {
  name: string;
  amountMinor: number;
  cycle: BillingCycle;
  anchorDay: number;
  anchorMonth?: number | null;
  nextDueDate: string;
  autoPost: boolean;
}

interface Input {
  now: Date;
  bills: WarnedBill[];
  currency: string;
  /** How many days ahead to plan, today included. */
  horizonDays: number;
}

/** The morning before, while there is a day left to move money or cancel. */
const WARN_AT_HOUR = 9;

/** Nine in the morning on the day before, in the phone's own time. */
function morningBefore(due: LocalDate): Date {
  const [year, month, day] = due.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, day - 1, WARN_AT_HOUR);
}

/** The days a bill falls due that can still be warned about, up to `last`. */
function dueDays(bill: WarnedBill, now: Date, last: Date): LocalDate[] {
  const days: LocalDate[] = [];
  let due = asLocalDate(bill.nextDueDate);
  while (morningBefore(due) <= last) {
    if (morningBefore(due) > now) days.push(due);
    due = nextDueAfter(due, bill.cycle, bill.anchorDay, bill.anchorMonth ?? null);
  }
  return days;
}

/** One warning the morning before each day that bills fall due. */
export function billWarnings({ now, bills, currency, horizonDays }: Input): PlannedNotification[] {
  const last = new Date(now.getFullYear(), now.getMonth(), now.getDate() + horizonDays - 1, 23, 59);

  const byDay = new Map<LocalDate, WarnedBill[]>();
  for (const bill of bills) {
    for (const day of dueDays(bill, now, last)) byDay.set(day, [...(byDay.get(day) ?? []), bill]);
  }

  return [...byDay].map(([due, dueThen]) => {
    const [bill] = dueThen as [WarnedBill];
    const total = formatMoney(asMinor(dueThen.reduce((sum, b) => sum + b.amountMinor, 0)), currency);
    const one = dueThen.length === 1;

    return {
      identifier: `bills@${due}`,
      date: morningBefore(due),
      title: one ? `${bill.name} is due tomorrow` : `${dueThen.length} bills are due tomorrow`,
      body: one
        ? `${total}. ${bill.autoPost ? 'It will be added to your expenses.' : 'You’ll be asked before it’s added.'}`
        : `${nameList(dueThen.map((b) => b.name))}: ${total} in all.`,
      data: {
        source: 'synitheia-reminder',
        kind: 'bill',
        reminderId: null,
        habitId: null,
        route: '/subscriptions',
      },
    };
  });
}
