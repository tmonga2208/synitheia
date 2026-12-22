import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import Fastify, { type FastifyRequest } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { todayLocalDate, type TodayResponse } from '@synitheia/shared';
import { ExpenseModel, UserModel, UserPreferenceModel } from '../../db/models.js';
import type { AuthedUser } from '../../core/auth-guard.js';
import { registerTodayRoutes } from './routes.js';

const IST = 'Asia/Kolkata';
let mongo: MongoMemoryReplSet;

beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri());
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

it('takes only real spending off the budget: not repaid shares, and not money saved', async () => {
  const created = await UserModel.create({
    email: `${new Types.ObjectId().toString()}@example.com`,
    name: 'Budget',
    timezone: IST,
    currency: 'INR',
  });
  const userId = created._id;
  const user: AuthedUser = { id: userId.toString(), timezone: IST, currency: 'INR' };
  await UserPreferenceModel.create({ userId, monthlyBudgetMinor: 5_000_000 });

  const expense = (extra: object) => ({
    userId,
    currency: 'INR',
    categoryId: new Types.ObjectId(),
    categoryName: 'Other',
    categoryColor: '#000000',
    occurredAt: new Date(),
    timezone: IST,
    localDate: todayLocalDate(IST),
    ...extra,
  });
  await ExpenseModel.create([
    expense({ amountMinor: 1_050_000, billAmountMinor: 4_200_000 }),
    expense({
      amountMinor: 100_000,
      participants: [{ name: 'Ana', contactId: null, shareMinor: 75_000, settledAt: new Date() }],
    }),
    expense({ amountMinor: 2_000_000, isSaving: true }),
  ]);

  const app = Fastify().withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorate('requireAuth', async (req: FastifyRequest) => {
    req.user = user;
  });
  await registerTodayRoutes(app);

  try {
    const res = await app.inject({ method: 'GET', url: '/today' });
    expect(res.statusCode).toBe(200);
    expect(res.json<TodayResponse>().expenses).toMatchObject({
      totalMinor: 1_075_000,
      count: 2,
      budgetRemainingMinor: 3_925_000,
    });
  } finally {
    await app.close();
  }
});
