import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ExpenseCategoryModel, ExpenseModel, SubscriptionModel, UserModel } from '../../db/models.js';
import type { AuthedUser } from '../../core/auth-guard.js';
import { createSubscription, postDueSubscriptions, updateSubscription } from './service.js';

let mongo: MongoMemoryReplSet;

beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
});

/** Only the clock: the database driver still needs its real timers. */
function itIs(day: string) {
  vi.useFakeTimers({ toFake: ['Date'] });
  // Set apart from the call above, which does nothing once the clock is already a fake one.
  vi.setSystemTime(new Date(`${day}T06:30:00Z`));
}

/** Netflix, ₹649 on the 5th of each month, on the day it is due. */
async function netflix() {
  itIs('2026-11-05');
  const u = await UserModel.create({
    email: `${new Types.ObjectId().toString()}@example.com`,
    name: 'Reader',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
  });
  const user: AuthedUser = { id: u._id.toString(), timezone: 'Asia/Kolkata', currency: 'INR' };
  const category = await ExpenseCategoryModel.create({
    userId: u._id,
    name: 'Bills',
    icon: 'circle',
    color: '#A3A3A0',
  });
  const bill = await createSubscription(user, {
    name: 'Netflix',
    amountMinor: 64_900,
    categoryId: category._id.toString(),
    cycle: 'monthly',
    anchorDay: 5,
    autoPost: true,
  });
  return { user, id: bill._id.toString() };
}

const read = (id: string) => SubscriptionModel.findById(id).lean();

async function daysAdded(user: AuthedUser): Promise<string[]> {
  const added = await ExpenseModel.find({ userId: user.id }).sort({ localDate: 1 }).lean();
  return added.map((e) => e.localDate);
}

describe('editing a bill', () => {
  it('leaves everything that was not sent as it was', async () => {
    const { user, id } = await netflix();
    const { name: _name, updatedAt: _updated, ...before } = (await read(id)) as Record<string, unknown>;

    await updateSubscription(user, id, { name: 'Netflix Premium' });

    const { name, updatedAt: _now, ...after } = (await read(id)) as Record<string, unknown>;
    expect(name).toBe('Netflix Premium');
    expect(after).toEqual(before);
  });

  it('moves the due date to the new day', async () => {
    const { user, id } = await netflix();

    await updateSubscription(user, id, { anchorDay: 20 });

    expect(await read(id)).toMatchObject({ nextDueDate: '2026-11-20' });
  });

  // Saved again on its due date, after it was added, it was due "today" once more. It had
  // already been added today, so it was skipped, and then never moved on.
  it('is still added next month when it is changed on its due date', async () => {
    const { user, id } = await netflix();
    await postDueSubscriptions(user);

    await updateSubscription(user, id, { cycle: 'monthly', anchorDay: 5 });
    await postDueSubscriptions(user);
    itIs('2026-12-05');
    await postDueSubscriptions(user);

    expect(await daysAdded(user)).toEqual(['2026-11-05', '2026-12-05']);
  });

  // Rent added on the 1st, then moved to the 5th, must not be counted twice that month.
  it('is not added twice in a month when its day moves after it was added', async () => {
    const { user, id } = await netflix();
    await postDueSubscriptions(user);
    itIs('2026-11-07');

    await updateSubscription(user, id, { anchorDay: 20 });
    itIs('2026-11-25');
    await postDueSubscriptions(user);
    expect(await daysAdded(user)).toEqual(['2026-11-05']);

    itIs('2026-12-20');
    await postDueSubscriptions(user);
    expect(await daysAdded(user)).toEqual(['2026-11-05', '2026-12-20']);
  });

  it('is not added twice in a week when its weekday moves after it was added', async () => {
    const { user, id } = await netflix();
    // 2 November 2026 is a Monday, and 0 is Monday.
    itIs('2026-11-02');
    await updateSubscription(user, id, { cycle: 'weekly', anchorDay: 0 });
    await postDueSubscriptions(user);
    itIs('2026-11-03');

    await updateSubscription(user, id, { anchorDay: 3 });

    expect(await read(id)).toMatchObject({ nextDueDate: '2026-11-12' });
  });

  it('is due on the new schedule when a monthly bill becomes a yearly one', async () => {
    const { user, id } = await netflix();
    await postDueSubscriptions(user);
    itIs('2026-11-07');

    await updateSubscription(user, id, { cycle: 'yearly', anchorDay: 20, anchorMonth: 11 });

    expect(await read(id)).toMatchObject({ nextDueDate: '2026-11-20' });
  });
});
