import { useLocalSearchParams } from 'expo-router';
import { isLocalDate } from '@synitheia/shared';
import { MealForm } from '../../src/food/MealForm.js';

/** `/food/new`, or `/food/new?date=2026-12-21` for a meal eaten on an earlier day. */
export default function NewFood() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  return <MealForm day={date && isLocalDate(date) ? date : null} />;
}
