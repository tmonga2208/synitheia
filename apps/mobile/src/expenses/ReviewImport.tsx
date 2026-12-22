import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react-native';
import {
  asMinor,
  currencyMeta,
  formatMoney,
  ZERO,
  type UsualExpenses,
} from '@synitheia/shared';
import { api } from '../api/client.js';
import { errorLine } from '../api/errorCopy.js';
import type { ListResponse, WireCategory, WireDraft, WireIngestion } from '../api/types.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { SkeletonScreen } from '../components/Skeleton.js';
import { Button, Card, Chip, ErrorState, Input, Text } from '../components/primitives.js';
import { goBackOrHome } from '../navigation/goBackOrHome.js';
import { useAuth } from '../store/auth.js';
import { radius, screen, spacing, type Theme } from '../theme/theme.js';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider.js';
import { CATEGORIES_KEY, CategoryPicker } from './CategoryPicker.js';
import { CountAs } from './CountAs.js';
import { forgetEdits, initialEdit, keepEdits, keptEdits, type DraftEdit } from './draftEdit.js';
import { readShare } from './myShare.js';
import { usualQuery } from './usual.js';

/**
 * The payments read from an import, each checked and corrected before any is saved.
 *
 * Leaving does not lose it: the server keeps an import for a week, the answers so far stay
 * on the phone (draftEdit.ts), and Expenses leads back here (WaitingImports.tsx).
 */
export function ReviewImport({
  ingestion,
  onDiscarded,
}: {
  ingestion: WireIngestion;
  onDiscarded: () => void;
}) {
  const styles = useThemedStyles(makeStyles);

  const categories = useQuery({
    queryKey: CATEGORIES_KEY,
    queryFn: () => api.get<ListResponse<WireCategory>>('/expense-categories'),
  });
  const usual = useQuery(usualQuery);

  // Both fill the answers in, so both are waited for. Without the second they simply are not.
  if (categories.isPending || usual.isLoading) {
    return <SkeletonScreen header={<ScreenHeader title="Review" />} />;
  }

  if (!categories.data) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.content}>
          <ScreenHeader title="Review" />
          <ErrorState
            error={categories.error}
            message="We could not load your categories."
            onRetry={() => void categories.refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <Review
      ingestion={ingestion}
      categories={categories.data.items}
      usual={usual.data ?? null}
      onDiscarded={onDiscarded}
    />
  );
}

