import { useState } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { goBackOrHome } from '../navigation/goBackOrHome.js';
import { useQueryClient } from '@tanstack/react-query';
import {
  HABIT_COLORS,
  HABIT_MEASURES,
  createHabitSchema,
  formatClockTime,
  measureOf,
  type HabitFrequency,
  type HabitMeasure,
} from '@synitheia/shared';
import { Button, Card, Chip, Input, Text, Touchable } from '../components/primitives.js';
import { DEFAULT_ICON, IconPicker, iconFor } from '../components/IconPicker.js';
import { api } from '../api/client.js';
import { errorLine } from '../api/errorCopy.js';
import type { WireHabit } from '../api/types.js';
import { changedFields } from '../forms/changedFields.js';
import { askForNotifications, type NotificationAccess } from '../reminders/permission.js';
import { ClockField } from '../components/ClockField.js';
import { Extra, Extras } from '../components/Extras.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { StepField } from '../components/StepField.js';
import { radius, screen, spacing } from '../theme/theme.js';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider.js';
import { accentFor, type Theme } from '../theme/theme.js';

const BASE_CATEGORIES = ['Mindfulness', 'Health'] as const;

/** A line under the ways of tracking, so the choice explains itself. */
const MEASURE_HINT: Record<HabitMeasure, string> = {
  check: 'Tick it off when it’s done.',
  count: 'Count glasses, pages, anything.',
  duration: 'Log the minutes you spend.',
  steps: 'Read from your phone.',
};

/*
 * The habit's reminder is not scheduled here: it is planned with every other one
 * (src/reminders) from the habit's reminder time, which the server keeps, so it also comes
 * back on a new phone. This screen only asks for permission, the one moment it makes sense.
 */

/**
 * A habit, new or being changed. A habit made again to fix its name or its goal starts its
 * streak over, so the same form edits one in place.
 */
