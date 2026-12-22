import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';

vi.mock('../api/client.js', () => ({ api: {} }));
const { refreshFood, usualMealsQuery } = await import('./food.js');

it('loads the meals again after a change, but keeps the usual ones still while they are on screen', async () => {
  const client = new QueryClient();
  const meals = vi.fn(() => Promise.resolve({ items: [] }));
  const usual = vi.fn(() => Promise.resolve({ items: [] }));
  const close = [
    new QueryObserver(client, { queryKey: ['food'], queryFn: meals }).subscribe(() => undefined),
    new QueryObserver(client, { ...usualMealsQuery, queryFn: usual }).subscribe(() => undefined),
  ];
  await vi.waitFor(() => expect(client.isFetching()).toBe(0));

  await refreshFood(client);

  expect(meals).toHaveBeenCalledTimes(2);
  // Counted again, they would change places under a finger about to tap another.
  expect(usual).toHaveBeenCalledTimes(1);
  // The next time the screen opens, they are.
  expect(client.getQueryState(usualMealsQuery.queryKey)?.isInvalidated).toBe(true);
  close.forEach((stop) => stop());
});
