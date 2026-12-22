import { StyleSheet, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { MIN_TAP_TARGET, radius, spacing, type Theme } from '../theme/theme.js';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider.js';
import { Text, Touchable } from './primitives.js';

interface StepFieldProps {
  /** What is being counted, for a screen reader: "servings", "goal". */
  name: string;
  /** The amount in words: "2 servings". */
  text: string;
  canLower: boolean;
  canRaise: boolean;
  onStep: (delta: 1 | -1) => void;
}

/** An amount on the left, with a minus and a plus on the right. */
export function StepField({ name, text, canLower, canRaise, onStep }: StepFieldProps) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);

  return (
    <View style={styles.row}>
      <Text variant="bodyMedium" style={styles.text}>
        {text}
      </Text>
      <Touchable
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${name}`}
        accessibilityState={{ disabled: !canLower }}
        disabled={!canLower}
        onPress={() => onStep(-1)}
        style={[styles.button, !canLower && styles.off]}
      >
        <Minus size={18} color={t.textPrimary} strokeWidth={2} />
      </Touchable>
      <Touchable
        accessibilityRole="button"
        accessibilityLabel={`Increase ${name}`}
        accessibilityState={{ disabled: !canRaise }}
        disabled={!canRaise}
        onPress={() => onStep(1)}
        style={[styles.button, !canRaise && styles.off]}
      >
        <Plus size={18} color={t.textPrimary} strokeWidth={2} />
      </Touchable>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    text: { flex: 1 },
    button: {
      width: MIN_TAP_TARGET,
      height: MIN_TAP_TARGET,
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    off: { opacity: 0.4 },
  });