export function HabitForm({ habit }: { habit?: WireHabit }) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();

  const [name, setName] = useState(habit?.name ?? '');
  const [icon, setIcon] = useState(habit?.icon ?? DEFAULT_ICON);
  const [color, setColor] = useState<string>(habit?.color ?? HABIT_COLORS[0]);
  const [categories, setCategories] = useState<string[]>(() => [
    ...new Set([...BASE_CATEGORIES, ...(habit?.category ? [habit.category] : [])]),
  ]);
  const [category, setCategory] = useState<string | null>(habit?.category ?? null);
  const [newCategory, setNewCategory] = useState<string | null>(null);

  const [frequency, setFrequency] = useState<HabitFrequency>(habit?.frequency ?? 'daily');
  const [measure, setMeasure] = useState<HabitMeasure>(habit ? measureOf(habit) : 'check');
  const [targetCount, setTargetCount] = useState(habit?.targetCount ?? 1);
  const [unit, setUnit] = useState<string | null>(habit?.unit ?? null);

  const [reminderEnabled, setReminderEnabled] = useState(habit ? habit.reminderTime != null : true);
  const [time, setTime] = useState(habit?.reminderTime ?? '19:30');

  /** The one extra being changed. One at a time, so the form never grows past a screen. */
  const [extra, setExtra] = useState<'reminder' | 'colour' | 'category' | null>(null);

  const [iconSheet, setIconSheet] = useState(false);

  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const accent = accentFor(color, t);
  const SelectedIcon = iconFor(icon).Icon;
  const periodLabel = frequency === 'daily' ? 'a day' : 'a week';

  const spec = HABIT_MEASURES[measure];

  /**
   * Changing the measure resets the target to that measure's default.
   *
   * Carrying the old number across is worse than it sounds: switch from "3 times" to Steps
   * and you would be left with a goal of 3 steps, which is both silly and, at the schema's
   * minimum of 500, rejected on save.
   */
  function pickMeasure(next: HabitMeasure) {
    // Tapping the one already chosen is not a change, and must not reset a goal.
    if (next === measure) return;
    const nextSpec = HABIT_MEASURES[next];
    setMeasure(next);
    setTargetCount(nextSpec.defaultTarget);
    setUnit(nextSpec.unit);
  }

  function toggleExtra(next: NonNullable<typeof extra>) {
    Keyboard.dismiss();
    setExtra((open) => (open === next ? null : next));
  }

  function shiftTarget(delta: number) {
    setTargetCount((n) =>
      Math.min(spec.maxTarget, Math.max(spec.minTarget, n + delta * spec.step)),
    );
  }

  function commitNewCategory() {
    const trimmed = (newCategory ?? '').trim();
    if (trimmed.length === 0) {
      setNewCategory(null);
      return;
    }

    setCategories((all) => (all.includes(trimmed) ? all : [...all, trimmed]));
    setCategory(trimmed);
    setNewCategory(null);
  }

  async function submit() {
    setNameError(null);
    setFormError(null);

    const parsed = createHabitSchema.safeParse({
      name: name.trim(),
      icon,
      color,
      category,
      frequency,
      measure,
      targetCount,
      unit: measure === 'check' ? null : unit?.trim() || spec.unit,
      reminderTime: reminderEnabled ? time : null,
    });

    if (!parsed.success) {
      const fields = parsed.error.flatten().fieldErrors;
      setNameError(fields.name?.[0] ?? null);
      if (!fields.name) setFormError('Please check the details and try again.');
      return;
    }

    const changes = habit
      ? changedFields({ ...habit, measure: measureOf(habit) }, parsed.data)
      : parsed.data;

    if (Object.keys(changes).length === 0) {
      goBackOrHome(router);
      return;
    }

    setSaving(true);

    try {
      // Before saving: the save re-plans reminders, and it should know the answer. An edit
      // that leaves the reminder as it was has nothing new to ask for.
      const access: NotificationAccess | null = changes.reminderTime
        ? await askForNotifications().catch(() => null)
        : null;

      if (habit) await api.patch<unknown>(`/habits/${habit._id}`, changes);
      else await api.post<unknown>('/habits', changes);

      if (access === 'blocked') {
        // The habit is fine; its reminder is what cannot arrive. Say so, with the way out.
        Alert.alert(
          'Notifications are off',
          "The habit is saved, but notifications are off for Synítheia, so its reminder won't appear. You can turn them on in Settings.",
          [
            { text: 'Not now', style: 'cancel' },
            { text: 'Open Settings', onPress: () => void Linking.openSettings() },
          ],
        );
      }

      /**
       * The lists are cached. Without this, going back lands on a Habits screen that does
       * not contain the habit you just created — it exists on the server, it is simply not
       * in the cache, so it only appears after a pull-to-refresh. It reads as a failed save.
       */
      await queryClient.invalidateQueries({ queryKey: ['habits'] });
      await queryClient.invalidateQueries({ queryKey: ['today'] });
      // A new goal counts the streak and today again.
      if (habit) void queryClient.invalidateQueries({ queryKey: ['habit-history', habit._id] });

      goBackOrHome(router);
    } catch (error) {
      setFormError(errorLine(error, habit ? 'Couldn’t save this habit' : 'Couldn’t create this habit'));
    } finally {
      setSaving(false);
    }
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
          {/* The card below brings its own top margin, so the header adds none. */}
          <ScreenHeader title={habit ? 'Edit habit' : 'New habit'} gapBelow={0} />

          <Card style={styles.card}>
            <View style={styles.nameRow}>
              <Touchable
                accessibilityRole="button"
                accessibilityLabel={`Habit icon: ${iconFor(icon).label}. Tap to change.`}
                onPress={() => setIconSheet(true)}
                style={[styles.iconChip, { backgroundColor: accent.wash }]}
              >
                <SelectedIcon size={22} color={accent.text} strokeWidth={1.5} />
              </Touchable>

              <View style={styles.flex}>
                <Input
                  value={name}
                  onChangeText={setName}
                  error={nameError}
                  placeholder="What do you want to do?"
                  accessibilityLabel="Habit name"
                  autoFocus={!habit}
                  maxLength={60}
                  returnKeyType="done"
                />
              </View>
            </View>

            <View style={styles.pills}>
              {(['daily', 'weekly'] as const).map((value) => {
                const label = value === 'daily' ? 'Every day' : 'Every week';
                return (
                  <Chip
                    key={value}
                    style={styles.pill}
                    label={label}
                    selected={frequency === value}
                    onPress={() => setFrequency(value)}
                  />
                );
              })}
            </View>

            <View style={styles.measure}>
              <View style={styles.pills}>
                {(Object.keys(HABIT_MEASURES) as HabitMeasure[]).map((key) => (
                  <Chip
                    key={key}
                    style={styles.pill}
                    label={HABIT_MEASURES[key].label}
                    selected={measure === key}
                    accessibilityLabel={`Track by ${HABIT_MEASURES[key].label}`}
                    onPress={() => pickMeasure(key)}
                  />
                ))}
              </View>
              <Text variant="caption" color={t.textMuted}>
                {MEASURE_HINT[measure]}
              </Text>
            </View>

            {/* A tick has no goal to set — 'done' is the only target it can have. */}
            {measure === 'check' ? null : (
              <StepField
                name="goal"
                text={`${targetCount.toLocaleString()} ${unit?.trim() || spec.unit || ''} ${periodLabel}`}
                canLower={targetCount > spec.minTarget}
                canRaise={targetCount < spec.maxTarget}
                onStep={shiftTarget}
              />
            )}

            {/* Only a count is worth naming — "20 min" and "8,000 steps" name themselves. */}
            {spec.customUnit ? (
              <Input
                value={unit === spec.unit ? '' : (unit ?? '')}
                onChangeText={setUnit}
                placeholder="Of what? Glasses, pages…"
                maxLength={16}
                accessibilityLabel="Unit, for example glasses or pages"
              />
            ) : null}

            <Extras>
              <Extra
                label={reminderEnabled ? `Reminds at ${formatClockTime(time)}` : 'No reminder'}
                selected={extra === 'reminder'}
                accessibilityLabel={
                  reminderEnabled
                    ? `Reminds you at ${formatClockTime(time)}. Tap to change.`
                    : 'No reminder. Tap to add one.'
                }
                onPress={() => toggleExtra('reminder')}
              />
              <Extra
                label="Colour"
                selected={extra === 'colour'}
                accessibilityLabel="Change the colour"
                onPress={() => toggleExtra('colour')}
              />
              <Extra
                label={category ?? 'Category'}
                selected={extra === 'category' || category !== null}
                accessibilityLabel={category ? `Category ${category}. Tap to change.` : 'Add a category'}
                onPress={() => toggleExtra('category')}
              />
            </Extras>

            {extra === 'reminder' ? (
              <View style={styles.reminder}>
                {reminderEnabled ? <ClockField value={time} onChange={setTime} /> : null}
                <Chip
                  style={styles.reminderToggle}
                  label={reminderEnabled ? 'Don’t remind me' : 'Remind me'}
                  onPress={() => setReminderEnabled((on) => !on)}
                />
              </View>
            ) : null}

            {extra === 'colour' ? (
              <View style={styles.colours} accessibilityRole="radiogroup">
                {HABIT_COLORS.map((value) => {
                  const isSelected = value === color;
                  return (
                    <Touchable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityLabel={`Colour ${value}`}
                      accessibilityState={{ selected: isSelected }}
                      haptic={false}
                      onPress={() => setColor(value)}
                      style={[
                        styles.colour,
                        { backgroundColor: value },
                        isSelected && { borderColor: t.textPrimary },
                      ]}
                    />
                  );
                })}
              </View>
            ) : null}

            {extra === 'category' ? (
              <View style={styles.pills}>
                {categories.map((c) => (
                  <Chip
                    key={c}
                    style={styles.pill}
                    label={c}
                    accent={accent.base}
                    selected={category === c}
                    accessibilityLabel={`Category ${c}`}
                    onPress={() => setCategory((prev) => (prev === c ? null : c))}
                  />
                ))}
                <Chip
                  style={styles.pill}
                  label="+ New"
                  accessibilityLabel="Add a new category"
                  onPress={() => setNewCategory('')}
                />
              </View>
            ) : null}

            {extra === 'category' && newCategory !== null ? (
              <Input
                value={newCategory}
                onChangeText={setNewCategory}
                placeholder="Category name"
                accessibilityLabel="New category name"
                autoFocus
                maxLength={40}
                returnKeyType="done"
                onSubmitEditing={commitNewCategory}
                onBlur={commitNewCategory}
              />
            ) : null}

            {formError ? (
              <Text variant="caption" color={t.danger} accessibilityLiveRegion="polite">
                {formError}
              </Text>
            ) : null}

            <Button
              label={habit ? 'Save' : 'Create habit'}
              loading={saving}
              disabled={name.trim() === ''}
              onPress={() => void submit()}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>

      <IconPicker
        visible={iconSheet}
        selectedIcon={icon}
        accent={color}
        onSelect={setIcon}
        onClose={() => setIconSheet(false)}
      />
    </SafeAreaView>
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
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    iconChip: {
      width: 52,
      height: 52,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    // Tighter than a chip elsewhere, so the ways of tracking share a line.
    pill: { paddingHorizontal: spacing.md },
    measure: { gap: spacing.sm },
    reminder: { gap: spacing.md },
    reminderToggle: { alignSelf: 'flex-start' },
    colours: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    colour: {
      width: 32,
      height: 32,
      borderRadius: radius.full,
      borderWidth: 2,
      borderColor: 'transparent',
    },
  });
