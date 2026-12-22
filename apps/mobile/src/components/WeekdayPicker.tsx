import { StyleSheet, View } from 'react-native';
import { MIN_TAP_TARGET, radius, spacing, type Theme } from '../theme/theme.js';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider.js';
import { Text, Touchable } from './primitives.js';
import { WEEKDAYS } from './weekdays.js';

interface WeekdayPickerProps {
  selected: readonly number[];
  onPress: (day: number) => void;
}

/** The seven days on one line, a letter each. */
export function WeekdayPicker({ selected, onPress }: WeekdayPickerProps) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);

  return (
    <View style={styles.row}>
      {WEEKDAYS.map((name, day) => {
        const on = selected.includes(day);
        return (
          <Touchable
            key={name}
            accessibilityRole="button"
            accessibilityLabel={name}
            accessibilityState={{ selected: on }}
            onPress={() => onPress(day)}
            style={[styles.day, on && styles.on]}
          >
            <Text variant="caption" color={on ? t.onAccent : t.textPrimary}>
              {name[0]}
            </Text>
          </Touchable>
        );
      })}
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.xs },
    day: {
      flex: 1,
      maxWidth: MIN_TAP_TARGET,
      height: MIN_TAP_TARGET,
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    on: { backgroundColor: t.accent, borderColor: t.accent },
  });
