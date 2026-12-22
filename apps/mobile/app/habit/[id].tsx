import { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { goBackOrHome } from '../../src/navigation/goBackOrHome.js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Flame, Pencil, Trophy, Zap } from 'lucide-react-native';
import {
  formatClockTime,
  formatHabitProgress,
  formatHabitTarget,
  measureOf,
  todayLocalDate,
  type LocalDate,
  type TodayResponse,
} from '@synitheia/shared';
import {
  Card,
  Chip,
  ErrorState,
  Text,
  Touchable,
} from '../../src/components/primitives.js';
import { SkeletonScreen } from '../../src/components/Skeleton.js';
import { ProgressRing } from '../../src/components/ProgressRing.js';
import type { TodayHabit } from '../../src/components/HabitCard.js';
import { iconFor } from '../../src/components/IconPicker.js';
import { habitOn } from '../../src/habits/dayLog.js';
import { LogAmountSheet } from '../../src/habits/LogAmountSheet.js';
import { RecentDays } from '../../src/habits/RecentDays.js';
import { useHabitLog } from '../../src/habits/useHabitLog.js';
import { api } from '../../src/api/client.js';
import { useAuth } from '../../src/store/auth.js';
import { describeError } from '../../src/api/errorCopy.js';
import type { HabitHistory, ListResponse, WireHabit } from '../../src/api/types.js';
import { HeaderButton, ScreenHeader } from '../../src/components/ScreenHeader.js';
import { dayName } from '../../src/today/pastDay.js';
import { MIN_TAP_TARGET, radius, screen, spacing } from '../../src/theme/theme.js';
import { useTheme, useThemedStyles } from '../../src/theme/ThemeProvider.js';
import { accentFor, type Theme } from '../../src/theme/theme.js';

const HABITS_KEY = ['habits'] as const;
const TODAY_KEY = ['today'] as const;

export default function HabitDetail() {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const queryClient = useQueryClient();
  const timezone = useAuth((s) => s.user?.timezone) ?? 'UTC';

  const habitsQuery = useQuery({
    queryKey: HABITS_KEY,
    queryFn: () => api.get<ListResponse<WireHabit>>('/habits'),
  });

  const todayQuery = useQuery({
    queryKey: TODAY_KEY,
    queryFn: () => api.get<TodayResponse>('/today'),
  });

  const historyQuery = useQuery({
    queryKey: ['habit-history', id],
    queryFn: () => api.get<HabitHistory>(`/habits/${id}/history?days=30`),
  });

  const { setCount } = useHabitLog();
  /**
   * The day whose amount is being changed, for a habit that is not a plain tick. Kept as it
   * was when tapped: the sheet starts over when it is given another, and a reload behind it
   * would throw away what is being typed.
   */
  const [changing, setChanging] = useState<{ day: LocalDate; then: TodayHabit } | null>(null);
  const today = todayQuery.data?.localDate ?? todayLocalDate(timezone);

  const habit = useMemo(
    () => habitsQuery.data?.items.find((h) => h._id === id),
    [habitsQuery.data, id],
  );

  const progress = useMemo(
    () => todayQuery.data?.habits.find((h) => h.id === id),
    [todayQuery.data, id],
  );

  /**
   * Archive, not delete. The server soft-archives, because a habit's logs ARE the
   * user's history and deleting the habit must not erase the fact that they meditated
   * every morning for six weeks.
   */
  const archive = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: () => api.delete<void>(`/habits/${id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: HABITS_KEY });
      void queryClient.invalidateQueries({ queryKey: TODAY_KEY });
      goBackOrHome(router);
    },
    onError: (error: unknown) => {
      Alert.alert('Couldn’t archive this habit', describeError(error).message);
    },
  });

  function confirmArchive() {
    if (!habit) return;

    Alert.alert(
      `Archive ${habit.name}?`,
      'It leaves your daily list. Your logs and streaks are kept — nothing is deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Archive',
          style: 'destructive',
          onPress: () => archive.mutate(),
        },
      ],
    );
  }

  if (habitsQuery.isPending) return <SkeletonScreen header={<ScreenHeader />} />;

  if (habitsQuery.error || !habit) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.content}>
          <ScreenHeader />
          <ErrorState
            error={habitsQuery.error}
            message="This habit no longer exists."
            onRetry={() => void habitsQuery.refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  /** A tick goes on or off; anything measured asks how much. */
  function changeDay(day: LocalDate) {
    if (!habit) return;
    const then = habitOn(habit, history?.logs.find((l) => l.localDate === day)?.count ?? 0);
    if (measureOf(habit) === 'check') setCount(then, then.todayComplete ? 0 : 1, day);
    else setChanging({ day, then });
  }

  const accent = accentFor(habit.color, t);
  const { Icon } = iconFor(habit.icon);

  const todayCount = progress?.todayCount ?? 0;

  /**
   * Today's completion, not an all-time rate.
   *
   * The API exposes no per-habit log history, and deriving a "completion rate" from the
   * streak (streak ÷ days since created) would quietly slander the user: a habit kept
   * five days out of seven has a streak of one and would render as 14%. Showing the one
   * number we can actually stand behind — and saying which number it is — beats showing
   * a confident wrong one.
   */
  const history = historyQuery.data;

  /**
   * The 30-day success rate, scored only against the periods the habit actually existed
   * for — a habit created last Tuesday is not judged on the whole month. Falls back to
   * today's progress while the history loads, rather than flashing a misleading 0%.
   */
  const percent = history
    ? Math.round(history.completionRate * 100)
    : habit.targetCount > 0
      ? Math.min(100, (todayCount / habit.targetCount) * 100)
      : 0;

  const period = habit.frequency === 'daily' ? 'Daily' : 'Weekly';
  const goal =
    measureOf(habit) === 'check'
      ? period
      : `${formatHabitTarget(habit)} ${period.toLowerCase()}`;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          overline={habit.category ?? period}
          overlineColor={accent.text}
          title={habit.name}
          subtitle={`Goal: ${goal}`}
          action={
            <View style={styles.actions}>
              <View style={[styles.iconChip, { backgroundColor: accent.wash }]}>
                <Icon size={22} color={accent.text} strokeWidth={1.5} />
              </View>
              <HeaderButton
                label="Edit habit"
                onPress={() => router.push({ pathname: '/habit/edit', params: { id } })}
                icon={<Pencil size={18} color={t.textPrimary} strokeWidth={1.8} />}
              />
            </View>
          }
        />

        <View style={styles.ring}>
          <ProgressRing
            percent={percent}
            color={accent.base}
            size={168}
            strokeWidth={22}
          />
          <Text variant="label" color={t.textFaint} style={styles.ringCaption}>
            {history
              ? `${history.completedPeriods} of ${history.scheduledPeriods} ${
                  habit.frequency === 'daily' ? 'days' : 'weeks'
                }`
              : `Today · ${formatHabitProgress(habit, todayCount) || `${todayCount} of ${habit.targetCount}`}`}
          </Text>
        </View>

        <View style={styles.chips}>
          <Chip
            label={
              habit.currentStreak > 0
                ? `${habit.currentStreak}-day streak`
                : 'No streak yet'
            }
            icon={<Flame size={14} color={accent.text} strokeWidth={2} />}
            accent={accent.base}
            accessibilityRole="text"
            haptic={false}
          />
          <Chip
            label={`Best: ${habit.longestStreak} ${habit.longestStreak === 1 ? 'day' : 'days'}`}
            icon={<Trophy size={14} color={accent.text} strokeWidth={2} />}
            accent={accent.base}
            accessibilityRole="text"
            haptic={false}
          />
        </View>

        {history ? (
          <Card style={styles.recent}>
            <View>
              <Text variant="label">Last 4 weeks</Text>
              <Text variant="caption" color={t.textFaint}>
                Forgot to log one? Tap the day.
              </Text>
            </View>
            <RecentDays
              logs={history.logs}
              today={today}
              color={accent.base}
              onPressDay={changeDay}
            />
          </Card>
        ) : null}

        {habit.reminderTime ? (
          <Card style={styles.reminderCard}>
            <Zap size={18} color={t.textMuted} strokeWidth={1.6} />
            <Text variant="body" color={t.textMuted}>
              {`Gentle reminder at ${formatClockTime(habit.reminderTime)}`}
            </Text>
          </Card>
        ) : null}

        {/* Quiet, at the very end: archiving is rare, and the confirm explains what it keeps. */}
        <Touchable
          style={styles.archiveRow}
          onPress={confirmArchive}
          disabled={archive.isPending}
          haptic={false}
          accessibilityRole="button"
          accessibilityLabel="Archive this habit"
        >
          <Archive size={16} color={t.textMuted} strokeWidth={1.6} />
          <Text variant="body" color={t.textMuted}>
            {archive.isPending ? 'Archiving…' : 'Archive this habit'}
          </Text>
        </Touchable>
      </ScrollView>

      <LogAmountSheet
        habit={changing?.then ?? null}
        day={changing ? dayName(changing.day, today) : undefined}
        onClose={() => setChanging(null)}
        onSave={(then, count) => setCount(then, count, changing?.day)}
      />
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
    actions: { flexDirection: 'row', gap: spacing.sm },
    // The height of the back arrow's target, so the two sit on one line.
    iconChip: {
      width: MIN_TAP_TARGET,
      height: MIN_TAP_TARGET,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ring: { alignItems: 'center', gap: spacing.md },
    ringCaption: { marginTop: spacing.xs },
    recent: { marginTop: spacing.xl, gap: spacing.base },
    chips: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: spacing.md,
      marginTop: spacing.xl,
    },
    reminderCard: {
      marginTop: spacing.xl,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    archiveRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      marginTop: spacing['2xl'],
      paddingVertical: spacing.md,
    },
  });
