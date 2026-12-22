import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { HandCoins, Repeat } from 'lucide-react-native';
import { asMinor, formatMoney } from '@synitheia/shared';
import { api } from '../api/client.js';
import { useAuth } from '../store/auth.js';
import { LinkRow } from './LinkRow.js';

/** OwedBanner's own accent — clay, distinct from Bills' mauve. */
const OWED_ACCENT_COLOR = '#C08A7D';
const BILLS_ACCENT_COLOR = '#A98DA9';

/** Recurring bills, reachable from where money lives. */
export function BillsRow() {
  const currency = useAuth((s) => s.user?.currency) ?? 'INR';

  const { data } = useQuery({
    queryKey: ['subscriptions'],
    queryFn: () =>
      api.get<{ items: unknown[]; monthlyTotalMinor: number; activeCount: number }>(
        '/subscriptions',
      ),
  });

  return (
    <LinkRow
      icon={Repeat}
      color={BILLS_ACCENT_COLOR}
      title="Bills & subscriptions"
      detail={
        data && data.activeCount > 0
          ? `${formatMoney(asMinor(data.monthlyTotalMinor), currency)} a month · ${data.activeCount} ${data.activeCount === 1 ? 'bill' : 'bills'}`
          : 'Netflix, rent, the gym — added on their due date'
      }
      accessibilityLabel="Recurring bills and subscriptions"
      onPress={() => router.push('/subscriptions')}
    />
  );
}

/**
 * Shown only when somebody actually owes you something.
 *
 * A permanently-present "₹0 owed" row would be a standing reminder of a feature most
 * people use occasionally — clutter in exchange for nothing. It appears when it has
 * something to say and is invisible otherwise.
 */
export function OwedBanner() {
  const currency = useAuth((s) => s.user?.currency) ?? 'INR';

  const { data } = useQuery({
    queryKey: ['expenses', 'owed'],
    queryFn: () => api.get<{ items: unknown[]; totalMinor: number }>('/expenses/owed'),
  });

  if (!data || data.totalMinor === 0) return null;

  const people = data.items.length;
  const total = formatMoney(asMinor(data.totalMinor), currency);

  return (
    <LinkRow
      icon={HandCoins}
      color={OWED_ACCENT_COLOR}
      title={`${total} owed to you`}
      detail={people === 1 ? '1 split to settle' : `${people} splits to settle`}
      accessibilityLabel={`${total} owed to you across ${people} splits. Open settle up.`}
      onPress={() => router.push('/expenses/owed')}
    />
  );
}
