import { describe, expect, it } from 'vitest';
import { clockParts, stepClock } from './clock.js';

describe('clockParts', () => {
  it('reads a 24-hour time as a 12-hour clock', () => {
    expect(clockParts('19:30')).toEqual({ hour: '07', minute: '30', period: 'PM' });
    expect(clockParts('00:05')).toEqual({ hour: '12', minute: '05', period: 'AM' });
    expect(clockParts('12:00')).toEqual({ hour: '12', minute: '00', period: 'PM' });
  });
});

describe('stepClock', () => {
  it('turns the hour within its half of the day', () => {
    expect(stepClock('19:30', 'hour', 1)).toBe('20:30');
    expect(stepClock('23:30', 'hour', 1)).toBe('12:30');
    expect(stepClock('12:30', 'hour', -1)).toBe('23:30');
    expect(stepClock('00:00', 'hour', -1)).toBe('11:00');
  });

  it('turns the minutes five at a time without moving the hour', () => {
    expect(stepClock('19:55', 'minute', 1)).toBe('19:00');
    expect(stepClock('19:00', 'minute', -1)).toBe('19:55');
  });

  it('swaps morning and evening either way', () => {
    expect(stepClock('07:30', 'period', 1)).toBe('19:30');
    expect(stepClock('19:30', 'period', -1)).toBe('07:30');
    expect(stepClock('00:15', 'period', 1)).toBe('12:15');
  });
});
