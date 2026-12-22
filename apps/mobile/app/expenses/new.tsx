import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { goBackOrHome } from '../../src/navigation/goBackOrHome.js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import {
  AlertTriangle,
  Camera,
  ClipboardPaste,
  Download,
  FileText,
  Lock,
} from 'lucide-react-native';
import {
  asMinor,
  currencyMeta,
  formatMoney,
  parseMoneyInput,
  recallPayment,
  suggestPayees,
  ZERO,
  type UsualExpenses,
} from '@synitheia/shared';
import {
  Button,
  Card,
  Chip,
  ErrorState,
  Input,
  Text,
  Touchable,
} from '../../src/components/primitives.js';
import { SkeletonScreen } from '../../src/components/Skeleton.js';
import { DateField } from '../../src/components/DateField.js';
import {
  SplitWith,
  resolveExpense,
  resplit,
  type SplitState,
} from '../../src/components/SplitWith.js';
import { CATEGORIES_KEY, CategoryPicker } from '../../src/expenses/CategoryPicker.js';
import { CountAs, SAVINGS_NOTE } from '../../src/expenses/CountAs.js';
import { moneyInputValue } from '../../src/expenses/moneyInput.js';
import { readShare } from '../../src/expenses/myShare.js';
import { usualQuery } from '../../src/expenses/usual.js';
import { ApiError, api } from '../../src/api/client.js';
import { errorLine } from '../../src/api/errorCopy.js';
import type {
  ListResponse,
  WireCategory,
  WireDraft,
  WireIngestion,
} from '../../src/api/types.js';
import { useAuth } from '../../src/store/auth.js';
import { SheetSurface } from '../../src/components/SheetSurface.js';
import { ScreenHeader } from '../../src/components/ScreenHeader.js';
import {
  MIN_TAP_TARGET,
  radius,
  screen,
  spacing,
  type as typeScale,
} from '../../src/theme/theme.js';
import { useTheme, useThemedStyles } from '../../src/theme/ThemeProvider.js';
import type { Theme } from '../../src/theme/theme.js';

/** React Native's FormData takes a {uri,name,type} descriptor the DOM types have never heard of. */
interface UploadFile {
  uri: string;
  name: string;
  type: string;
}

/**
 * The password field is appended BEFORE the file, and that order is load-bearing.
 *
 * The server reads the multipart parts in the order they arrive. A password sent after
 * the file has already been handed to the parser arrives too late to open it, and the
 * upload fails with "this statement is password-protected" no matter what you type.
 */
function fileForm(file: UploadFile, password?: string): FormData {
  const form = new FormData();
  if (password) form.append('password', password);
  form.append('file', file as unknown as Blob);
  return form;
}

/** What the user is proposing to keep from a parsed draft, before anything is written. */
interface DraftEdit {
  include: boolean;
  /** What left the account. */
  amount: string;
  /** How much of it was the user's; blank when all of it was. */
  share: string;
  isSaving: boolean;
  merchant: string;
  categoryId: string | null;
  /** A share or savings was filled in from last time, which the card says. */
  remembered: boolean;
}

function initialEdit(
  draft: WireDraft,
  categories: WireCategory[],
  usual: UsualExpenses | null,
  currency: string,
): DraftEdit {
  // What the user did with this payment before beats what we would guess from its name.
  const before = usual
    ? recallPayment(
        usual.payees,
        draft.merchant,
        draft.currency === currency ? draft.amountMinor : null,
      )
    : null;
  const suggested = draft.suggestedCategoryName?.toLowerCase();

  const category =
    categories.find((c) => c._id === before?.categoryId) ??
    categories.find((c) => c.name.toLowerCase() === suggested) ??
    categories.find((c) => c.name === 'Other') ??
    categories[0];

  return {
    // A likely duplicate starts unchecked. The user opts INTO a second copy; they never
    // have to notice one and opt out.
    include: draft.duplicateOfExpenseId === null,
    amount: moneyInputValue(draft.amountMinor, draft.currency),
    share: before?.shareMinor != null ? moneyInputValue(before.shareMinor, draft.currency) : '',
    isSaving: before?.isSaving ?? false,
    merchant: before?.name ?? draft.merchant ?? '',
    categoryId: category?._id ?? null,
    remembered: before !== null && (before.shareMinor !== null || before.isSaving),
  };
}

