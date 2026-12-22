import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { AuthedUser } from '../../core/auth-guard.js';
import { createFoodEntry, usualMealsFor } from './service.js';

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
  await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})));
});

const person = (): AuthedUser => ({
  id: new Types.ObjectId().toString(),
  timezone: 'Asia/Kolkata',
  currency: 'INR',
});

const ate = (user: AuthedUser, name: string, calories: number, day: string, servings = 1) =>
  createFoodEntry(user, {
    name,
    mealType: 'lunch',
    servings,
    macrosPerServing: { calories, proteinG: 0, carbsG: 0, fatG: 0 },
    loggedAt: new Date(`${day}T07:30:00Z`),
  });

describe('usual meals', () => {
  it('are what this person eats, with the amounts of the last time', async () => {
    const user = person();
    const other = person();
    // Logged out of order: yesterday's lunch was added after today's.
    await ate(user, 'Dal rice', 210, '2026-12-20', 2);
    await ate(user, 'Dal rice', 300, '2026-12-19');
    await ate(other, 'Pizza', 800, '2026-12-19');
    await ate(other, 'Pizza', 800, '2026-12-20');

    expect(await usualMealsFor(user)).toEqual([
      {
        name: 'Dal rice',
        mealTypes: ['lunch'],
        servings: 2,
        macros: { calories: 420, proteinG: 0, carbsG: 0, fatG: 0 },
      },
    ]);
  });
});
