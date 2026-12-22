import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  CYCLE_LABEL,
  currencyMeta,
  parseMoneyInput,
  type BillingCycle,
} from '@synitheia/shared';
import { api } from '../api/client.js';
import { errorLine } from '../api/errorCopy.js';
import type { ListResponse, WireCategory } from '../api/types.js';
import { FormSheet } from '../components/FormSheet.js';
import { StepField } from '../components/StepField.js';
import { WeekdayPicker } from '../components/WeekdayPicker.js';
import { Chip, Input, Text } from '../components/primitives.js';
import { CATEGORIES_KEY, CategoryPicker } from '../expenses/CategoryPicker.js';
import { moneyInputValue } from '../expenses/moneyInput.js';
import { usualQuery } from '../expenses/usual.js';
import { MIN_TAP_TARGET, spacing, type as typeScale } from '../theme/theme.js';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider.js';
import { billChanges, hasMonth, stepMonth, type BillFields } from './billEdit.js';

export interface WireSubscription extends BillFields {
  _id: string;
  categoryName: string;
  categoryColor: string;
  nextDueDate: string;
}

const CYCLES: BillingCycle[] = ['monthly', 'weekly', 'quarterly', 'yearly'];

function monthName(month: number): string {
  return new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' }).format(
    Date.UTC(2026, month - 1, 1),
  );
}

/** A bill, new or being changed. */
export function BillForm({
  bill,
  currency,
  onClose,
  onSaved,
}: {
  bill?: WireSubscription;
  currency: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const weekly = bill?.cycle === 'weekly';

  const [name, setName] = useState(bill?.name ?? '');
  const [amount, setAmount] = useState(bill ? moneyInputValue(bill.amountMinor, currency) : '');
  const [cycle, setCycle] = useState<BillingCycle>(bill?.cycle ?? 'monthly');
  const [day, setDay] = useState(bill && !weekly ? String(bill.anchorDay) : '1');
  const [weekday, setWeekday] = useState(bill && weekly ? bill.anchorDay : 0);
  const [month, setMonth] = useState(bill?.anchorMonth ?? new Date().getMonth() + 1);
  const [categoryId, setCategoryId] = useState<string | null>(bill?.categoryId ?? null);
  const [autoPost, setAutoPost] = useState(bill?.autoPost ?? true);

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

  const fields: BillFields | null =
    name.trim().length > 0 && amountMinor !== null && amountMinor > 0 && chosen !== null && dayOk
      ? {
          name: name.trim(),
          amountMinor,
          categoryId: chosen,
          autoPost,
          cycle,
          anchorDay,
          // Quarterly and yearly bills need to know WHICH month, not just which day.
          anchorMonth: hasMonth(cycle) ? month : null,
        }
      : null;

  const save = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: async (next: BillFields) => {
      if (!bill) {
        await api.post<unknown>('/subscriptions', next);
        return;
      }
      const changes = billChanges(bill, next);
      if (Object.keys(changes).length > 0) {
        await api.patch<unknown>(`/subscriptions/${bill._id}`, changes);
      }
    },
    onSuccess: onSaved,
  });

  return (
    <FormSheet
      title={bill ? 'Edit bill' : 'Add a bill'}
      onClose={onClose}
      error={
        save.error
          ? errorLine(save.error, bill ? 'Couldn’t save that bill' : 'Couldn’t add that bill')
          : null
      }
      submitLabel={bill ? 'Save' : 'Add bill'}
      submitting={save.isPending}
      disabled={fields === null}
      onSubmit={() => fields && save.mutate(fields)}
    >
      <Input
        value={amount}
        onChangeText={setAmount}
        placeholder="0"
        keyboardType="decimal-pad"
        autoFocus={!bill}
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
        maxLength={80}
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
          {hasMonth(cycle) ? (
            <StepField
              name="month"
              text={
                cycle === 'yearly'
                  ? `Each ${monthName(month)}`
                  : `Every 3 months from ${monthName(month)}`
              }
              canLower
              canRaise
              onStep={(by) => setMonth((m) => stepMonth(m, by))}
            />
          ) : null}

          <View style={styles.dayRow}>
            <Text variant="bodyMedium" style={styles.dayLabel}>
              {hasMonth(cycle) ? 'On day' : 'Due each month on day'}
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

const makeStyles = () =>
  StyleSheet.create({
    autoRow: { flexDirection: 'row', alignItems: 'center' },
    /**
     * iOS 26 redesigned UISwitch and it now paints wider than the classic 51pt — wide
     * enough to overflow a 51pt box and slide under the label beside it. Size the box to
     * the real paint width rather than to the number the old docs give.
     */
    switchBox: { width: 64, marginRight: spacing.sm },
    amount: {
      fontFamily: typeScale.heading.fontFamily,
      fontSize: typeScale.heading.fontSize,
      lineHeight: undefined,
    },
    pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    pill: { paddingHorizontal: spacing.md },
    dayField: { gap: spacing.sm },
    dayRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    dayLabel: { flex: 1 },
    // As wide as the minus and plus above it, so the two line up.
    day: { width: MIN_TAP_TARGET * 2 + spacing.sm },
    dayInput: { textAlign: 'center' },
  });
