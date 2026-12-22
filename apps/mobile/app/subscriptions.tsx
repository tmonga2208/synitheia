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
  asMinor,
  currencyMeta,
  formatMoney,
  monthlyEquivalent,
  parseMoneyInput,
  type BillingCycle,
} from '@synitheia/shared';
import {
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Input,
  Text,
  Touchable,
} from '../src/components/primitives.js';
import { FormSheet, SheetModal } from '../src/components/FormSheet.js';
import { SkeletonScreen } from '../src/components/Skeleton.js';
import { WeekdayPicker } from '../src/components/WeekdayPicker.js';
import { CATEGORIES_KEY, CategoryPicker } from '../src/expenses/CategoryPicker.js';
import { usualQuery } from '../src/expenses/usual.js';
import { api } from '../src/api/client.js';
import { errorLine } from '../src/api/errorCopy.js';
import type { ListResponse, WireCategory } from '../src/api/types.js';
import { useAuth } from '../src/store/auth.js';
import { usePullRefresh } from '../src/feedback/pullRefresh.js';
import { HeaderAdd, ScreenHeader } from '../src/components/ScreenHeader.js';
import { screen, spacing, type as typeScale } from '../src/theme/theme.js';
import { useTheme, useThemedStyles } from '../src/theme/ThemeProvider.js';
import { accentFor, type Theme } from '../src/theme/theme.js';

const SUBS_KEY = ['subscriptions'] as const;
const ACCENT_COLOR = '#A98DA9';

const CYCLES: BillingCycle[] = ['monthly', 'weekly', 'quarterly', 'yearly'];

interface WireSubscription {
  _id: string;
  name: string;
  amountMinor: number;
  categoryName: string;
  categoryColor: string;
  cycle: BillingCycle;
  anchorDay: number;
  nextDueDate: string;
  autoPost: boolean;
}

interface SubsResponse {
  items: WireSubscription[];
  monthlyTotalMinor: number;
  activeCount: number;
  nextDue: { name: string; amountMinor: number; dueDate: string } | null;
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
  const [adding, setAdding] = useState(false);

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
          action={<HeaderAdd label="Add a bill" onPress={() => setAdding(true)} />}
        />

        {data.items.length === 0 ? (
          <EmptyState
            icon={<Repeat size={26} color={t.onAccent} strokeWidth={1.6} />}
            title="No bills yet"
            body="Netflix, rent, the gym: add them once, and they're logged on their due date."
            actionLabel="Add a bill"
            onAction={() => setAdding(true)}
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
                  ? ` · next: ${data.nextDue.name} on ${data.nextDue.dueDate.slice(5)}`
                  : ''}
              </Text>
            </Card>

            {data.items.map((sub) => (
              <Card key={sub._id} style={styles.row}>
                <View style={styles.rowTop}>
                  <View style={{ flex: 1 }}>
                    <Text variant="cardTitle" numberOfLines={1}>
                      {sub.name}
                    </Text>
                    <Text variant="caption" color={t.textMuted}>
                      {CYCLE_LABEL[sub.cycle]} · due {sub.nextDueDate.slice(5)} ·{' '}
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
                </View>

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
          </>
        )}
      </ScrollView>

      <SheetModal visible={adding} onClose={() => setAdding(false)}>
        <AddBill
          currency={currency}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            invalidate();
          }}
        />
      </SheetModal>
    </SafeAreaView>
  );
}

