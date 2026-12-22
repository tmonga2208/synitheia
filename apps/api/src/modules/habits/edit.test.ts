import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { addLocalDays, todayLocalDate } from '@synitheia/shared';
import { HabitLogModel, HabitModel, PersonalEventModel, UserModel, XpAwardModel } from '../../db/models.js';
import type { AuthedUser } from '../../core/auth-guard.js';
import { createHabit, logHabit, updateHabit } from './service.js';

let mongo: MongoMemoryReplSet;

const IST = 'Asia/Kolkata';
const today = todayLocalDate(IST);
const yesterday = addLocalDays(today, -1);

beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
  await Promise.all([XpAwardModel.syncIndexes(), HabitLogModel.syncIndexes(), PersonalEventModel.syncIndexes()]);
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

afterEach(async () => {
  await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
});

/** "Drink water", 5 glasses a day, reminded at 7:30 PM. */
async function glasses() {
  const u = await UserModel.create({
    email: `${new Types.ObjectId().toString()}@example.com`,
    name: 'Reader',
    timezone: IST,
    currency: 'INR',
  });
  const user: AuthedUser = { id: u._id.toString(), timezone: IST, currency: 'INR' };
  const habit = await createHabit(user, {
    name: 'Drink water',
    icon: 'droplets',
    color: '#7D927D',
    category: 'Health',
    frequency: 'daily',
    measure: 'count',
    targetCount: 5,
    unit: 'glasses',
    reminderTime: '19:30',
  });
  return { user, id: habit.id as string };
}

const logOn = (id: string, localDate: string) => HabitLogModel.findOne({ habitId: id, localDate }).lean();
const completions = (user: AuthedUser) =>
  PersonalEventModel.find({ userId: new Types.ObjectId(user.id), type: 'habit.completed' }).lean();

describe('editing a habit', () => {
  it('leaves everything that was not sent as it was', async () => {
    const { user, id } = await glasses();
    await logHabit(user, id, { localDate: today, count: 5 });
    const { name: _name, updatedAt: _updated, ...before } = (await HabitModel.findById(id).lean()) as Record<string, unknown>;

    await updateHabit(user, id, { name: 'Water' });

    const { name, updatedAt: _now, ...after } = (await HabitModel.findById(id).lean()) as Record<string, unknown>;
    expect(name).toBe('Water');
    expect(after).toEqual(before);
    expect(after.currentStreak).toBe(1);
  });

  it('counts today as done when the goal drops to what was already done', async () => {
    const { user, id } = await glasses();
    await logHabit(user, id, { localDate: today, count: 3 });

    const habit = await updateHabit(user, id, { targetCount: 3 });

    expect(await logOn(id, today)).toMatchObject({ count: 3, targetCount: 3 });
    expect(habit.currentStreak).toBe(1);
    expect(await completions(user)).toHaveLength(1);
  });

  it('reopens today when the goal is raised, and leaves the days before it done', async () => {
    const { user, id } = await glasses();
    await logHabit(user, id, { localDate: yesterday, count: 5 });
    await logHabit(user, id, { localDate: today, count: 5 });

    const habit = await updateHabit(user, id, { targetCount: 8 });

    expect(await logOn(id, today)).toMatchObject({ count: 5, targetCount: 8, completedAt: null });
    expect(await logOn(id, yesterday)).toMatchObject({ count: 5, targetCount: 5 });
    expect(habit.currentStreak).toBe(1);
    expect((await completions(user)).map((e) => e.localDate)).toEqual([yesterday]);
  });

  it('does not log today by itself when nothing was logged', async () => {
    const { user, id } = await glasses();

    await updateHabit(user, id, { targetCount: 3 });

    expect(await logOn(id, today)).toBeNull();
  });

  // 5 glasses are not 5 minutes. A day that was done stays done; a part-done one starts over.
  it('does not read what was counted before as an amount of something else', async () => {
    const { user, id } = await glasses();
    await logHabit(user, id, { localDate: today, count: 5 });

    await updateHabit(user, id, { measure: 'duration', targetCount: 20, unit: 'min' });
    expect(await logOn(id, today)).toMatchObject({ count: 20, targetCount: 20 });

    await logHabit(user, id, { localDate: today, count: 10 });
    await updateHabit(user, id, { measure: 'steps', targetCount: 8000, unit: 'steps' });
    expect(await logOn(id, today)).toMatchObject({ count: 0, targetCount: 8000 });
  });
});
