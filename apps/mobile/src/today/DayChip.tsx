import { toLocalDate, todayLocalDate, type LocalDate } from '@synitheia/shared';
import { DateField } from '../components/DateField.js';
import { WATER_HOUR, momentOn } from './pastDay.js';

/**
 * Which day a tracker's screen is on. Today, until another is picked to add what was
 * forgotten. Null is today, so a screen left open past midnight moves on with the day.
 */
export function DayChip({
  day,
  timezone,
  onChange,
}: {
  day: LocalDate | null;
  timezone: string;
  onChange: (day: LocalDate | null) => void;
}) {
  return (
    <DateField
      compact
      withIcon
      label="Day"
      timezone={timezone}
      // Midday, so moving it by whole days never lands on another date.
      value={momentOn(day ?? todayLocalDate(timezone), timezone, WATER_HOUR)}
      onChange={(next) => {
        const picked = toLocalDate(next, timezone);
        onChange(picked === todayLocalDate(timezone) ? null : picked);
      }}
    />
  );
}
