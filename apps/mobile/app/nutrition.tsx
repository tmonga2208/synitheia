import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react-native';
import {
  mealToLog,
  mealsToOffer,
  todayLocalDate,
  type LocalDate,
  type TodayResponse,
  type UsualMeal,
} from '@synitheia/shared';
import {
  Card,
  Chip,
  EmptyState,
  ErrorState,
  SectionHeader,
  Text,
  Touchable,
} from '../src/components/primitives.js';
import { SkeletonScreen } from '../src/components/Skeleton.js';
import { ProgressRing } from '../src/components/ProgressRing.js';
import { WeekStrip } from '../src/components/WeekStrip.js';
import { DayChip } from '../src/today/DayChip.js';
import { dayInWords, isStandIn, mealTime } from '../src/today/pastDay.js';
import { summarizeWeek, weekOf } from '../src/today/week.js';
import {
  foodQuery,
  refreshFood,
  usualMealsQuery,
  type WireFoodEntry,
} from '../src/food/food.js';
import { MEALS, mealAt, mealLabel } from '../src/food/meals.js';
import { showToast } from '../src/feedback/toast.js';
import { api } from '../src/api/client.js';
import { useAuth } from '../src/store/auth.js';
import { usePullRefresh } from '../src/feedback/pullRefresh.js';
import { ScreenHeader } from '../src/components/ScreenHeader.js';
import { radius, screen, spacing } from '../src/theme/theme.js';
import { useTheme, useThemedStyles } from '../src/theme/ThemeProvider.js';
import { accentFor, type Theme } from '../src/theme/theme.js';

const ACCENT_COLOR = '#B0917D';

/**
 * Nutrition, in detail.
 *
 * Grouped by meal rather than listed by time, because "what did I have for lunch" is
 * the question people actually ask — a flat chronological list makes them do the
 * grouping in their head.
 *
 * Photo-estimated entries are marked. The app must always be able to tell the user which
 * numbers they measured and which a model guessed from a picture, permanently — not just
 * in the moment they confirmed it.
 */
