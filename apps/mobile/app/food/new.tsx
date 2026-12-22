import { useState } from 'react';
import { Keyboard, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { goBackOrHome } from '../../src/navigation/goBackOrHome.js';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera } from 'lucide-react-native';
import { scaleMacros, type Macros, type MealType } from '@synitheia/shared';
import {
  Button,
  Card,
  Chip,
  Input,
  Text,
} from '../../src/components/primitives.js';
import { api } from '../../src/api/client.js';
import { errorLine } from '../../src/api/errorCopy.js';
import { Extra, Extras } from '../../src/components/Extras.js';
import { ScreenHeader } from '../../src/components/ScreenHeader.js';
import { StepField } from '../../src/components/StepField.js';
import { screen, spacing, type as typeScale, type Theme } from '../../src/theme/theme.js';
import { useTheme, useThemedStyles } from '../../src/theme/ThemeProvider.js';

const MEALS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

/**
 * Log a meal by hand.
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
export default function NewFood() {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();

  const [name, setName] = useState('');
  const [mealType, setMealType] = useState<MealType>(guessMeal());
  const [servings, setServings] = useState(1);

  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');

  const [servingsOpen, setServingsOpen] = useState(false);
  const [macrosOpen, setMacrosOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const num = (v: string): number => {
    const n = Number(v.replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  const perServing: Macros = {
    calories: num(calories),
    proteinG: num(protein),
    carbsG: num(carbs),
    fatG: num(fat),
  };

  // The same helper the server uses, so the total shown here is the total that is stored.
  const total = scaleMacros(perServing, servings);

  const servingsText = `${servings} ${servings === 1 ? 'serving' : 'servings'}`;
  const hasMacros = [protein, carbs, fat].some((v) => v !== '');
  const valid = name.trim().length > 0 && perServing.calories > 0;

  const create = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: () =>
      api.post<unknown>('/food', {
        name: name.trim(),
        mealType,
        servings,
        macrosPerServing: perServing,
      }),

    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['food'] });
      await queryClient.invalidateQueries({ queryKey: ['today'] });
      goBackOrHome(router);
    },

    onError: (err) => {
      setError(errorLine(err, 'Couldn’t log that meal'));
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
            title="Add a meal"
            gapBelow={0}
            action={
              <Chip
                icon={<Camera size={14} color={t.textPrimary} strokeWidth={1.8} />}
                label="Photo"
                accessibilityLabel="Photograph the meal instead"
                onPress={() => router.replace('/food/photo')}
              />
            }
          />

          <Card style={styles.card}>
            <Input
              value={name}
              onChangeText={setName}
              placeholder="What did you eat?"
              accessibilityLabel="What did you eat?"
              autoFocus
              maxLength={120}
              returnKeyType="done"
            />

            <Input
              // Named only once a serving is no longer the whole meal.
              label={servings === 1 ? undefined : 'Calories in one serving'}
              value={calories}
              onChangeText={setCalories}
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
                  label={m[0]!.toUpperCase() + m.slice(1)}
                  selected={mealType === m}
                  onPress={() => setMealType(m)}
                  accessibilityLabel={`Meal ${m}`}
                />
              ))}
            </View>

            <Extras>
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
                selected={macrosOpen}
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
                onStep={(d) => setServings((s) => s + d * 0.5)}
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
                    onChangeText={setProtein}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    accessibilityLabel="Protein grams per serving"
                  />
                </View>
                <View style={styles.macro}>
                  <Input
                    label="Carbs (g)"
                    value={carbs}
                    onChangeText={setCarbs}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    accessibilityLabel="Carbohydrate grams per serving"
                  />
                </View>
                <View style={styles.macro}>
                  <Input
                    label="Fat (g)"
                    value={fat}
                    onChangeText={setFat}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    accessibilityLabel="Fat grams per serving"
                  />
                </View>
              </View>
            ) : null}

            {/* What will actually be logged, when that is not simply what was typed. */}
            {servings !== 1 && perServing.calories > 0 ? (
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
              label="Log it"
              disabled={!valid}
              loading={create.isPending}
              onPress={() => create.mutate()}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function guessMeal(): MealType {
  const h = new Date().getHours();
  if (h < 11) return 'breakfast';
  if (h < 16) return 'lunch';
  if (h < 22) return 'dinner';
  return 'snack';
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
    calories: { fontFamily: typeScale.heading.fontFamily, fontSize: typeScale.heading.fontSize, lineHeight: undefined },
    pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    // Tighter than a chip elsewhere, so the four meals share a line.
    pill: { paddingHorizontal: spacing.md },
    macros: { flexDirection: 'row', gap: spacing.sm },
    macro: { flex: 1 },
  });
