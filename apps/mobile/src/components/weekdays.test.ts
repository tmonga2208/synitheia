import { expect, it } from 'vitest';
import { repeatLabel } from './weekdays.js';

it('names the days something repeats on', () => {
  expect(repeatLabel([])).toBe('Every day');
  expect(repeatLabel([6, 5, 4, 3, 2, 1, 0])).toBe('Every day');
  expect(repeatLabel([4, 0, 1, 2, 3])).toBe('Weekdays');
  expect(repeatLabel([6, 5])).toBe('Weekends');
  expect(repeatLabel([3, 1])).toBe('Tue, Thu');
});
