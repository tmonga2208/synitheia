import { useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Repeat, Trash2 } from 'lucide-react-native';
import {
  CYCLE_LABEL,
  asLocalDate,
  asMinor,
  formatMoney,
  formatShortDayLabel,
  monthlyEquivalent,
} from '@synitheia/shared';
import {
  Card,
  EmptyState,
  ErrorState,
  Text,
  Touchable,
} from '../src/components/primitives.js';
import { SheetModal } from '../src/components/FormSheet.js';
import { SkeletonScreen } from '../src/components/Skeleton.js';
import { BillForm, type WireSubscription } from '../src/bills/BillForm.js';
import { api } from '../src/api/client.js';
import { useBillWarnings } from '../src/reminders/useBillWarnings.js';
import { useAuth } from '../src/store/auth.js';
import { usePullRefresh } from '../src/feedback/pullRefresh.js';
import { HeaderAdd, ScreenHeader } from '../src/components/ScreenHeader.js';
import { screen, spacing } from '../src/theme/theme.js';
import { useTheme, useThemedStyles } from '../src/theme/ThemeProvider.js';
import { accentFor, type Theme } from '../src/theme/theme.js';

const SUBS_KEY = ['subscriptions'] as const;
const ACCENT_COLOR = '#A98DA9';

interface SubsResponse {
  items: WireSubscription[];
  monthlyTotalMinor: number;
  activeCount: number;
  nextDue: { name: string; amountMinor: number; dueDate: string } | null;
}

/** "Fri, Jan 1". As stored, "01-01" and "01-05" could be read either way round. */
function dueDay(localDate: string): string {
  return formatShortDayLabel(asLocalDate(localDate));
}

/**
 * Recurring bills.
 *
 * A subscription is the one thing in this app that may write an expense without the
 * user acting in the moment — because it is the one thing the user explicitly declared:
 * they typed the name, the amount, and the day. That is not an inference, it is a
 * statement, and AGENTS.md permits automation exactly here.
 *
 * The `autoPost` toggle is on every row, not buried in a settings screen, because a
 * user must always be able to see — and revoke — what the app adds on their behalf.
 */
