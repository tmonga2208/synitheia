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
import { Extra, Extras } from '../../src/components/Extras.js';
import {
  SplitWith,
  resolveExpense,
  resplit,
  type SplitState,
} from '../../src/components/SplitWith.js';
import { CATEGORIES_KEY, CategoryPicker } from '../../src/expenses/CategoryPicker.js';
import { SAVINGS_NOTE } from '../../src/expenses/CountAs.js';
import { moneyInputValue } from '../../src/expenses/moneyInput.js';
import { ReviewImport } from '../../src/expenses/ReviewImport.js';
import { usualQuery } from '../../src/expenses/usual.js';
import { waitingQuery } from '../../src/expenses/waiting.js';
import { ApiError, api } from '../../src/api/client.js';
import { errorLine } from '../../src/api/errorCopy.js';
import type {
  ListResponse,
  WireCategory,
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
  function receive(result: { ingestion: WireIngestion }): void {
    setIngestion(result.ingestion);
    setError(result.ingestion.error);
    // It opened. Drop the password rather than leave it sitting in memory.
    setLocked(null);
    setPassword('');
    // Its review can be left halfway, and Expenses is where it is picked up again.
    void queryClient.invalidateQueries({ queryKey: waitingQuery.queryKey });
  }

  async function runIngest(load: () => Promise<{ ingestion: WireIngestion } | null>) {
    setError(null);
    setIngesting(true);

    try {
      const result = await load();
      if (result) receive(result);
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
      receive(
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

  if (ingestion && ingestion.drafts.length > 0) {
    return (
      <ReviewImport
        ingestion={ingestion}
        onDiscarded={() => {
          setIngestion(null);
          setError(null);
        }}
      />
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
            title="New expense"
            action={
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

            <Extras>
              <DateField
                compact
                label="When"
                value={occurredAt}
                timezone={timezone}
                onChange={setOccurredAt}
              />
              <Extra
                label="Note"
                selected={noteOpen}
                accessibilityLabel="Add a note"
                // Closes only while empty, so a tap never throws away what was written.
                onPress={() => setNoteOpen((open) => note !== '' || !open)}
              />
              <Extra
                label="Split"
                selected={splitOpen}
                accessibilityLabel="Split this expense with people"
                onPress={() => {
                  Keyboard.dismiss();
                  setSplitOpen((open) => split.people.length > 0 || !open);
                }}
              />
              <Extra
                label="Savings"
                selected={isSaving}
                accessibilityLabel="Count as savings, not spending"
                onPress={() => setPickedSaving(!isSaving)}
              />
            </Extras>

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
    again: { gap: spacing.md, marginTop: spacing.xl },
    payee: { gap: spacing.sm },
    amount: { fontFamily: typeScale.heading.fontFamily, fontSize: typeScale.heading.fontSize, lineHeight: undefined },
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
