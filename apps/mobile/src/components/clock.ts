export type ClockPart = 'hour' | 'minute' | 'period';

const pad = (n: number): string => String(n).padStart(2, '0');

/** "19:30" as a 12-hour clock shows it. */
export function clockParts(hhmm: string): Record<ClockPart, string> {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return { hour: pad(h % 12 || 12), minute: pad(m), period: h < 12 ? 'AM' : 'PM' };
}

/**
 * Turns one part of the clock by a step, leaving the others where they are: past 12 the
 * hour starts again in the same half of the day, and minutes go five at a time.
 */
export function stepClock(hhmm: string, part: ClockPart, delta: number): string {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  if (part === 'minute') return `${pad(h)}:${pad((m + delta * 5 + 60) % 60)}`;
  if (part === 'period') return `${pad((h + 12) % 24)}:${pad(m)}`;
  return `${pad((h < 12 ? 0 : 12) + (((h % 12) + delta + 12) % 12))}:${pad(m)}`;
}
