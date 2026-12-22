/** 0 = Monday … 6 = Sunday, matching the domain. */
export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

/** The days something repeats on. None picked means every day. */
export function repeatLabel(weekdays: readonly number[]): string {
  const days = [...new Set(weekdays)].sort((a, b) => a - b);
  const key = days.join('');
  if (key === '' || key === '0123456') return 'Every day';
  if (key === '01234') return 'Weekdays';
  if (key === '56') return 'Weekends';
  return days.map((d) => WEEKDAYS[d]?.slice(0, 3)).join(', ');
}
