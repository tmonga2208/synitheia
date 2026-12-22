import { useState } from 'react';
import {
  Alert,
  Keyboard,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Trash2 } from 'lucide-react-native';
import { formatClockTime, type ReminderKind } from '@synitheia/shared';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Input,
  Text,
  Touchable,
} from '../src/components/primitives.js';
import { SkeletonScreen } from '../src/components/Skeleton.js';
import { api } from '../src/api/client.js';
import { describeError, errorLine } from '../src/api/errorCopy.js';
import type { ListResponse, WireReminder } from '../src/api/types.js';
import {
  accessCopy,
  askForNotifications,
  type NotificationAccess,
} from '../src/reminders/permission.js';
import { reminderChanges, type ReminderFields } from '../src/reminders/reminderEdit.js';
import { requestReminderRefresh } from '../src/reminders/schedule.js';
import { useNotificationAccess } from '../src/reminders/useNotificationAccess.js';
import { usePullRefresh } from '../src/feedback/pullRefresh.js';
import { ClockField } from '../src/components/ClockField.js';
import { Extra, Extras } from '../src/components/Extras.js';
import { FormSheet, SheetModal } from '../src/components/FormSheet.js';
import { WeekdayPicker } from '../src/components/WeekdayPicker.js';
import { repeatLabel } from '../src/components/weekdays.js';
import { HeaderAdd, ScreenHeader } from '../src/components/ScreenHeader.js';
import { MIN_TAP_TARGET, radius, screen, spacing } from '../src/theme/theme.js';
import { useTheme, useThemedStyles } from '../src/theme/ThemeProvider.js';
import type { Theme } from '../src/theme/theme.js';

const REMINDERS_KEY = ['reminders'] as const;

const KINDS: readonly ReminderKind[] = ['habit', 'water', 'food', 'expense', 'custom'];

/*
 * Reminders fire on the device, so they arrive on a plane or with the backend down. They
 * are not scheduled here: every change goes through the API, and every successful write
 * re-plans all of them (src/reminders), worded from how the day is going.
 */

function describe(reminder: WireReminder): string {
  if (reminder.repeat === 'interval') {
    const interval = reminder.intervalMinutes == null ? 'Interval' : `Every ${reminder.intervalMinutes}m`;
    const window =
      reminder.windowStart != null && reminder.windowEnd != null
        ? `${formatClockTime(reminder.windowStart)}–${formatClockTime(reminder.windowEnd)}`
        : 'All day';
    return `${interval} · ${window}`;
  }

  return `${reminder.time ? formatClockTime(reminder.time) : 'Time unavailable'} · ${repeatLabel(reminder.weekdays)}`;
}

