/** Something never set is left out by the server and null in a form: the same empty choice. */
function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Only what an edit changed.
 *
 * The server works things out again from some fields (a bill's next date from its day, a
 * habit's day from its goal), so a field that was not touched is not sent.
 */
export function changedFields<T extends object>(
  before: { [K in keyof T]?: unknown },
  after: T,
): Partial<T> {
  const changed: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (!same(before[key], after[key])) changed[key] = after[key];
  }
  return changed;
}
