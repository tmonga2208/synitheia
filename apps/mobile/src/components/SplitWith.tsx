import { useState } from 'react';
import { FlatList, Modal, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as Contacts from 'expo-contacts';
import { Check, X } from 'lucide-react-native';
import {
  asMinor,
  formatMoney,
  parseMoneyInput,
  splitEvenly,
  type Minor,
  type UsualPerson,
} from '@synitheia/shared';
import { Button, Chip, Input, Text, Touchable } from './primitives.js';
import { radius, spacing } from '../theme/theme.js';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider.js';
import { accentFor, type Theme } from '../theme/theme.js';

/** Every split in this file is tinted with the same clay accent, regardless of habit. */
const SPLIT_ACCENT_COLOR = '#C08A7D';

export interface SplitPerson {
  name: string;
  contactId: string | null;
  shareMinor: number;
}

/** Null means you paid the bill yourself. */
export type Payer = { name: string; contactId: string | null } | null;

export interface SplitState {
  people: SplitPerson[];
  payer: Payer;
}

interface Props {
  /** The TOTAL BILL, in minor units. Null while the field is empty or invalid. */
  billMinor: Minor | null;
  currency: string;
  value: SplitState;
  onChange: (next: SplitState) => void;
  /** People split with before, offered as one tap each. */
  usualPeople: readonly UsualPerson[];
}

/**
 * What the expense should actually record, given who paid.
 *
 * The one rule: `amountMinor` is always what YOU are out.
 *
 *   You paid      → the whole bill. The others owe you, and you are out the lot until
 *                   they pay you back.
 *   Someone else  → your share alone. You never had the ₹1,000; recording it would
 *                   quadruple your Friday spending on a meal a friend bought.
 */
export function resolveExpense(
  bill: Minor | null,
  state: SplitState,
): { amountMinor: number | null; billAmountMinor: number | null } {
  if (bill === null) return { amountMinor: null, billAmountMinor: null };

  if (state.people.length === 0) {
    return { amountMinor: bill, billAmountMinor: null };
  }

  const owed = state.people.reduce((acc, p) => acc + p.shareMinor, 0);
  const myShare = Math.max(0, bill - owed);

  return state.payer === null
    ? { amountMinor: bill, billAmountMinor: null }
    : { amountMinor: myShare, billAmountMinor: bill };
}

/**
 * "Who else was in on this?"
 *
 * Optional, and shown inside the form only once its Split button is tapped. The
 * overwhelming majority of expenses are nobody's but yours, and a split UI that is always
 * there taxes every solo coffee to serve the occasional group dinner.
 *
 * PRIVACY: we never read the contact book in bulk and never upload it. The picker asks
 * the OS for names, the user chooses individuals, and only those names (plus the
 * device-local contact id, so the same person is recognisable next time) are stored. No
 * phone numbers, no emails, no addresses — we have no use for them, so we do not take
 * them.
 */
export function SplitWith({ billMinor, currency, value, onChange, usualPeople }: Props) {
  const { people, payer } = value;
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const accent = accentFor(SPLIT_ACCENT_COLOR, t);

  const [picking, setPicking] = useState(false);
  // expo-contacts (SDK 54) splits the base Contact — which no longer carries an id — from
  // ExistingContact, the shape the store returns, which does. getContactsAsync yields the
  // latter, and the id is what lets the same person be recognised across expenses.
  const [contacts, setContacts] = useState<Contacts.ExistingContact[]>([]);
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [denied, setDenied] = useState(false);

  async function openPicker() {
    const { granted } = await Contacts.requestPermissionsAsync();

    // Typing a name still works, so this stays in the form rather than opening an empty list.
    setDenied(!granted);
    if (!granted) return;

    // Names only. We ask for the minimum the picker needs to be usable.
    const { data } = await Contacts.getContactsAsync({
      fields: [Contacts.Fields.Name],
      sort: Contacts.SortTypes.FirstName,
    });

    setContacts(data.filter((c) => Boolean(c.name)));
    setPicking(true);
  }

  /**
   * Re-split evenly across everyone at the table, INCLUDING you.
   *
   * splitEvenly hands out the remainder one paise at a time, so the shares always sum
   * exactly to the bill — ₹1,000 between 3 is 333.34 / 333.33 / 333.33, never a vanished
   * rupee. You take the first share, which is where any spare paise lands: better you
   * absorb it than dun a friend for it.
   */
  function rebalance(next: SplitPerson[]): SplitPerson[] {
    if (billMinor === null || next.length === 0) return next;

    // +1 for you — a participant in the split, but not in this list.
    const shares = splitEvenly(billMinor, next.length + 1);
    return next.map((p, i) => ({ ...p, shareMinor: shares[i + 1] ?? 0 }));
  }

  const isOnSplit = (who: string) =>
    people.some((p) => p.name.trim().toLowerCase() === who.trim().toLowerCase());

  function addPerson(person: { name: string; contactId: string | null }) {
    if (people.some((p) => p.contactId !== null && p.contactId === person.contactId)) {
      return;
    }
    onChange({ ...value, people: rebalance([...people, { ...person, shareMinor: 0 }]) });
  }

  function addTyped() {
    const typed = name.trim();
    if (typed === '') return;
    if (!isOnSplit(typed)) addPerson({ name: typed, contactId: null });
    setName('');
  }

  function removePerson(index: number) {
    const removed = people[index];
    const next = rebalance(people.filter((_, i) => i !== index));

    // Removing the person who paid cannot leave a payer who is no longer on the split.
    const stillPaying =
      payer && removed && payer.name === removed.name && payer.contactId === removed.contactId
        ? null
        : payer;

    onChange({ people: next, payer: stillPaying });
  }

  const owed = people.reduce((acc, p) => acc + p.shareMinor, 0);
  const myShare = billMinor !== null ? Math.max(0, billMinor - owed) : 0;

  const filtered = contacts.filter((c) =>
    (c.name ?? '').toLowerCase().includes(search.trim().toLowerCase()),
  );

  const offered = usualPeople.filter((p) => !isOnSplit(p.name));

  return (
    <View style={styles.panel}>
      <Text variant="label" color={t.textMuted}>
        Split with
      </Text>

      <View style={styles.chips}>
        {people.map((person, i) => (
          <Touchable
            key={`${person.contactId ?? person.name}:${i}`}
            style={styles.person}
            onPress={() => removePerson(i)}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${person.name} from this split`}
          >
            <Text variant="caption" color={accent.text}>
              {person.name}
            </Text>
            <Text variant="caption" color={t.textFaint}>
              {formatMoney(asMinor(person.shareMinor), currency)}
            </Text>
            <X size={13} color={t.textFaint} strokeWidth={2} />
          </Touchable>
        ))}

        {offered.map((person) => (
          <Chip
            key={`usual:${person.name}`}
            label={person.name}
            accent={accent.text}
            onPress={() => addPerson(person)}
            accessibilityLabel={`Split with ${person.name}`}
          />
        ))}
      </View>

      <View style={styles.add}>
        <View style={{ flex: 1 }}>
          <Input
            value={name}
            onChangeText={setName}
            placeholder="Add a name"
            accessibilityLabel="Add a person by name"
            maxLength={80}
            autoCorrect={false}
            returnKeyType="done"
            submitBehavior="submit"
            onSubmitEditing={addTyped}
          />
        </View>
        {/* One button: it adds what was typed, or with nothing typed, opens the list. */}
        {name.trim() === '' ? (
          <Chip
            label="Contacts"
            accessibilityLabel="Pick from your contacts"
            onPress={() => void openPicker()}
          />
        ) : (
          <Button label="Add" fullWidth={false} onPress={addTyped} />
        )}
      </View>

      {denied ? (
        <Text variant="caption" color={t.textMuted}>
          Contacts access is off for Synítheia. You can still type a name.
        </Text>
      ) : null}

      {people.length > 0 ? (
        <>
          {/*
            Who actually paid the venue.

            The default is you, because it usually is. But when a friend picks up the bill,
            the expense must record YOUR SHARE, not the whole thing — you never had the
            ₹1,000, and logging it would quadruple your Friday spending on a meal someone
            else bought.
          */}
          <Text variant="label" color={t.textMuted}>
            Who paid?
          </Text>

          <View style={styles.chips}>
            <Chip
              label="I paid"
              selected={payer === null}
              onPress={() => onChange({ ...value, payer: null })}
              accessibilityLabel="You paid the bill"
            />

            {people.map((person, i) => {
              const paying =
                payer?.name === person.name && payer?.contactId === person.contactId;

              return (
                <Chip
                  key={`payer:${person.contactId ?? person.name}:${i}`}
                  label={person.name}
                  selected={paying}
                  onPress={() =>
                    onChange({
                      ...value,
                      payer: { name: person.name, contactId: person.contactId },
                    })
                  }
                  accessibilityLabel={`${person.name} paid the bill`}
                />
              );
            })}
          </View>

          {/* When someone else paid, your share is the only number that becomes an expense. */}
          {billMinor !== null ? (
            <Text variant="caption" color={t.textMuted}>
              {payer === null
                ? `Your share ${formatMoney(asMinor(myShare), currency)} · Owed to you ${formatMoney(asMinor(owed), currency)}`
                : `${payer.name} paid ${formatMoney(billMinor, currency)} · Only your ${formatMoney(asMinor(myShare), currency)} is added`}
            </Text>
          ) : null}
        </>
      ) : null}

      <ContactPicker
        visible={picking}
        contacts={filtered}
        search={search}
        onSearch={setSearch}
        selectedIds={people.map((p) => p.contactId).filter((id): id is string => id !== null)}
        onPick={(person) => addPerson(person)}
        onClose={() => {
          setPicking(false);
          setSearch('');
        }}
      />
    </View>
  );
}

function ContactPicker({
  visible,
  contacts,
  search,
  onSearch,
  selectedIds,
  onPick,
  onClose,
}: {
  visible: boolean;
  contacts: Contacts.ExistingContact[];
  search: string;
  onSearch: (v: string) => void;
  selectedIds: string[];
  onPick: (p: { name: string; contactId: string | null }) => void;
  onClose: () => void;
}) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      {/*
        SafeAreaProvider again, INSIDE the modal.

        A React Native Modal renders in its own native view hierarchy, outside the
        provider mounted at the app root — so `SafeAreaView` there reports zero insets
        and the header slides under the status bar and the notch. Re-providing inside the
        modal is the supported fix, not a hack.
      */}
      <SafeAreaProvider>
        <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
          <View style={styles.sheetHeader}>
            <Text variant="heading">Split with</Text>
            <Touchable
              onPress={onClose}
              style={styles.close}
              haptic={false}
              accessibilityRole="button"
              accessibilityLabel="Done"
            >
              <X size={22} color={t.textPrimary} strokeWidth={1.8} />
            </Touchable>
          </View>

          <Input
            value={search}
            onChangeText={onSearch}
            placeholder="Search"
            accessibilityLabel="Search contacts"
            autoCorrect={false}
            autoCapitalize="none"
          />

          <FlatList
            data={contacts}
            keyExtractor={(c) => c.id ?? c.name ?? ''}
            keyboardShouldPersistTaps="handled"
            style={styles.list}
            ListEmptyComponent={
              <Text variant="caption" color={t.textFaint} style={styles.empty}>
                No matching contacts.
              </Text>
            }
            renderItem={({ item }) => {
              const chosen = item.id !== undefined && selectedIds.includes(item.id);

              return (
                <Touchable
                  style={styles.contact}
                  onPress={() => onPick({ name: item.name!, contactId: item.id ?? null })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: chosen }}
                  accessibilityLabel={item.name}
                >
                  <Text
                    variant="bodyMedium"
                    color={chosen ? t.textFaint : t.textPrimary}
                    style={{ flex: 1 }}
                  >
                    {item.name}
                  </Text>
                  {chosen ? (
                    <Check size={18} color={t.accent} strokeWidth={2.2} />
                  ) : null}
                </Touchable>
              );
            }}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const makeStyles = (t: Theme) => {
  const accent = accentFor(SPLIT_ACCENT_COLOR, t);

  return StyleSheet.create({
    panel: {
      gap: spacing.md,
      padding: spacing.base,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: t.border,
    },
    add: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    person: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 36,
      paddingHorizontal: spacing.md,
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: accent.base,
      backgroundColor: accent.wash,
    },
    // A full-screen replacement (Modal, not transparent, no scrim) — this is the screen
    // background, not a sheet floating over one.
    sheet: { flex: 1, backgroundColor: t.bg, paddingHorizontal: spacing.lg },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 56,
      marginBottom: spacing.lg,
    },
    close: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -spacing.md,
    },
    list: { marginTop: spacing.sm },
    empty: { paddingVertical: spacing.xl, textAlign: 'center' },
    contact: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      paddingHorizontal: spacing.xs,
      borderBottomWidth: 1,
      borderBottomColor: t.border,
    },
  });
};

/** Re-derive the shares when the bill changes after people were already added. */
export function resplit(
  state: SplitState,
  billText: string,
  currency: string,
): SplitState {
  const bill = parseMoneyInput(billText, currency);
  if (bill === null || state.people.length === 0) return state;

  const shares = splitEvenly(bill, state.people.length + 1);

  return {
    ...state,
    people: state.people.map((p, i) => ({ ...p, shareMinor: shares[i + 1] ?? 0 })),
  };
}
