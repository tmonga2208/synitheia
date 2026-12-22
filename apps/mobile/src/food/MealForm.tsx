import { useState } from 'react';
import { Keyboard, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { goBackOrHome } from '../navigation/goBackOrHome.js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera } from 'lucide-react-native';
import {
  mealToLog,
  mealsToOffer,
  scaleMacros,
  suggestMeals,
  toLocalDate,
  todayLocalDate,
  type LocalDate,
  type UsualMeal,
} from '@synitheia/shared';
import {
  Button,
  Card,
  Chip,
  Input,
  Text,
} from '../components/primitives.js';
import { api } from '../api/client.js';
import { errorLine } from '../api/errorCopy.js';
import { useAuth } from '../store/auth.js';
import { DateField } from '../components/DateField.js';
import { Extra, Extras } from '../components/Extras.js';
import { ScreenHeader } from '../components/ScreenHeader.js';
import { StepField } from '../components/StepField.js';
import { screen, spacing, type as typeScale, type Theme } from '../theme/theme.js';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider.js';
import { WATER_HOUR, mealTime, momentOn } from '../today/pastDay.js';
import { refreshFood, usualMealsQuery, type WireFoodEntry } from './food.js';
import {
  mealChanges,
  mealFields,
  servingAmounts,
  type EditableMeal,
  type MealFields,
} from './mealEdit.js';
import { MEALS, mealAt, mealLabel } from './meals.js';

/**
 * A meal by hand, new or being corrected.
 *
 * The photo path is the headline — pointing a camera at a plate is genuinely less work
 * than typing. But it is not the only way anyone eats: a packet has the numbers printed
 * on the back, a repeat meal you already know, a coffee with no plate to photograph. A
 * tracker that can only be fed by camera is a tracker you cannot use in a meeting.
 *
 * Macros are entered PER SERVING and the server multiplies. Keeping the multiplication in
 * one place is the same reason macros are snapshotted rather than re-looked-up: if the
 * rounding lives in two places, the two places will disagree.
 */
export function MealForm({ entry, day = null }: { entry?: WireFoodEntry; day?: LocalDate | null }) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  const timezone = useAuth((s) => s.user?.timezone) ?? 'UTC';
  const today = todayLocalDate(timezone);

  const [fields, setFields] = useState<MealFields>(() =>
    entry
      ? mealFields(entry, timezone)
      : {
          name: '',
          // An earlier day's clock says nothing, and dinner is what is forgotten most.
          mealType: day === null ? mealAt(new Date().getHours()) : 'dinner',
          servings: 1,
          calories: '',
          protein: '',
          carbs: '',
          fat: '',
          day: day ?? today,
        },
  );
  const { name, mealType, servings, calories, protein, carbs, fat } = fields;
  const hasMacros = [protein, carbs, fat].some((v) => v !== '');
  const set = (patch: Partial<MealFields>) => setFields((current) => ({ ...current, ...patch }));

  /** The meal the amounts came from, exact where the form shows them rounded. */
  const [source, setSource] = useState<EditableMeal | undefined>(entry);

  const [servingsOpen, setServingsOpen] = useState(false);
  // Open on a meal that has them, which is where a photo's guesses are corrected.
  const [macrosOpen, setMacrosOpen] = useState(hasMacros);
  const [error, setError] = useState<string | null>(null);

  const amounts = servingAmounts(fields, source);
  // The same helper the server uses, so the total shown here is the total that is stored.
  const total = scaleMacros(amounts, servings);

  const servingsText = `${servings} ${servings === 1 ? 'serving' : 'servings'}`;
  // Black coffee is 0 kcal and may stay so, but a meal is not made one by an empty field.
  const valid = name.trim().length > 0 && (amounts.calories > 0 || source?.macros.calories === 0);

  const { data: known } = useQuery({ ...usualMealsQuery, enabled: !entry });
  // Offered only while there are no calories: afterwards a tap would replace what was typed.
  const usual = !entry && calories.trim() === '' ? (known?.items ?? []) : [];
  const suggested = suggestMeals(usual, name);
  const again =
    name.trim() === '' ? mealsToOffer(usual, fields.day === today ? mealType : null) : [];

  function fillIn(meal: UsualMeal) {
    Keyboard.dismiss();
    const eaten: EditableMeal = {
      ...meal,
      mealType: mealToLog(meal, fields.day === today ? mealType : null).mealType,
      loggedAt: new Date().toISOString(),
    };
    setSource(eaten);
    setFields({ ...mealFields(eaten, timezone), day: fields.day });
  }

  const save = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: async () => {
      if (!entry) {
        await api.post<unknown>('/food', {
          name: name.trim(),
          mealType,
          servings,
          macrosPerServing: amounts,
          loggedAt: mealTime(fields.day === today ? null : fields.day, mealType, timezone),
        });
        return;
      }
      const changes = mealChanges(entry, fields, { timezone, today });
      if (Object.keys(changes).length > 0) {
        await api.patch<unknown>(`/food/${entry._id}`, changes);
      }
    },

    onSuccess: async () => {
      await refreshFood(queryClient);
      goBackOrHome(router);
    },

    onError: (err) => {
      setError(errorLine(err, entry ? 'Couldn’t save that meal' : 'Couldn’t log that meal'));
    },
  });

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <KeyboardAvoidingView
        behavior="padding"
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          {/* The content spaces its own children (gap), so the header adds nothing more. */}
          <ScreenHeader
            title={entry ? 'Edit meal' : 'Add a meal'}
            gapBelow={0}
            action={
              entry ? undefined : (
                <Chip
                  icon={<Camera size={14} color={t.textPrimary} strokeWidth={1.8} />}
                  label="Photo"
                  accessibilityLabel="Photograph the meal instead"
                  onPress={() =>
                    router.replace({
                      pathname: '/food/photo',
                      params: fields.day === today ? {} : { date: fields.day },
                    })
                  }
                />
              )
            }
          />

          <Card style={styles.card}>
            <View style={styles.name}>
              <Input
                value={name}
                onChangeText={(value) => set({ name: value })}
                placeholder="What did you eat?"
                accessibilityLabel="What did you eat?"
                autoFocus={!entry}
                maxLength={120}
                returnKeyType="done"
              />
              <UsualMealChips meals={suggested} onPick={fillIn} />
            </View>

            <Input
              // Named only once a serving is no longer the whole meal.
              label={servings === 1 ? undefined : 'Calories in one serving'}
              value={calories}
              onChangeText={(value) => set({ calories: value })}
              placeholder="0"
              keyboardType="decimal-pad"
              accessibilityLabel="Calories per serving"
              style={styles.calories}
              leading={
                <Text variant="bodyMedium" color={t.textFaint}>
                  kcal
                </Text>
              }
            />

            <View style={styles.pills}>
              {MEALS.map((m) => (
                <Chip
                  key={m}
                  style={styles.pill}
                  label={mealLabel(m)}
                  selected={mealType === m}
                  onPress={() => set({ mealType: m })}
                  accessibilityLabel={`Meal ${m}`}
                />
              ))}
            </View>

            <Extras>
              <DateField
                compact
                label="When"
                timezone={timezone}
                value={momentOn(fields.day, timezone, WATER_HOUR)}
                onChange={(next) => set({ day: toLocalDate(next, timezone) })}
              />
              <Extra
                // The amount moves to the stepper while that is open.
                label={servingsOpen ? 'Servings' : servingsText}
                selected={servingsOpen || servings !== 1}
                accessibilityLabel={`${servingsText}. Tap to change.`}
                onPress={() => {
                  Keyboard.dismiss();
                  setServingsOpen((open) => !open);
                }}
              />
              <Extra
                label="Macros"
                selected={macrosOpen || hasMacros}
                accessibilityLabel="Add protein, carbs and fat"
                // Closes only while empty, so a tap never hides what was typed.
                onPress={() => setMacrosOpen((open) => hasMacros || !open)}
              />
            </Extras>

            {servingsOpen ? (
              <StepField
                name="servings"
                text={servingsText}
                canLower={servings > 0.5}
                canRaise={servings < 20}
                onStep={(d) => set({ servings: servings + d * 0.5 })}
              />
            ) : null}

            {/*
              Optional, deliberately. Somebody who only tracks calories should not have to
              invent a protein number to log their lunch — an invented macro is worse than
              a missing one, because it looks like data.
            */}
            {macrosOpen && servings !== 1 ? (
              <Text variant="caption" color={t.textMuted}>
                Also for one serving:
              </Text>
            ) : null}
            {macrosOpen ? (
              <View style={styles.macros}>
                <View style={styles.macro}>
                  <Input
                    label="Protein (g)"
                    value={protein}
                    onChangeText={(value) => set({ protein: value })}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    accessibilityLabel="Protein grams per serving"
                  />
                </View>
                <View style={styles.macro}>
                  <Input
                    label="Carbs (g)"
                    value={carbs}
                    onChangeText={(value) => set({ carbs: value })}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    accessibilityLabel="Carbohydrate grams per serving"
                  />
                </View>
                <View style={styles.macro}>
                  <Input
                    label="Fat (g)"
                    value={fat}
                    onChangeText={(value) => set({ fat: value })}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    accessibilityLabel="Fat grams per serving"
                  />
                </View>
              </View>
            ) : null}

            {/* What will actually be logged, when that is not simply what was typed. */}
            {servings !== 1 && amounts.calories > 0 ? (
              <Text variant="caption" color={t.textMuted}>
                {`${total.calories.toLocaleString()} kcal in all`}
                {hasMacros
                  ? ` · ${total.proteinG}g protein · ${total.carbsG}g carbs · ${total.fatG}g fat`
                  : ''}
              </Text>
            ) : null}

            {error ? (
              <Text variant="caption" color={t.danger} accessibilityLiveRegion="polite">
                {error}
              </Text>
            ) : null}

            <Button
              label={entry ? 'Save' : 'Log it'}
              disabled={!valid}
              loading={save.isPending}
              onPress={() => save.mutate()}
            />
          </Card>

          {again.length > 0 ? (
            <View style={styles.again}>
              <Text variant="label" color={t.textMuted}>
                Eat again
              </Text>
              <UsualMealChips meals={again} onPick={fillIn} />
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function UsualMealChips({
  meals,
  onPick,
}: {
  meals: readonly UsualMeal[];
  onPick: (meal: UsualMeal) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  if (meals.length === 0) return null;
  return (
    <View style={styles.pills}>
      {meals.map((meal) => (
        <Chip
          key={meal.name}
          label={`${meal.name} · ${Math.round(meal.macros.calories).toLocaleString()} kcal`}
          accessibilityLabel={`Fill in ${meal.name}, ${Math.round(meal.macros.calories)} kilocalories`}
          onPress={() => onPick(meal)}
        />
      ))}
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.bg },
    content: {
      paddingHorizontal: screen.gutter,
      paddingTop: screen.top,
      paddingBottom: spacing['4xl'],
      gap: spacing.base,
    },
    card: { gap: spacing.base },
    name: { gap: spacing.sm },
    calories: { fontFamily: typeScale.heading.fontFamily, fontSize: typeScale.heading.fontSize, lineHeight: undefined },
    pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    // Tighter than a chip elsewhere, so the four meals share a line.
    pill: { paddingHorizontal: spacing.md },
    macros: { flexDirection: 'row', gap: spacing.sm },
    macro: { flex: 1 },
    again: { gap: spacing.md, marginTop: spacing.sm },
  });
