import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LocalDate } from '@synitheia/shared';
import { ExpenseCategoryModel, ExpenseModel, PersonalEventModel, UserModel } from '../../db/models.js';
import { buildDailySummary } from '../../context/aggregator.js';
import type { AuthedUser } from '../../core/auth-guard.js';
import { ingestCsv } from './ingestion.js';
import { createExpense, totalsFor, updateExpense } from './service.js';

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

const DAY = '2026-09-04' as LocalDate;

/** ₹42,000 of rent, filed from a statement. */
async function rent(extra: object = {}) {
  const u = await UserModel.create({
    email: `${new Types.ObjectId().toString()}@example.com`,
    name: 'Reader',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
  });
  const user: AuthedUser = { id: u._id.toString(), timezone: 'Asia/Kolkata', currency: 'INR' };
  const category = await ExpenseCategoryModel.create({ userId: u._id, name: 'Other', icon: 'circle', color: '#A3A3A0' });
  const expense = await createExpense(user, {
    amountMinor: 4_200_000,
    categoryId: category._id.toString(),
    merchant: 'Bank transfer',
    occurredAt: new Date('2026-09-04T06:30:00Z'),
    ingestionId: new Types.ObjectId().toString(),
    ...extra,
  });
  return { user, id: expense._id.toString() };
}

const share = { amountMinor: 1_050_000, billAmountMinor: 4_200_000 };

describe('your share of an expense', () => {
  it('counts only your share, on an expense already imported', async () => {
    const { user, id } = await rent();

    await updateExpense(user, id, share);

    expect((await totalsFor(user, DAY, DAY)).totalMinor).toBe(1_050_000);
    expect(await ExpenseModel.findById(id).lean()).toMatchObject(share);
  });

  it('goes back to the whole payment', async () => {
    const { user, id } = await rent();
    await updateExpense(user, id, share);

    await updateExpense(user, id, { amountMinor: 4_200_000, billAmountMinor: null });

    expect(await ExpenseModel.findById(id).lean()).toMatchObject({ amountMinor: 4_200_000, billAmountMinor: null });
  });

  it('refuses a share bigger than what was paid', async () => {
    const { user, id } = await rent();
    await expect(updateExpense(user, id, { billAmountMinor: 1_000_000 })).rejects.toThrow('cannot be more');
  });

  it('forgets the full payment when an older app raises the amount past it', async () => {
    const { user, id } = await rent();
    await updateExpense(user, id, share);

    await updateExpense(user, id, { amountMinor: 5_000_000 });

    expect(await ExpenseModel.findById(id).lean()).toMatchObject({ amountMinor: 5_000_000, billAmountMinor: null });
  });

  it('leaves an expense split with people as it was split', async () => {
    const { user, id } = await rent({
      participants: [{ name: 'Ana', contactId: null, shareMinor: 1_050_000 }],
    });
    await expect(updateExpense(user, id, share)).rejects.toThrow('split with people');
  });

  it('is still recognised when the same payment arrives on another statement', async () => {
    const { user, id } = await rent();
    await updateExpense(user, id, share);

    const again = await ingestCsv(user, 'Date,Description,Debit\n2026-09-04,Bank transfer,42000.00\n');

    expect(again.drafts[0]).toMatchObject({ amountMinor: 4_200_000 });
    expect(again.drafts[0]!.duplicateOfExpenseId?.toString()).toBe(id);
  });
});

describe('money saved', () => {
  it('leaves the day, its summary and the timeline total when marked, and returns when unmarked', async () => {
    const { user, id } = await rent();

    await updateExpense(user, id, { isSaving: true });

    expect(await totalsFor(user, DAY, DAY)).toMatchObject({ totalMinor: 0, savedMinor: 4_200_000 });
    expect((await buildDailySummary(user.id, DAY)).expenses).toMatchObject({ totalMinor: 0, count: 0 });
    expect((await PersonalEventModel.findOne({ refId: id }).lean())?.metadata).toMatchObject({ isSaving: true });

    await updateExpense(user, id, { isSaving: false });

    expect(await totalsFor(user, DAY, DAY)).toMatchObject({ totalMinor: 4_200_000, savedMinor: 0 });
  });
});