export default function NewExpense() {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const user = useAuth((s) => s.user);
  const currency = user?.currency ?? 'INR';
  const timezone = user?.timezone ?? 'UTC';
  const queryClient = useQueryClient();

  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  /** What the user chose. Null until they do, and until then what they usually do stands in. */
  const [pickedCategoryId, setPickedCategoryId] = useState<string | null>(null);
  const [pickedSaving, setPickedSaving] = useState<boolean | null>(null);
  const [split, setSplit] = useState<SplitState>({ people: [], payer: null });
  const [splitOpen, setSplitOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * When it happened. Defaults to now, because that is what it usually is — but it is a
   * field, not an assumption. Expenses get added on the train home, not at the till.
   */
  const [occurredAt, setOccurredAt] = useState(() => new Date());

  const [pasting, setPasting] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [ingestion, setIngestion] = useState<WireIngestion | null>(null);
  const [edits, setEdits] = useState<DraftEdit[]>([]);

  /**
   * A statement that turned out to be locked, held so it can be retried once the user
   * types the password — re-picking the file from scratch would be an absurd thing to ask.
   *
   * The password is component state and nothing else: never persisted, never logged, and
   * dropped the moment the statement opens. It is a key to someone's bank statement.
   */
  const [locked, setLocked] = useState<{ file: UploadFile; message: string } | null>(null);
  const [password, setPassword] = useState('');

  const categories = useQuery({
    queryKey: CATEGORIES_KEY,
    queryFn: () => api.get<ListResponse<WireCategory>>('/expense-categories'),
  });

  const categoryItems = useMemo(() => categories.data?.items ?? [], [categories.data]);

  const usual = useQuery(usualQuery).data ?? null;

  function invalidate(): void {
    void queryClient.invalidateQueries({ queryKey: ['expenses'] });
    void queryClient.invalidateQueries({ queryKey: ['today'] });
  }

  /**
   * The amount field is the TOTAL BILL, always — not what you personally spent.
   *
   * What gets LOGGED depends on who paid: the whole bill if it was you, your share alone
   * if a friend covered it. `resolveExpense` is the single place that decision is made,
   * and it is shared with the summary the user is looking at while they decide.
   */
  const billMinor = parseMoneyInput(amount, currency);
  const resolved = resolveExpense(billMinor, split);

  /**
   * No category is chosen until the user, or what they did last time, chooses one. It used
   * to start on Bills, the first in the alphabet, and a coffee was filed as a bill by anyone
   * who did not notice.
   */
  const recalled = usual ? recallPayment(usual.payees, merchant, billMinor) : null;
  const categoryId =
    pickedCategoryId ?? categoryItems.find((c) => c._id === recalled?.categoryId)?._id ?? null;
  const isSaving = pickedSaving ?? recalled?.isSaving ?? false;
  const regulars = usual?.regulars ?? [];
  const suggestions = usual ? suggestPayees(usual.payees, merchant) : [];

  /**
   * Editing the bill after people are on the split must re-derive their shares. Otherwise
   * you type ₹1,000, add three friends at ₹250 each, correct it to ₹1,200 — and they
   * silently still owe ₹250 while you quietly eat the difference.
   */
  function changeAmount(next: string): void {
    setAmount(next);
    setSplit((current) => resplit(current, next, currency));
  }

  const create = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: () =>
      api.post<unknown>('/expenses', {
        // What YOU are out — the bill if you paid it, your share if someone else did.
        amountMinor: resolved.amountMinor,
        billAmountMinor: resolved.billAmountMinor,
        paidBy: split.payer,
        isSaving,
        categoryId,
        merchant: merchant.trim() === '' ? null : merchant.trim(),
        note: note.trim() === '' ? null : note.trim(),
        occurredAt: occurredAt.toISOString(),
        // Nobody owes you when a friend fronted the money.
        participants:
          split.payer === null && split.people.length > 0 ? split.people : undefined,
      }),

    onSuccess: () => {
      invalidate();
      goBackOrHome(router);
    },

    onError: (err: unknown) => {
      setError(errorLine(err, 'Couldn’t save this expense'));
    },
  });

  /**
   * Every ingestion channel lands here, and every one of them produces DRAFTS.
   *
   * Nothing on this path writes an expense. The parsed artifact becomes a set of
   * proposals the user reviews, corrects, and explicitly confirms — Detect → Infer →
   * Suggest → Confirm. An expense tracker that silently invents rows from a screenshot
   * is a tracker nobody can trust the totals of.
   */
  async function receive(result: { ingestion: WireIngestion }): Promise<void> {
    // Fetched here and not read from the screen, which may not have it yet. Without it the
    // drafts are simply not filled in.
    const known = await queryClient.fetchQuery(usualQuery).catch(() => null);
    setIngestion(result.ingestion);
    setEdits(result.ingestion.drafts.map((d) => initialEdit(d, categoryItems, known, currency)));
    setError(result.ingestion.error);
    // It opened. Drop the password rather than leave it sitting in memory.
    setLocked(null);
    setPassword('');
  }

  async function runIngest(load: () => Promise<{ ingestion: WireIngestion } | null>) {
    setError(null);
    setIngesting(true);

    try {
      const result = await load();
      if (result) await receive(result);
    } catch (err) {
      setError(`${errorLine(err, 'Couldn’t read that')} You can still add it by hand.`);
    } finally {
      setIngesting(false);
    }
  }

  /**
   * Send a statement, with the password if we have one.
   *
   * This does not go through `runIngest` because a locked statement is not a failure — it
   * is a question. Bank e-statements are almost always password-protected, so being asked
   * for one is the ORDINARY path, and it needs the file kept and the question asked, not
   * a red error and a shrug.
   *
   * The trigger is the error CODE, never the message: rewording the copy must not be able
   * to silently break the unlock flow.
   */
  async function sendStatement(file: UploadFile, secret?: string): Promise<void> {
    setError(null);
    setIngesting(true);

    try {
      await receive(
        await api.upload<{ ingestion: WireIngestion }>(
          '/expenses/ingest/file',
          fileForm(file, secret),
        ),
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'pdf_password_required') {
        setLocked({ file, message: err.message });
        return;
      }

      setLocked(null);
      setPassword('');
      setError(`${errorLine(err, 'Couldn’t read that statement')} You can still add it by hand.`);
    } finally {
      setIngesting(false);
    }
  }

  async function scanScreenshot(): Promise<{ ingestion: WireIngestion } | null> {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      throw new Error('Photo access is needed to read a payment screenshot.');
    }

    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1,
    });

    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return null;

    return api.upload<{ ingestion: WireIngestion }>(
      '/expenses/ingest/file',
      fileForm({
        uri: asset.uri,
        name: asset.fileName ?? 'screenshot.jpg',
        type: asset.mimeType ?? 'image/jpeg',
      }),
    );
  }

  async function importStatement(): Promise<void> {
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'text/csv', 'text/comma-separated-values'],
      copyToCacheDirectory: true,
    });

    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return;

    // A fresh file starts a fresh question. Carrying the previous statement's password
    // over would try it against a document it has nothing to do with.
    setLocked(null);
    setPassword('');

    await sendStatement({
      uri: asset.uri,
      name: asset.name,
      type: asset.mimeType ?? 'application/pdf',
    });
  }

  const confirm = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: () => {
      if (!ingestion) throw new Error('Nothing to confirm');

      const confirmations = edits
        .map((edit, draftIndex) => ({ edit, draftIndex }))
        .filter(({ edit }) => edit.include && edit.categoryId !== null)
        .map(({ edit, draftIndex }) => {
          const draft = ingestion.drafts[draftIndex];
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

      return api.post<unknown>(`/expenses/ingestions/${ingestion._id}/confirm`, {
        confirmations,
      });
    },

    onSuccess: () => {
      invalidate();
      goBackOrHome(router);
    },

    onError: (err: unknown) => {
      setError(errorLine(err, 'Couldn’t add these expenses'));
    },
  });

  function patchEdit(index: number, patch: Partial<DraftEdit>): void {
    setEdits((current) =>
      current.map((edit, i) => (i === index ? { ...edit, ...patch } : edit)),
    );
  }

  if (categories.isPending) {
    return <SkeletonScreen header={<ScreenHeader title="New expense" />} />;
  }

  if (categories.error) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.content}>
          <ScreenHeader title="New expense" />
          <ErrorState
            error={categories.error}
            message="We could not load your categories."
            onRetry={() => void categories.refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  // The bill must parse, and what actually gets logged must be more than nothing — a
  // "split" where your share works out to zero is not an expense you had.
  const manualValid =
    billMinor !== null &&
    billMinor > 0 &&
    categoryId !== null &&
    resolved.amountMinor !== null &&
    resolved.amountMinor > 0;
  const reviewing = ingestion !== null && ingestion.drafts.length > 0;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          {/* Every block below brings its own top margin, so the header adds none. */}
          <ScreenHeader
            title={reviewing ? 'Review' : 'New expense'}
            subtitle={
              reviewing
                ? 'We read these from what you shared. Nothing is saved until you confirm — check each one and correct anything we got wrong.'
                : undefined
            }
            action={
              reviewing ? undefined : (
                <Chip
                  icon={
                    <Download size={14} color={importing ? t.onAccent : t.textPrimary} strokeWidth={1.8} />
                  }
                  label="Import"
                  selected={importing}
                  accessibilityLabel="Import from a screenshot, message or statement"
                  onPress={() => {
                    Keyboard.dismiss();
                    setImporting((on) => !on);
                  }}
                />
              )
            }
            gapBelow={0}
          />

          {error ? (
            <Card style={styles.errorCard} accessibilityLiveRegion="polite">
              <Text variant="body" color={t.danger}>
                {error}
              </Text>
            </Card>
          ) : null}

          {/*
            The statement is locked. Ask, rather than give up — this is what a bank
            e-statement normally is, and refusing it outright made the import feature
            useless for exactly the file people most want to import.
          */}
          {locked ? (
            <Card style={styles.unlock} accessibilityLiveRegion="polite">
              <View style={styles.unlockHead}>
                <Lock size={16} color={t.textMuted} strokeWidth={1.8} />
                <Text variant="cardTitle" style={{ flex: 1 }}>
                  {locked.file.name}
                </Text>
              </View>

              <Text variant="body" color={t.textMuted}>
                {locked.message}
              </Text>

              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Statement password"
                placeholderTextColor={t.textFaint}
                secureTextEntry
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!ingesting}
                style={styles.passwordInput}
                accessibilityLabel="Statement password"
                onSubmitEditing={() => {
                  if (password) void sendStatement(locked.file, password);
                }}
              />

              <Text variant="caption" color={t.textFaint}>
                Used once to open the file. It is never saved.
              </Text>

              <View style={styles.unlockActions}>
                <Button
                  label="Cancel"
                  variant="ghost"
                  onPress={() => {
                    setLocked(null);
                    setPassword('');
                  }}
                />
                <Button
                  label="Unlock"
                  style={{ flex: 1 }}
                  loading={ingesting}
                  disabled={password.length === 0 || ingesting}
                  onPress={() => void sendStatement(locked.file, password)}
                />
              </View>
            </Card>
          ) : null}

          {reviewing ? (
            <>
              <View style={styles.drafts}>
                {ingestion.drafts.map((draft, index) => {
                  const edit = edits[index];
                  if (!edit) return null;

                  return (
                    <DraftCard
                      key={`${ingestion._id}:${index}`}
                      draft={draft}
                      edit={edit}
                      categories={categoryItems}
                      usualIds={usual?.categoryIds ?? []}
                      onChange={(patch) => patchEdit(index, patch)}
                    />
                  );
                })}
              </View>

              <Button
                label="Add selected"
                loading={confirm.isPending}
                onPress={() => confirm.mutate()}
                style={styles.cta}
              />

              <Button
                label="Discard"
                variant="ghost"
                onPress={() => {
                  setIngestion(null);
                  setEdits([]);
                  setError(null);
                }}
              />
            </>
          ) : (
            <>
              {importing ? (
                <View style={styles.ingestRow}>
                  <IngestAction
                    icon={<Camera size={20} color={t.accent} strokeWidth={1.6} />}
                    label="Scan a screenshot"
                    busy={ingesting}
                    onPress={() => void runIngest(scanScreenshot)}
                  />
                  <IngestAction
                    icon={<ClipboardPaste size={20} color={t.accent} strokeWidth={1.6} />}
                    label="Paste a message"
                    busy={ingesting}
                    onPress={() => setPasting(true)}
                  />
                  <IngestAction
                    icon={<FileText size={20} color={t.accent} strokeWidth={1.6} />}
                    label="Import a statement"
                    busy={ingesting}
                    onPress={() => void importStatement()}
                  />
                </View>
              ) : null}

              <Card style={styles.card}>
                <Input
                  value={amount}
                  onChangeText={(value) => {
                    changeAmount(value);
                    setError(null);
                  }}
                  keyboardType="decimal-pad"
                  autoFocus
                  placeholder="0"
                  accessibilityLabel={split.people.length > 0 ? 'Total bill' : 'Amount'}
                  style={styles.amount}
                  leading={
                    <Text variant="heading" color={t.textFaint}>
                      {currencyMeta(currency).symbol}
                    </Text>
                  }
                  error={
                    amount.trim() !== '' && billMinor === null
                      ? 'That does not look like an amount'
                      : null
                  }
                />

                <View style={styles.payee}>
                  <Input
                    value={merchant}
                    onChangeText={setMerchant}
                    placeholder="Where, or who to?"
                    accessibilityLabel="Where, or who to? Optional"
                    maxLength={120}
                    autoCorrect={false}
                    returnKeyType="done"
                  />
                  {suggestions.length > 0 ? (
                    <View style={styles.pills}>
                      {suggestions.map((payee) => (
                        <Chip
                          key={payee.key}
                          label={
                            amount.trim() === '' && payee.amountMinor !== null
                              ? `${payee.name} · ${formatMoney(asMinor(payee.amountMinor), currency)}`
                              : payee.name
                          }
                          onPress={() => {
                            setMerchant(payee.name);
                            if (amount.trim() === '' && payee.amountMinor !== null) {
                              changeAmount(moneyInputValue(payee.amountMinor, currency));
                            }
                          }}
                        />
                      ))}
                    </View>
                  ) : null}
                </View>

                <CategoryPicker
                  items={categoryItems}
                  usualIds={usual?.categoryIds ?? []}
                  value={categoryId}
                  onChange={setPickedCategoryId}
                  allowNew
                />

                <View style={styles.details}>
                  <DateField
                    compact
                    label="When"
                    value={occurredAt}
                    timezone={timezone}
                    onChange={setOccurredAt}
                  />
                  <Chip
                    style={styles.detail}
                    label="Note"
                    selected={noteOpen}
                    accessibilityLabel="Add a note"
                    // Closes only while empty, so a tap never throws away what was written.
                    onPress={() => setNoteOpen((open) => note !== '' || !open)}
                  />
                  <Chip
                    style={styles.detail}
                    label="Split"
                    selected={splitOpen}
                    accessibilityLabel="Split this expense with people"
                    onPress={() => {
                      Keyboard.dismiss();
                      setSplitOpen((open) => split.people.length > 0 || !open);
                    }}
                  />
                  <Chip
                    style={styles.detail}
                    label="Savings"
                    selected={isSaving}
                    accessibilityLabel="Count as savings, not spending"
                    onPress={() => setPickedSaving(!isSaving)}
                  />
                </View>

                {isSaving ? (
                  <Text variant="caption" color={t.textMuted}>
                    {SAVINGS_NOTE}
                  </Text>
                ) : null}

                {noteOpen ? (
                  <Input
                    value={note}
                    onChangeText={setNote}
                    placeholder="Coffee with Ana"
                    accessibilityLabel="Note"
                    autoFocus
                    maxLength={500}
                  />
                ) : null}

                {splitOpen ? (
                  <SplitWith
                    billMinor={billMinor}
                    currency={currency}
                    value={split}
                    onChange={setSplit}
                    usualPeople={usual?.people ?? []}
                  />
                ) : null}

                {billMinor !== null && billMinor > 0 && categoryId === null ? (
                  <Text variant="caption" color={t.textMuted}>
                    Pick a category to add it.
                  </Text>
                ) : null}

                <Button
                  label="Add expense"
                  disabled={!manualValid}
                  loading={create.isPending}
                  onPress={() => create.mutate()}
                />
              </Card>

              {/* Only while the form is empty: afterwards a tap would replace what was typed. */}
              {regulars.length > 0 && amount.trim() === '' && merchant.trim() === '' ? (
                <View style={styles.again}>
                  <Text variant="label" color={t.textMuted}>
                    Add again
                  </Text>
                  <View style={styles.pills}>
                    {regulars.map((regular) => (
                      <Chip
                        key={regular.name}
                        label={`${regular.name} · ${formatMoney(asMinor(regular.amountMinor), currency)}`}
                        accessibilityLabel={`Fill in ${regular.name}, ${formatMoney(asMinor(regular.amountMinor), currency)}`}
                        onPress={() => {
                          Keyboard.dismiss();
                          setMerchant(regular.name);
                          changeAmount(moneyInputValue(regular.amountMinor, currency));
                          setError(null);
                        }}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <PasteSheet
        visible={pasting}
        busy={ingesting}
        onClose={() => setPasting(false)}
        onSubmit={(text) => {
          setPasting(false);
          void runIngest(() =>
            api.post<{ ingestion: WireIngestion }>('/expenses/ingest/text', { text }),
          );
        }}
      />
    </SafeAreaView>
  );
}

function IngestAction({
  icon,
  label,
  busy,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  busy: boolean;
  onPress: () => void;
}) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);

  return (
    <Touchable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy }}
      disabled={busy}
      onPress={onPress}
      style={styles.ingest}
    >
      {busy ? <ActivityIndicator color={t.accent} /> : icon}
      <Text variant="caption" color={t.textMuted} center>
        {label}
      </Text>
    </Touchable>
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

function PasteSheet({
  visible,
  busy,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (text: string) => void;
}) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [text, setText] = useState('');

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Touchable
          style={styles.backdropDismiss}
          haptic={false}
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
        />

        <KeyboardAvoidingView behavior="padding">
          <SheetSurface style={styles.sheet}>
            <View style={styles.handle} />

            <Text variant="heading" style={styles.sheetTitle}>
              Paste a message
            </Text>
            <Text variant="caption" color={t.textFaint} style={styles.sheetBody}>
              A transaction SMS, a payment confirmation, an email receipt — whatever you
              have.
            </Text>

            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              autoFocus
              maxLength={8000}
              placeholder="Rs. 450 debited from A/C XX1234 at BLUE TOKAI on 12 Jul…"
              placeholderTextColor={t.textFaint}
              selectionColor={t.accent}
              accessibilityLabel="Message text"
              style={styles.textArea}
            />

            <Button
              label="Read it"
              disabled={text.trim().length === 0}
              loading={busy}
              onPress={() => {
                onSubmit(text.trim());
                setText('');
              }}
              style={styles.sheetCta}
            />
          </SheetSurface>
        </KeyboardAvoidingView>
      </View>
    </Modal>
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
    card: { marginTop: spacing.xl, gap: spacing.base },
    fieldLabel: { marginBottom: spacing.sm },
    again: { gap: spacing.md, marginTop: spacing.xl },
    payee: { gap: spacing.sm },
    amount: { fontFamily: typeScale.heading.fontFamily, fontSize: typeScale.heading.fontSize, lineHeight: undefined },
    // Set apart from the categories above: these are extras, not another choice to make.
    detail: { paddingHorizontal: spacing.md },
    details: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      paddingTop: spacing.base,
      borderTopWidth: 1,
      borderTopColor: t.border,
    },
    pills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    ingestRow: {
      flexDirection: 'row',
      gap: spacing.md,
      marginTop: spacing.base,
    },
    ingest: {
      flex: 1,
      minHeight: 96,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: radius.md,
      backgroundColor: t.surfaceRaised,
      borderWidth: 1,
      borderColor: t.border,
    },
    errorCard: {
      marginTop: spacing.lg,
      borderColor: t.danger,
    },
    unlock: {
      marginTop: spacing.lg,
      gap: spacing.sm,
    },
    unlockHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    passwordInput: {
      minHeight: MIN_TAP_TARGET,
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
      backgroundColor: t.surfaceRaised,
      borderWidth: 1,
      borderColor: t.border,
      color: t.textPrimary,
      fontSize: 16,
      marginTop: spacing.xs,
    },
    unlockActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      marginTop: spacing.xs,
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
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: t.scrim,
    },
    backdropDismiss: { flex: 1 },
    // A real bottom sheet: transparent Modal, slides up over the scrim.
    sheet: {
      backgroundColor: t.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.md,
    },
    handle: {
      alignSelf: 'center',
      width: 96,
      height: 6,
      borderRadius: radius.full,
      backgroundColor: t.border,
    },
    sheetTitle: { marginTop: spacing.lg },
    sheetBody: { marginTop: spacing.xs },
    textArea: {
      marginTop: spacing.base,
      minHeight: 140,
      maxHeight: 220,
      padding: spacing.base,
      borderRadius: radius.md,
      backgroundColor: t.surfaceRaised,
      color: t.textPrimary,
      textAlignVertical: 'top',
      ...typeScale.body,
    },
    sheetCta: {
      marginTop: spacing.lg,
      marginBottom: spacing.xl,
    },
  });
