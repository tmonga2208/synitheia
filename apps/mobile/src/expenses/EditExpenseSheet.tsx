import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { asMinor, currencyMeta, formatMoney } from '@synitheia/shared';
import { api } from '../api/client.js';
import { errorLine } from '../api/errorCopy.js';
import type { ListResponse, WireCategory } from '../api/types.js';
import { Extra, Extras } from '../components/Extras.js';
import { FormSheet, SheetModal } from '../components/FormSheet.js';
import { Input, Text } from '../components/primitives.js';
import { spacing, type as typeScale } from '../theme/theme.js';
import { useTheme } from '../theme/ThemeProvider.js';
import { CATEGORIES_KEY, CategoryPicker } from './CategoryPicker.js';
import { SAVINGS_NOTE } from './CountAs.js';
import { amountLocked, changesFrom, formFor, type EditableExpense } from './expenseEdit.js';
import { usualQuery } from './usual.js';

interface EditExpenseSheetProps {
  visible: boolean;
  id: string;
  expense: EditableExpense;
  onClose: () => void;
  /** After a save lands: the screen refreshes what the change touched. */
  onSaved: () => void;
}

/**
 * Change an expense's amount, your share of it, whether it was spent or saved, its
 * category, payee or note.
 *
 * The date is not here: it is edited in place on the expense itself, where it already was.
 * The fields open on the expense as it is, and only what changes is sent.
 */
export function EditExpenseSheet({ visible, id, expense, onClose, onSaved }: EditExpenseSheetProps) {
  return (
    <SheetModal visible={visible} onClose={onClose}>
      <EditBody id={id} expense={expense} onClose={onClose} onSaved={onSaved} />
    </SheetModal>
  );
}

function EditBody({ id, expense, onClose, onSaved }: Omit<EditExpenseSheetProps, 'visible'>) {
  const t = useTheme();

  const [form, setForm] = useState(() => formFor(expense));
  // Open from the start when there is something in them.
  const [noteOpen, setNoteOpen] = useState(form.note !== '');
  const [shareOpen, setShareOpen] = useState(form.share !== '');
  const locked = amountLocked(expense);
  const result = changesFrom(expense, form);
  const changed = result.ok && Object.keys(result.changes).length > 0;

  const categories = useQuery({
    queryKey: CATEGORIES_KEY,
    queryFn: () => api.get<ListResponse<WireCategory>>('/expense-categories'),
  });
  const items = useMemo(() => categories.data?.items ?? [], [categories.data]);
  const usual = useQuery(usualQuery).data;

  const save = useMutation({
    // Shown in the sheet: it is a Modal, which sits above the toast layer on iOS.
    meta: { reportsOwnError: true },
    mutationFn: () => {
      if (!result.ok) throw new Error(result.error);
      return api.patch<unknown>(`/expenses/${id}`, result.changes);
    },
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });

  const set = (field: Exclude<keyof typeof form, 'isSaving'>) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  return (
    <FormSheet
      title="Edit expense"
      onClose={onClose}
      error={save.error ? errorLine(save.error, 'Couldn’t save your changes') : null}
      submitLabel="Save changes"
      submitting={save.isPending}
      disabled={!changed}
      onSubmit={() => save.mutate()}
    >
      {locked ? (
        <View style={styles.lockedAmount}>
          <Text variant="label" color={t.textMuted}>
            Amount
          </Text>
          <Text variant="cardTitle">
            {formatMoney(asMinor(expense.amountMinor), expense.currency)}
          </Text>
          <Text variant="caption" color={t.textMuted}>
            Split with others, so it stays as it was split.
          </Text>
        </View>
      ) : (
        <View style={styles.amounts}>
          <View style={styles.amountField}>
            <Input
              // Named only once there are two amounts to tell apart.
              label={shareOpen ? 'Paid' : undefined}
              accessibilityLabel="Paid"
              value={form.amount}
              onChangeText={set('amount')}
              keyboardType="decimal-pad"
              style={styles.amount}
              leading={
                <Text variant="heading" color={t.textFaint}>
                  {currencyMeta(expense.currency).symbol}
                </Text>
              }
              error={!result.ok && result.field === 'paid' ? result.error : null}
            />
          </View>
          {shareOpen ? (
            <View style={styles.amountField}>
              <Input
                label="My share"
                value={form.share}
                onChangeText={set('share')}
                placeholder="All of it"
                keyboardType="decimal-pad"
                autoFocus={form.share === ''}
                style={styles.amount}
                leading={
                  <Text variant="heading" color={t.textFaint}>
                    {currencyMeta(expense.currency).symbol}
                  </Text>
                }
                error={!result.ok && result.field === 'share' ? result.error : null}
              />
            </View>
          ) : null}
        </View>
      )}

      <Input
        value={form.merchant}
        onChangeText={set('merchant')}
        placeholder="Where, or who to?"
        accessibilityLabel="Where, or who to? Optional"
        maxLength={120}
        returnKeyType="done"
      />

      <CategoryPicker
        items={items}
        usualIds={usual?.categoryIds ?? []}
        value={form.categoryId}
        onChange={set('categoryId')}
      />

      <Extras>
        {locked ? null : (
          <Extra
            label="My share"
            selected={shareOpen}
            accessibilityLabel="Only part of this was mine"
            // Closes only while empty, so a tap never throws away what was typed.
            onPress={() => setShareOpen((open) => form.share !== '' || !open)}
          />
        )}
        <Extra
          label="Note"
          selected={noteOpen}
          accessibilityLabel="Add a note"
          onPress={() => setNoteOpen((open) => form.note !== '' || !open)}
        />
        <Extra
          label="Savings"
          selected={form.isSaving}
          accessibilityLabel="Count as savings, not spending"
          onPress={() => setForm((current) => ({ ...current, isSaving: !current.isSaving }))}
        />
      </Extras>

      {form.isSaving ? (
        <Text variant="caption" color={t.textMuted}>
          {SAVINGS_NOTE}
        </Text>
      ) : null}

      {noteOpen ? (
        <Input
          value={form.note}
          onChangeText={set('note')}
          placeholder="Coffee with Ana"
          accessibilityLabel="Note"
          autoFocus={form.note === ''}
          maxLength={500}
          returnKeyType="done"
        />
      ) : null}
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  amounts: { flexDirection: 'row', gap: spacing.md },
  amountField: { flex: 1 },
  lockedAmount: { gap: spacing.xs },
  amount: { fontFamily: typeScale.heading.fontFamily, fontSize: typeScale.heading.fontSize, lineHeight: undefined },
});
