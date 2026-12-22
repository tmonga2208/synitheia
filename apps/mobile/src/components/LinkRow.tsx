import { StyleSheet, View } from 'react-native';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { accentFor, radius, spacing, type Theme } from '../theme/theme.js';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider.js';
import { Text, Touchable } from './primitives.js';

interface LinkRowProps {
  icon: LucideIcon;
  /** The row's own accent, one of the muted ones the trackers use. */
  color: string;
  title: string;
  detail: string;
  accessibilityLabel: string;
  onPress: () => void;
}

/** A quiet row that leads somewhere: an icon, a line, and what is behind it. */
export function LinkRow({
  icon: Icon,
  color,
  title,
  detail,
  accessibilityLabel,
  onPress,
}: LinkRowProps) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const accent = accentFor(color, t);

  return (
    <Touchable
      style={styles.row}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <View style={[styles.icon, { backgroundColor: accent.wash }]}>
        <Icon size={16} color={accent.text} strokeWidth={1.8} />
      </View>

      <View style={{ flex: 1 }}>
        <Text variant="bodyMedium">{title}</Text>
        <Text variant="caption" color={t.textMuted}>
          {detail}
        </Text>
      </View>

      <ChevronRight size={18} color={t.textFaint} strokeWidth={1.8} />
    </Touchable>
  );
}

/**
 * Quiet rows rather than bordered cards: on Expenses they sit below the month's picture
 * and must not compete with it.
 */
const makeStyles = (t: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: 44,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
      backgroundColor: t.surface,
    },
    icon: {
      width: 30,
      height: 30,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