function Review({
  ingestion,
  categories,
  usual,
  onDiscarded,
}: {
  ingestion: WireIngestion;
  categories: WireCategory[];
  usual: UsualExpenses | null;
  onDiscarded: () => void;
}) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  const currency = useAuth((s) => s.user?.currency) ?? 'INR';
  const { _id: id, drafts } = ingestion;

  const [edits, setEdits] = useState<DraftEdit[]>(
    () =>
      keptEdits(queryClient, id, drafts.length) ??
      drafts.map((draft) => initialEdit(draft, categories, usual, currency)),
  );
  const [error, setError] = useState<string | null>(ingestion.error);

  useEffect(() => keepEdits(queryClient, id, edits), [queryClient, id, edits]);

  /** Added or discarded: it is off every list, and its answers are not needed again. */
  function done(): void {
    forgetEdits(queryClient, id);
    for (const queryKey of [['expenses'], ['today'], ['day'], ['month']]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  }

  const confirm = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: () => {
      const confirmations = edits
        .map((edit, draftIndex) => ({ edit, draftIndex }))
        .filter(({ edit }) => edit.include && edit.categoryId !== null)
        .map(({ edit, draftIndex }) => {
          const draft = drafts[draftIndex];
          const read = readShare(edit.amount, edit.share, draft?.currency ?? currency);

          if (!read.ok) {
            throw new Error('One of these amounts does not look right. Please check it.');
          }

          return {
            draftIndex,
            categoryId: edit.categoryId,
            amountMinor: read.amountMinor,
            billAmountMinor: read.billAmountMinor,
            isSaving: edit.isSaving,
            merchant: edit.merchant.trim() === '' ? null : edit.merchant.trim(),
            ...(draft?.occurredAt ? { occurredAt: draft.occurredAt } : {}),
          };
        });

      if (confirmations.length === 0) {
        throw new Error('Select at least one transaction to add.');
      }

      return api.post<unknown>(`/expenses/ingestions/${id}/confirm`, { confirmations });
    },

    onSuccess: () => {
      done();
      goBackOrHome(router);
    },

    onError: (err: unknown) => {
      setError(errorLine(err, 'Couldn’t add these expenses'));
    },
  });

  const discard = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: () => api.post<unknown>(`/expenses/ingestions/${id}/reject`, {}),

    onSuccess: () => {
      done();
      onDiscarded();
    },

    onError: (err: unknown) => {
      setError(errorLine(err, 'Couldn’t discard these'));
    },
  });

  /** Asked first: it takes them off the server too, and leaving is enough to finish later. */
  function askToDiscard(): void {
    Alert.alert(
      drafts.length === 1 ? 'Discard this payment?' : `Discard these ${drafts.length} payments?`,
      'Nothing here will be added. To finish later, just go back.',
      [
        { text: 'Keep', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: () => discard.mutate() },
      ],
    );
  }

  function patchEdit(index: number, patch: Partial<DraftEdit>): void {
    setEdits((current) =>
      current.map((edit, i) => (i === index ? { ...edit, ...patch } : edit)),
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          {/* Every block below brings its own top margin, so the header adds none. */}
          <ScreenHeader
            title="Review"
            subtitle="Check each one and correct anything we got wrong. Nothing is added until you confirm, and you can go back and finish later."
            gapBelow={0}
          />

          {error ? (
            <Card style={styles.errorCard} accessibilityLiveRegion="polite">
              <Text variant="body" color={t.danger}>
                {error}
              </Text>
            </Card>
          ) : null}

          <View style={styles.drafts}>
            {drafts.map((draft, index) => {
              const edit = edits[index];
              if (!edit) return null;

              return (
                <DraftCard
                  key={`${id}:${index}`}
                  draft={draft}
                  edit={edit}
                  categories={categories}
                  usualIds={usual?.categoryIds ?? []}
                  onChange={(patch) => patchEdit(index, patch)}
                />
              );
            })}
          </View>

          <Button
            label="Add selected"
            loading={confirm.isPending}
            disabled={discard.isPending}
            onPress={() => confirm.mutate()}
            style={styles.cta}
          />

          <Button
            label="Discard"
            variant="ghost"
            loading={discard.isPending}
            disabled={confirm.isPending}
            onPress={askToDiscard}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function DraftCard({
  draft,
  edit,
  categories,
  usualIds,
  onChange,
}: {
  draft: WireDraft;
  edit: DraftEdit;
  categories: WireCategory[];
  usualIds: readonly string[];
  onChange: (patch: Partial<DraftEdit>) => void;
}) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const duplicate = draft.duplicateOfExpenseId !== null;
  const read = readShare(edit.amount, edit.share, draft.currency);

  return (
    <Card style={[styles.draft, edit.include ? styles.draftIncluded : null]}>
      <View style={styles.draftHeader}>
        <Text variant="cardTitle">
          {formatMoney(
            // The draft's own currency, not the user's — a statement can be in another one.
            read.ok ? asMinor(read.amountMinor) : ZERO,
            draft.currency,
          )}
        </Text>

        <Chip
          label={edit.include ? 'Adding' : 'Skipped'}
          selected={edit.include}
          accessibilityLabel={
            edit.include ? 'This transaction will be added' : 'This transaction will be skipped'
          }
          onPress={() => onChange({ include: !edit.include })}
        />
      </View>

      {duplicate ? (
        <View style={styles.duplicate}>
          <AlertTriangle size={14} color={t.warning} strokeWidth={2} />
          <Text variant="caption" color={t.warning} style={styles.duplicateCopy}>
            This looks like an expense you already have. Add it only if it really happened
            twice.
          </Text>
        </View>
      ) : null}

      {edit.remembered ? (
        <Text variant="caption" color={t.textMuted}>
          Filled in the way you did it last time.
        </Text>
      ) : null}

      {/* The exact substring we read this from, so the user can check our work. */}
      {draft.evidence ? (
        <Text variant="caption" color={t.textFaint} numberOfLines={3}>
          {`“${draft.evidence}”`}
        </Text>
      ) : null}

      <View style={styles.amounts}>
        <View style={styles.flex}>
          <Input
            label="Paid"
            value={edit.amount}
            onChangeText={(value) => onChange({ amount: value })}
            keyboardType="decimal-pad"
            leading={
              <Text variant="bodyMedium" color={t.textFaint}>
                {currencyMeta(draft.currency).symbol}
              </Text>
            }
            error={!read.ok && read.field === 'paid' ? read.error : null}
          />
        </View>
        <View style={styles.flex}>
          <Input
            label="My share"
            value={edit.share}
            onChangeText={(value) => onChange({ share: value })}
            placeholder="All of it"
            keyboardType="decimal-pad"
            leading={
              <Text variant="bodyMedium" color={t.textFaint}>
                {currencyMeta(draft.currency).symbol}
              </Text>
            }
            error={!read.ok && read.field === 'share' ? read.error : null}
          />
        </View>
      </View>

      <CountAs isSaving={edit.isSaving} onChange={(isSaving) => onChange({ isSaving })} />

      <Input
        label="Merchant"
        value={edit.merchant}
        onChangeText={(value) => onChange({ merchant: value })}
        placeholder="Unknown"
        maxLength={120}
      />

      <View>
        <Text variant="label" color={t.textMuted} style={styles.fieldLabel}>
          Category
        </Text>
        <CategoryPicker
          items={categories}
          usualIds={usualIds}
          value={edit.categoryId}
          onChange={(categoryId) => onChange({ categoryId })}
        />
      </View>

      <Text variant="caption" color={t.textFaint}>
        {`We are ${Math.round(draft.confidence * 100)}% sure we read this correctly.`}
      </Text>
    </Card>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.bg },
    flex: { flex: 1 },
    content: {
      paddingHorizontal: screen.gutter,
      paddingTop: screen.top,
      paddingBottom: spacing['3xl'],
    },
    fieldLabel: { marginBottom: spacing.sm },
    errorCard: {
      marginTop: spacing.lg,
      borderColor: t.danger,
    },
    drafts: { marginTop: spacing.xl, gap: spacing.base },
    draft: {
      gap: spacing.base,
      opacity: 0.6,
    },
    draftIncluded: { opacity: 1 },
    amounts: { flexDirection: 'row', gap: spacing.md },
    draftHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    duplicate: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.sm,
      backgroundColor: t.surfaceRaised,
      borderWidth: 1,
      borderColor: t.warning,
    },
    duplicateCopy: { flex: 1 },
    cta: { marginTop: spacing.xl },
  });
