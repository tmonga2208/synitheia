import { describe, expect, it } from 'vitest';
import { changedFields } from './changedFields.js';

describe('changedFields', () => {
  it('is only what differs, so a renamed bill does not have its date worked out again', () => {
    expect(
      changedFields({ name: 'Netflix', anchorDay: 5 }, { name: 'Netflix HD', anchorDay: 5 }),
    ).toEqual({ name: 'Netflix HD' });
  });

  it('is empty when nothing was changed', () => {
    expect(changedFields({ name: 'Netflix' }, { name: 'Netflix' })).toEqual({});
  });

  it('counts something never set, which the server leaves out, as the empty choice', () => {
    expect(changedFields({ name: 'Read' }, { name: 'Read', category: null })).toEqual({});
  });

  it('keeps a choice that was cleared', () => {
    expect(changedFields({ category: 'Health' }, { category: null })).toEqual({ category: null });
  });

  it('compares lists by what is in them', () => {
    expect(changedFields({ weekdays: [0, 2] }, { weekdays: [0, 2] })).toEqual({});
    expect(changedFields({ weekdays: [0, 2] }, { weekdays: [0] })).toEqual({ weekdays: [0] });
  });
});