export default function Reminders() {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const queryClient = useQueryClient();
  /** The reminder in the form; none is a new one. Kept while the form fades out, so it holds still. */
  const [form, setForm] = useState<{ open: boolean; reminder?: WireReminder }>({ open: false });
  const compose = () => setForm({ open: true });
  const [access, setAccess] = useNotificationAccess();

  /**
   * Ask, or send to Settings once asking no longer works. Allowed now means the reminders
   * can be put on the phone, so they are re-planned straight away.
   */
  function unblock(action: 'ask' | 'settings') {
    if (action === 'settings') {
      void Linking.openSettings();
      return;
    }
    void askForNotifications()
      .then((next: NotificationAccess) => {
        setAccess(next);
        if (next === 'granted') requestReminderRefresh();
      })
      .catch(() => undefined);
  }

  const query = useQuery({
    queryKey: REMINDERS_KEY,
    queryFn: () => api.get<ListResponse<WireReminder>>('/reminders'),
  });
  const pull = usePullRefresh(query.refetch);

  const toggle = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: ({ reminder, enabled }: { reminder: WireReminder; enabled: boolean }) =>
      api.patch<{ reminder: WireReminder }>(`/reminders/${reminder._id}`, { enabled }),

    onMutate: async ({ reminder, enabled }) => {
      await queryClient.cancelQueries({ queryKey: REMINDERS_KEY });
      const previous = queryClient.getQueryData<ListResponse<WireReminder>>(REMINDERS_KEY);

      queryClient.setQueryData<ListResponse<WireReminder>>(REMINDERS_KEY, (current) =>
        current
          ? {
              items: current.items.map((r) =>
                r._id === reminder._id ? { ...r, enabled } : r,
              ),
            }
          : current,
      );

      return { previous };
    },

    // No scheduling here: the reminders are re-planned after the server accepts the
    // change, so a reminder never fires for a state the server rejected.

    onError: (error: unknown, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(REMINDERS_KEY, context.previous);
      Alert.alert('Couldn’t update this reminder', describeError(error).message);
    },

    onSettled: () => queryClient.invalidateQueries({ queryKey: REMINDERS_KEY }),
  });

  const remove = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: (reminder: WireReminder) => api.delete<void>(`/reminders/${reminder._id}`),

    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: REMINDERS_KEY });
    },

    onError: (error: unknown) => {
      Alert.alert('Couldn’t delete this reminder', describeError(error).message);
    },
  });

  const save = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: async (fields: ReminderFields) => {
      if (!form.reminder) {
        await api.post<unknown>('/reminders', {
          ...fields,
          label: fields.label.trim(),
          repeat: 'daily',
          enabled: true,
        });
        return;
      }
      const changes = reminderChanges(form.reminder, fields);
      if (Object.keys(changes).length > 0) {
        await api.patch<unknown>(`/reminders/${form.reminder._id}`, changes);
      }
    },

    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: REMINDERS_KEY });
      closeForm();
      // The moment someone sets a reminder is the moment to ask if it may reach them.
      if (!form.reminder) unblock('ask');
    },
  });

  function closeForm() {
    setForm((current) => ({ ...current, open: false }));
    // Otherwise the last failure would greet the next reminder opened.
    save.reset();
  }

  function confirmDelete(reminder: WireReminder) {
    Alert.alert(`Delete “${reminder.label}”?`, 'This reminder will stop firing on this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(reminder) },
    ]);
  }

  const header = (
    <ScreenHeader
      overline="On this device"
      title="Reminders"
      action={<HeaderAdd label="Add a reminder" onPress={compose} />}
    />
  );

  if (query.isPending) return <SkeletonScreen header={header} />;

  if (query.error) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <View style={styles.content}>
          {header}
          <ErrorState
            error={query.error}
            message="We could not load your reminders."
            onRetry={() => void query.refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const reminders = query.data?.items ?? [];
  // Only worth saying once there is a reminder that would have arrived.
  const blocked = access && reminders.some((r) => r.enabled) ? accessCopy(access) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={pull.onRefresh}
            tintColor={t.accent}
          />
        }
      >
        {header}

        {blocked ? (
          <Card style={styles.blocked} accessibilityLiveRegion="polite">
            <Text variant="cardTitle">{blocked.title}</Text>
            <Text variant="body" color={t.textMuted}>
              {blocked.body}
            </Text>
            <Button
              label={blocked.actionLabel}
              variant="secondary"
              onPress={() => unblock(blocked.action)}
              style={styles.blockedAction}
            />
          </Card>
        ) : null}

        {reminders.length === 0 ? (
          <EmptyState
            icon={<Bell size={30} color={t.onAccent} strokeWidth={1.5} />}
            title="No reminders yet"
            body="Pick a time, and Synítheia reminds you with how your day is going: water so far, habits still to do. They arrive even when you're offline."
            actionLabel="+ Add a reminder"
            onAction={compose}
          />
        ) : (
          <View style={styles.list}>
            {reminders.map((reminder) => (
              <Card key={reminder._id} style={styles.reminder}>
                <Touchable
                  style={styles.reminderCopy}
                  haptic={false}
                  onPress={() => setForm({ open: true, reminder })}
                  accessibilityRole="button"
                  accessibilityLabel={`${reminder.label}, ${describe(reminder)}`}
                  accessibilityHint="Opens it to edit"
                >
                  <Text variant="cardTitle" numberOfLines={1}>
                    {reminder.label}
                  </Text>
                  <Text variant="caption" color={t.textFaint}>
                    {describe(reminder)}
                  </Text>
                </Touchable>

                <Switch
                  value={reminder.enabled}
                  onValueChange={(enabled) => toggle.mutate({ reminder, enabled })}
                  accessibilityLabel={`${reminder.label} enabled`}
                  trackColor={{ false: t.border, true: t.accent }}
                  thumbColor={t.onAccent}
                  ios_backgroundColor={t.border}
                />

                <Touchable
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${reminder.label}`}
                  haptic={false}
                  onPress={() => confirmDelete(reminder)}
                  style={styles.iconButton}
                >
                  <Trash2 size={18} color={t.textFaint} strokeWidth={1.6} />
                </Touchable>
              </Card>
            ))}

            <Text variant="caption" color={t.textFaint} center>
              Tap a reminder to change it.
            </Text>
          </View>
        )}
      </ScrollView>

      <SheetModal visible={form.open} onClose={closeForm}>
        <ReminderForm
          reminder={form.reminder}
          saving={save.isPending}
          error={save.error ? errorLine(save.error, 'Couldn’t save this reminder') : null}
          onClose={closeForm}
          onSubmit={(fields) => save.mutate(fields)}
        />
      </SheetModal>
    </SafeAreaView>
  );
}

/** A reminder, new or being changed. */
function ReminderForm({
  reminder,
  saving,
  error,
  onClose,
  onSubmit,
}: {
  reminder?: WireReminder;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (fields: ReminderFields) => void;
}) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [label, setLabel] = useState(reminder?.label ?? '');
  const [kind, setKind] = useState<ReminderKind>(reminder?.kind ?? 'custom');
  const [time, setTime] = useState(reminder?.time ?? '19:30');
  const [weekdays, setWeekdays] = useState<number[]>(reminder?.weekdays ?? []);
  const [daysOpen, setDaysOpen] = useState(false);
  const throughTheDay = reminder?.repeat === 'interval';

  return (
    <FormSheet
      title={reminder ? 'Edit reminder' : 'New reminder'}
      onClose={onClose}
      error={error}
      submitLabel={reminder ? 'Save' : 'Add reminder'}
      submitting={saving}
      disabled={label.trim() === ''}
      onSubmit={() => onSubmit({ label, kind, time, weekdays })}
    >
      <Input
        value={label}
        onChangeText={setLabel}
        placeholder="Remind me to…"
        accessibilityLabel="What to remind you about"
        autoFocus={!reminder}
        maxLength={80}
        returnKeyType="done"
      />

      {throughTheDay ? (
        <Text variant="body" color={t.textMuted}>
          {describe(reminder)}
        </Text>
      ) : (
        <ClockField value={time} onChange={setTime} />
      )}

      <View style={styles.pills}>
        {KINDS.map((value) => (
          <Chip
            key={value}
            style={styles.pill}
            label={value.charAt(0).toUpperCase() + value.slice(1)}
            selected={kind === value}
            accessibilityLabel={`Reminder kind ${value}`}
            onPress={() => setKind(value)}
          />
        ))}
      </View>

      {throughTheDay ? null : (
        <Extras>
          <Extra
            label={repeatLabel(weekdays)}
            selected={daysOpen || weekdays.length > 0}
            accessibilityLabel={`Repeats: ${repeatLabel(weekdays)}. Tap to change.`}
            onPress={() => {
              Keyboard.dismiss();
              setDaysOpen((open) => !open);
            }}
          />
        </Extras>
      )}

      {daysOpen ? (
        <WeekdayPicker
          selected={weekdays}
          onPress={(day) =>
            setWeekdays((now) => (now.includes(day) ? now.filter((d) => d !== day) : [...now, day]))
          }
        />
      ) : null}
    </FormSheet>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.bg },
    content: {
      paddingHorizontal: screen.gutter,
      paddingTop: screen.top,
      paddingBottom: spacing.xl,
    },
    list: { gap: spacing.md },
    blocked: { gap: spacing.sm, marginBottom: spacing.base },
    blockedAction: { marginTop: spacing.sm, alignSelf: 'flex-start' },
    reminder: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    // As tall as the card's other controls, so the whole of it opens the reminder.
    reminderCopy: {
      flex: 1,
      gap: spacing.xs,
      minHeight: MIN_TAP_TARGET,
      justifyContent: 'center',
    },
    iconButton: {
      width: MIN_TAP_TARGET,
      height: MIN_TAP_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
    },
    pills: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    // Tighter than a chip elsewhere, so the five kinds share a line.
    pill: { paddingHorizontal: spacing.md },
  });