export default function NutritionScreen() {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const ACCENT = accentFor(ACCENT_COLOR, t);
  const queryClient = useQueryClient();
  const timezone = useAuth((s) => s.user?.timezone) ?? 'UTC';

  /** The day on screen. Null is today; another is picked to add or fix what was eaten then. */
  const [day, setDay] = useState<LocalDate | null>(null);
  const now = todayLocalDate(timezone);

  const { data, error, isPending, refetch } = useQuery(foodQuery(day));
  const pull = usePullRefresh(refetch);

  /**
   * The target is the user's own, never a hardcoded default. /today is already cached
   * from the tab they arrived from, so this costs nothing — and a screen that silently
   * scored someone against 2,000 kcal when they set 2,600 would be quietly lying.
   */
  const today = useQuery({
    queryKey: ['today'],
    queryFn: () => api.get<TodayResponse>('/today'),
  });
  const target = today.data?.nutrition.calorieTarget ?? 2000;

  const remove = useMutation({
    meta: { failed: 'Couldn’t delete that meal' },
    mutationFn: (id: string) => api.delete<void>(`/food/${id}`),
    onSettled: () => void refreshFood(queryClient),
  });

  const usualMeals = useQuery(usualMealsQuery);
  const mealNow = day === null ? mealAt(new Date().getHours()) : null;
  const again = mealsToOffer(usualMeals.data?.items ?? [], mealNow);

  /** One tap adds the meal as it was last time, to the day on screen. */
  const eatAgain = useMutation({
    meta: { failed: 'Couldn’t add that meal' },
    mutationFn: async (usual: UsualMeal) => {
      const meal = mealToLog(usual, mealNow);
      const { entry } = await api.post<{ entry: WireFoodEntry }>('/food', {
        ...meal,
        loggedAt: mealTime(day, meal.mealType, timezone),
      });
      return entry;
    },
    onSuccess: (entry) =>
      showToast({
        message: `${entry.name} added to ${entry.mealType}${day === null ? '' : ` ${dayInWords(day, now)}`}`,
        action: { label: 'Undo', onPress: () => remove.mutate(entry._id) },
      }),
    onSettled: () => void refreshFood(queryClient),
  });

  const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: timezone,
  });

  const header = (
    <ScreenHeader
      title="Food"
      action={<DayChip day={day} timezone={timezone} onChange={setDay} />}
    />
  );
  // The forms open on the day this screen is on.
  const onDay = day === null ? {} : { date: day };

  if (isPending) return <SkeletonScreen header={header} />;

  if (error || !data) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.content}>
          {header}
          <ErrorState
            error={error}
            message="Could not load your meals."
            onRetry={() => void refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const totals = data.daily.totals;
  const percent = (totals.calories / target) * 100;
  const week = weekOf(today.data, (d) => d.calories, totals.calories, day);
  const usual = week ? summarizeWeek(week).usual : null;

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
        {header}

        <View style={styles.ring}>
          <ProgressRing percent={percent} color={ACCENT.base} size={168} strokeWidth={22}>
            <Text variant="title">{Math.round(totals.calories).toLocaleString()}</Text>
            <Text variant="caption" color={t.textMuted}>
              of {target.toLocaleString()} kcal
            </Text>
          </ProgressRing>
        </View>

        <View style={styles.macros}>
          {(
            [
              ['Protein', totals.proteinG],
              ['Carbs', totals.carbsG],
              ['Fat', totals.fatG],
            ] as const
          ).map(([label, grams]) => (
            <View key={label} style={styles.macro}>
              <Text variant="cardTitle">{Math.round(grams)}g</Text>
              <Text variant="caption" color={t.textMuted}>
                {label}
              </Text>
            </View>
          ))}
        </View>

        {/*
          Two ways in, both first-class. The camera is faster when there is a plate in
          front of you; typing is the only option when there is not — a packet with the
          numbers on the back, a coffee, a meal you have logged fifty times.
        */}
        <View style={styles.addActions}>
          <Touchable
            style={styles.addAction}
            onPress={() => router.push({ pathname: '/food/photo', params: onDay })}
            accessibilityRole="button"
            accessibilityLabel="Photograph your meal"
          >
            <Camera size={20} color={t.accent} strokeWidth={1.6} />
            <Text variant="caption">Photograph it</Text>
          </Touchable>

          <Touchable
            style={styles.addAction}
            onPress={() => router.push({ pathname: '/food/new', params: onDay })}
            accessibilityRole="button"
            accessibilityLabel="Add a meal by hand"
          >
            <PenLine size={20} color={t.accent} strokeWidth={1.6} />
            <Text variant="caption">Add by hand</Text>
          </Touchable>
        </View>

        {again.length > 0 ? (
          <View style={styles.again}>
            <Text variant="label" color={t.textMuted}>
              Eat again
            </Text>
            <View style={styles.againMeals}>
              {again.map((meal) => (
                <Chip
                  key={meal.name}
                  icon={<Plus size={13} color={t.textPrimary} strokeWidth={2} />}
                  label={meal.name}
                  disabled={eatAgain.isPending}
                  accessibilityLabel={`Add ${meal.name}, ${Math.round(meal.macros.calories)} kilocalories`}
                  onPress={() => eatAgain.mutate(meal)}
                />
              ))}
            </View>
          </View>
        ) : null}

        {week ? (
          <Card style={styles.week}>
            <View style={styles.weekHeader}>
              <Text variant="label">Last 7 days</Text>
              <Text variant="caption" color={t.textMuted}>
                {usual != null
                  ? `Usually ${Math.round(usual).toLocaleString()} kcal`
                  : `Target ${target.toLocaleString()} kcal`}
              </Text>
            </View>
            <WeekStrip
              days={week}
              target={target}
              highlightMet={false}
              color={ACCENT.base}
              format={(kcal) => Math.round(kcal).toLocaleString()}
              describe={(kcal) => `${Math.round(kcal)} kilocalories`}
              shown={day}
              onSelect={(picked) => setDay(picked === now ? null : picked)}
            />
          </Card>
        ) : null}

        {data.items.length === 0 ? (
          <EmptyState
            icon={<UtensilsCrossed size={26} color={t.onAccent} strokeWidth={1.6} />}
            title={day === null ? 'Nothing logged yet' : `Nothing logged ${dayInWords(day, now)}`}
            body={
              day === null
                ? "Photograph your plate and we'll estimate what's in it — or type a meal in yourself."
                : 'Add what you ate, and it counts for that day.'
            }
            actionLabel="Add a meal"
            onAction={() => router.push({ pathname: '/food/new', params: onDay })}
          />
        ) : (
          MEALS.map((meal) => {
            const entries = data.items.filter((i) => i.mealType === meal);
            if (entries.length === 0) return null;

            const kcal = entries.reduce((acc, e) => acc + e.macros.calories, 0);

            return (
              <View key={meal} style={styles.mealGroup}>
                <SectionHeader
                  title={mealLabel(meal)}
                  action={`${Math.round(kcal)} kcal`}
                />

                <Card padded={false}>
                  {entries.map((entry, index) => (
                    <View
                      key={entry._id}
                      style={[styles.entryRow, index > 0 && styles.divider]}
                    >
                      <Touchable
                        style={styles.entry}
                        haptic={false}
                        onPress={() =>
                          router.push({ pathname: '/food/edit', params: { id: entry._id, ...onDay } })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`${entry.name}, ${Math.round(entry.macros.calories)} kilocalories`}
                        accessibilityHint="Opens it to edit"
                      >
                        <View style={styles.entryTitle}>
                          <Text variant="bodyMedium" numberOfLines={1}>
                            {entry.name}
                          </Text>

                          {/* Estimated, not measured — and it says so, for good. */}
                          {entry.source === 'inferred' ? (
                            <View
                              style={[styles.estimated, { backgroundColor: ACCENT.wash }]}
                            >
                              <Camera size={11} color={ACCENT.text} strokeWidth={2} />
                              <Text variant="caption" color={ACCENT.text}>
                                estimated
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        <Text variant="caption" color={t.textMuted}>
                          {Math.round(entry.macros.calories)} kcal ·{' '}
                          {Math.round(entry.macros.proteinG)}p ·{' '}
                          {Math.round(entry.macros.carbsG)}c ·{' '}
                          {Math.round(entry.macros.fatG)}f
                          {isStandIn(new Date(entry.loggedAt), timezone)
                            ? null
                            : `  ·  ${time.format(new Date(entry.loggedAt))}`}
                        </Text>
                      </Touchable>

                      <Touchable
                        onPress={() => remove.mutate(entry._id)}
                        style={styles.delete}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${entry.name}`}
                      >
                        <Trash2 size={16} color={t.textFaint} strokeWidth={1.7} />
                      </Touchable>
                    </View>
                  ))}
                </Card>
              </View>
            );
          })
        )}

        {data.items.some((i) => i.source === 'inferred') ? (
          <View style={styles.footnote}>
            <Sparkles size={13} color={t.textFaint} strokeWidth={1.8} />
            <Text variant="caption" color={t.textFaint} style={{ flex: 1 }}>
              Estimated meals came from a photo. Portion size is the least certain part —
              tap an entry to correct it.
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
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
    ring: { alignItems: 'center', marginBottom: spacing.lg },
    week: { marginBottom: spacing.xl, gap: spacing.base },
    weekHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
    },
    divider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.border,
    },
    macros: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      marginBottom: spacing.xl,
    },
    macro: { alignItems: 'center' },
    addActions: {
      flexDirection: 'row',
      gap: spacing.md,
      marginBottom: spacing.lg,
    },
    addAction: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      minHeight: 64,
      borderRadius: radius.md,
      backgroundColor: t.surfaceRaised,
      borderWidth: 1,
      borderColor: t.border,
    },
    again: { gap: spacing.md, marginBottom: spacing.xl },
    againMeals: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    mealGroup: { marginBottom: spacing.xl },
    entryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingRight: spacing.sm,
    },
    // The padding is inside, so the whole height of the row opens the meal.
    entry: { flex: 1, paddingVertical: spacing.md, paddingLeft: spacing.lg },
    entryTitle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: 2,
    },
    // Fill comes from ACCENT, a runtime value — applied inline at the call site.
    estimated: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
      borderRadius: radius.full,
    },
    delete: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    footnote: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      marginTop: spacing.base,
    },
  });