function AddBill({
  currency,
  onClose,
  onAdded,
}: {
  currency: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [day, setDay] = useState('1');
  const [weekday, setWeekday] = useState(0);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [autoPost, setAutoPost] = useState(true);

  const categories = useQuery({
    queryKey: CATEGORIES_KEY,
    queryFn: () => api.get<ListResponse<WireCategory>>('/expense-categories'),
  });

  const items = categories.data?.items ?? [];
  const usual = useQuery(usualQuery).data;
  const chosen = categoryId ?? items.find((c) => c.name === 'Bills')?._id ?? items[0]?._id ?? null;

  const amountMinor = parseMoneyInput(amount, currency);
  const anchorDay = cycle === 'weekly' ? weekday : Number(day);
  const dayOk =
    cycle === 'weekly' || (Number.isInteger(anchorDay) && anchorDay >= 1 && anchorDay <= 31);
  // A quarterly or yearly bill is counted from this month, so the form says which.
  const month = new Intl.DateTimeFormat('en-US', { month: 'long' }).format(new Date());

  const valid =
    name.trim().length > 0 && amountMinor !== null && amountMinor > 0 && chosen !== null && dayOk;

  const create = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: () =>
      api.post<unknown>('/subscriptions', {
        name: name.trim(),
        amountMinor,
        categoryId: chosen,
        cycle,
        anchorDay,
        // Quarterly and yearly bills need to know WHICH month, not just which day.
        anchorMonth:
          cycle === 'quarterly' || cycle === 'yearly'
            ? new Date().getMonth() + 1
            : undefined,
        autoPost,
      }),

    onSuccess: onAdded,
  });

  return (
    <FormSheet
      title="Add a bill"
      onClose={onClose}
      error={create.error ? errorLine(create.error, 'Couldn’t add that bill') : null}
      submitLabel="Add bill"
      submitting={create.isPending}
      disabled={!valid}
      onSubmit={() => create.mutate()}
    >
      <Input
        value={amount}
        onChangeText={setAmount}
        placeholder="0"
        keyboardType="decimal-pad"
        autoFocus
        accessibilityLabel="Amount"
        style={styles.amount}
        leading={
          <Text variant="heading" color={t.textFaint}>
            {currencyMeta(currency).symbol}
          </Text>
        }
        error={
          amount.trim() !== '' && amountMinor === null ? 'That does not look like an amount' : null
        }
      />

      <Input
        value={name}
        onChangeText={setName}
        placeholder="What is it for?"
        accessibilityLabel="Bill name"
        returnKeyType="done"
      />

      <View style={styles.pills}>
        {CYCLES.map((c) => (
          <Chip
            key={c}
            style={styles.pill}
            label={CYCLE_LABEL[c]}
            selected={cycle === c}
            onPress={() => setCycle(c)}
            accessibilityLabel={CYCLE_LABEL[c]}
          />
        ))}
      </View>

      {cycle === 'weekly' ? (
        <WeekdayPicker selected={[weekday]} onPress={setWeekday} />
      ) : (
        <View style={styles.dayField}>
          <View style={styles.dayRow}>
            <Text variant="body" color={t.textMuted} style={styles.dayLabel}>
              {cycle === 'monthly'
                ? 'Due each month on day'
                : cycle === 'yearly'
                  ? `Due each ${month} on day`
                  : `Every 3 months from ${month}, on day`}
            </Text>
            <View style={styles.day}>
              <Input
                value={day}
                onChangeText={setDay}
                keyboardType="number-pad"
                maxLength={2}
                selectTextOnFocus
                accessibilityLabel="Day of the month"
                style={styles.dayInput}
              />
            </View>
          </View>
          {day !== '' && !dayOk ? (
            <Text variant="caption" color={t.danger}>
              Use a day from 1 to 31
            </Text>
          ) : null}
          {/*
            A 31st anchor is legal and correct: it bills on the last day of any
            shorter month and returns to the 31st afterwards. Saying so here stops
            people picking the 28th "to be safe" and being billed early all year.
          */}
          {dayOk && anchorDay > 28 ? (
            <Text variant="caption" color={t.textMuted}>
              Shorter months bill on their last day.
            </Text>
          ) : null}
        </View>
      )}

      {/* Above the category, so what the app will do by itself is seen before saving. */}
      <View style={styles.autoRow}>
        <View style={styles.switchBox}>
          <Switch
            value={autoPost}
            onValueChange={setAutoPost}
            trackColor={{ true: t.accent, false: t.border }}
            accessibilityLabel="Add this automatically on its due date"
          />
        </View>
        <Text variant="caption" color={t.textMuted} style={{ flex: 1 }}>
          {autoPost
            ? 'Added to your expenses on its due date.'
            : "You'll be asked before it's added."}
        </Text>
      </View>

      <CategoryPicker
        items={items}
        usualIds={usual?.categoryIds ?? []}
        value={chosen}
        onChange={setCategoryId}
        allowNew
      />
    </FormSheet>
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

    amount: { fontFamily: typeScale.heading.fontFamily, fontSize: typeScale.heading.fontSize, lineHeight: undefined },
    pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    pill: { paddingHorizontal: spacing.md },
    dayField: { gap: spacing.sm },
    dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    dayLabel: { flex: 1 },
    day: { width: 88 },
    dayInput: { textAlign: 'center' },
  });
