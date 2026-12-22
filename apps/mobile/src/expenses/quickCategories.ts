/** Offered before there is any history to go on. */
const FIRST_GUESSES = ['Food', 'Groceries', 'Transport'];

interface Named {
  _id: string;
  name: string;
}

/**
 * The few categories shown before "More": the ones used most, always including the chosen one.
 *
 * The chosen one takes the last place when it is not among them, so the others stay where
 * they were under the user's thumb.
 */
export function quickCategories<T extends Named>(
  items: readonly T[],
  usualIds: readonly string[],
  chosenId: string | null,
  count = 3,
): T[] {
  const order = [
    ...usualIds.map((id) => items.find((c) => c._id === id)),
    ...FIRST_GUESSES.map((name) => items.find((c) => c.name === name)),
    ...items,
  ].filter((c): c is T => c !== undefined);
  const quick = [...new Set(order)].slice(0, count);

  const chosen = items.find((c) => c._id === chosenId);
  if (!chosen || quick.includes(chosen)) return quick;
  return [...quick.slice(0, count - 1), chosen];
}
