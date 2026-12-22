import { StyleSheet, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { MIN_TAP_TARGET, radius, spacing, type Theme } from '../theme/theme.js';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider.js';
import { clockParts, stepClock, type ClockPart } from './clock.js';
import { Text, Touchable } from './primitives.js';

const LABELS: Record<ClockPart, string> = { hour: 'Hour', minute: 'Minute', period: 'AM or PM' };

/** A time of day, "HH:mm", set with an arrow above and below each part. */
export function ClockField({ value, onChange }: { value: string; onChange: (hhmm: string) => void }) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const parts = clockParts(value);

  // VoiceOver users get increment and decrement actions on the tile itself.
  const column = (part: ClockPart) => (
    <View style={styles.column}>
      <Touchable
        accessibilityRole="button"
        accessibilityLabel={`${LABELS[part]} up`}
        haptic={false}
        onPress={() => onChange(stepClock(value, part, 1))}
        style={styles.arrow}
      >
        <ChevronUp size={20} color={t.textMuted} />
      </Touchable>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={LABELS[part]}
        accessibilityValue={{ text: parts[part] }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) =>
          onChange(stepClock(value, part, event.nativeEvent.actionName === 'decrement' ? -1 : 1))
        }
        style={styles.tile}
      >
        <Text variant="heading" color={t.onAccent}>
          {parts[part]}
        </Text>
      </View>
      <Touchable
        accessibilityRole="button"
        accessibilityLabel={`${LABELS[part]} down`}
        haptic={false}
        onPress={() => onChange(stepClock(value, part, -1))}
        style={styles.arrow}
      >
        <ChevronDown size={20} color={t.textMuted} />
      </Touchable>
    </View>
  );

  return (
    <View style={styles.clock}>
      {column('hour')}
      <Text variant="heading" color={t.textFaint}>
        :
      </Text>
      {column('minute')}
      {column('period')}
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    clock: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    column: { alignItems: 'center' },
    arrow: { width: MIN_TAP_TARGET, height: 32, alignItems: 'center', justifyContent: 'center' },
    tile: {
      minWidth: MIN_TAP_TARGET,
      minHeight: MIN_TAP_TARGET,
      paddingHorizontal: spacing.md,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.accent,
    },
  });
