import { describe, expect, it } from 'vitest';
import { perServing, scaleMacros, type Macros } from './nutrition.js';

describe('perServing', () => {
  // Only totals are stored. Editing a meal sends its amounts per serving, so a meal opened and
  // saved unchanged must come back to exactly the totals it had.
  it('gives back the same totals when multiplied out again', () => {
    const totals: Macros[] = [
      { calories: 100, proteinG: 12.3, carbsG: 0.1, fatG: 7.7 },
      { calories: 451, proteinG: 33.3, carbsG: 99.9, fatG: 0 },
    ];
    for (const total of totals) {
      for (const servings of [0.5, 0.3, 1, 1.5, 3, 7]) {
        expect(scaleMacros(perServing(total, servings), servings)).toEqual(total);
      }
    }
  });
});