export default function SubscriptionsScreen() {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const ACCENT = accentFor(ACCENT_COLOR, t);
  const queryClient = useQueryClient();
  const currency = useAuth((s) => s.user?.currency) ?? 'INR';
  const warnings = useBillWarnings();

  /** The bill in the form; none is a new one. Kept while the form fades out, so it holds still. */
  const [form, setForm] = useState<{ open: boolean; bill?: WireSubscription }>({ open: false });
  const add = () => setForm({ open: true });
  const close = () => setForm((current) => ({ ...current, open: false }));

  const { data, error, isPending, refetch } = useQuery({
    queryKey: SUBS_KEY,
    queryFn: () => api.get<SubsResponse>('/subscriptions'),
  });
  const pull = usePullRefresh(refetch);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: SUBS_KEY });
    void queryClient.invalidateQueries({ queryKey: ['today'] });
    void queryClient.invalidateQueries({ queryKey: ['expenses'] });
  };

  const setAuto = useMutation({
    meta: { failed: 'Couldn’t update that bill' },
    mutationFn: ({ id, autoPost }: { id: string; autoPost: boolean }) =>
      api.patch<unknown>(`/subscriptions/${id}`, { autoPost }),
    onSettled: invalidate,
  });

  const remove = useMutation({
    meta: { failed: 'Couldn’t delete that bill' },
    mutationFn: (id: string) => api.delete<void>(`/subscriptions/${id}`),
    onSettled: invalidate,
  });

  const header = <ScreenHeader overline="Recurring" overlineColor={ACCENT.text} title="Bills" />;

  if (isPending) return <SkeletonScreen header={header} />;

  if (error || !data) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.content}>
          {header}
          <ErrorState
            error={error}
            message="Could not load your bills."
            onRetry={() => void refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={pull.onRefresh}
            tintColor={ACCENT.base}
          />
        }
      >
        <ScreenHeader
          overline="Recurring"
          overlineColor={ACCENT.text}
          title="Bills"
          action={<HeaderAdd label="Add a bill" onPress={add} />}
        />

        {data.items.length === 0 ? (
          <EmptyState
            icon={<Repeat size={26} color={t.onAccent} strokeWidth={1.6} />}
            title="No bills yet"
            body="Netflix, rent, the gym: add them once, and they're logged on their due date."
            actionLabel="Add a bill"
            onAction={add}
          />
        ) : (
          <>
            {/*
              The number people actually want: what all of this costs per month, with
              weekly and yearly bills converted honestly. Weekly uses 52/12 — treating a
              month as "4 weeks" under-reports the year by a full month.
            */}
            <Card style={styles.total} accent={ACCENT.base}>
              <Text variant="overline" color={t.textMuted}>
                Every month
              </Text>
              <Text variant="title" style={{ marginTop: spacing.xs }}>
                {formatMoney(asMinor(data.monthlyTotalMinor), currency)}
              </Text>
              <Text variant="caption" color={t.textMuted}>
                {data.activeCount === 1 ? '1 bill' : `${data.activeCount} bills`}
                {data.nextDue
                  ? ` · next: ${data.nextDue.name} on ${dueDay(data.nextDue.dueDate)}`
                  : ''}
              </Text>

              <View style={styles.warnRow}>
                <Text variant="body" style={{ flex: 1 }}>
                  Tell me the day before
                </Text>
                <Switch
                  value={warnings.on}
                  onValueChange={warnings.change}
                  trackColor={{ true: t.accent, false: t.border }}
                  accessibilityLabel="Tell me the day before a bill is due"
                />
              </View>
            </Card>

            {data.items.map((sub) => (
              <Card key={sub._id} style={styles.row}>
                <Touchable
                  style={styles.rowTop}
                  haptic={false}
                  onPress={() => setForm({ open: true, bill: sub })}
                  accessibilityRole="button"
                  accessibilityLabel={`${sub.name}, ${formatMoney(asMinor(sub.amountMinor), currency)}, ${CYCLE_LABEL[sub.cycle]}`}
                  accessibilityHint="Opens it to edit"
                >
                  <View style={{ flex: 1 }}>
                    <Text variant="cardTitle" numberOfLines={1}>
                      {sub.name}
                    </Text>
                    <Text variant="caption" color={t.textMuted}>
                      {CYCLE_LABEL[sub.cycle]} · due {dueDay(sub.nextDueDate)} ·{' '}
                      {sub.categoryName}
                    </Text>
                  </View>

                  <View style={{ alignItems: 'flex-end' }}>
                    <Text variant="cardTitle">
                      {formatMoney(asMinor(sub.amountMinor), currency)}
                    </Text>
                    {sub.cycle !== 'monthly' ? (
                      <Text variant="caption" color={t.textFaint}>
                        {formatMoney(
                          asMinor(monthlyEquivalent(sub.amountMinor, sub.cycle)),
                          currency,
                        )}
                        /mo
                      </Text>
                    ) : null}
                  </View>
                </Touchable>

                <View style={styles.rowBottom}>
                  {/*
                    On the row, never hidden in settings. The user must always be able to
                    see — and revoke — what the app adds to their expenses on their behalf.
                  */}
                  <View style={styles.autoRow}>
                    <View style={styles.switchBox}>
                      <Switch
                        value={sub.autoPost}
                        onValueChange={(autoPost) => setAuto.mutate({ id: sub._id, autoPost })}
                        trackColor={{ true: t.accent, false: t.border }}
                        accessibilityLabel={`Add ${sub.name} automatically on its due date`}
                      />
                    </View>
                    <Text variant="caption" color={t.textMuted}>
                      {sub.autoPost ? 'Added automatically' : 'Asks first'}
                    </Text>
                  </View>

                  <Touchable
                    onPress={() => remove.mutate(sub._id)}
                    style={styles.delete}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${sub.name}`}
                  >
                    <Trash2 size={16} color={t.textFaint} strokeWidth={1.7} />
                  </Touchable>
                </View>
              </Card>
            ))}

            <Text variant="caption" color={t.textFaint} center>
              Tap a bill to change it.
            </Text>
          </>
        )}
      </ScrollView>

      <SheetModal visible={form.open} onClose={close}>
        <BillForm
          bill={form.bill}
          currency={currency}
          onClose={close}
          onSaved={() => {
            close();
            invalidate();
            if (!form.bill) warnings.askIfWanted();
          }}
        />
      </SheetModal>
    </SafeAreaView>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.bg },
    content: {
      paddingHorizontal: screen.gutter,
      paddingTop: screen.top,
      paddingBottom: spacing['4xl'],
    },
    total: { marginBottom: spacing.lg },
    row: { marginBottom: spacing.md },
    rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
    rowBottom: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: spacing.base,
    },
    autoRow: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    /**
     * iOS 26 redesigned UISwitch and it now paints wider than the classic 51pt — wide
     * enough to overflow a 51pt box and slide under the label beside it. Size the box to
     * the real paint width rather than to the number the old docs give.
     */
    switchBox: { width: 64, marginRight: spacing.sm },
    delete: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    warnRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      marginTop: spacing.base,
      paddingTop: spacing.base,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.border,
    },
  });
