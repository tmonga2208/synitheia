import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { spacing, type Theme } from '../theme/theme.js';
import { useThemedStyles } from '../theme/ThemeProvider.js';
import { Chip } from './primitives.js';

/**
 * The row of small extras at the foot of every form: what is seldom needed, one tap away
 * instead of on screen. Ruled off from the choices above, which every entry does need.
 */
export function Extras({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return <View style={styles.row}>{children}</View>;
}

interface ExtraProps {
  label: string;
  accessibilityLabel: string;
  /** Open, or set to something other than the usual. */
  selected: boolean;
  onPress: () => void;
}

/** One extra. Tighter than a chip elsewhere, so they share a line. */
export function Extra(props: ExtraProps) {
  return <Chip {...props} style={extraChip} />;
}

const extraChip = { paddingHorizontal: spacing.md };

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      paddingTop: spacing.base,
      borderTopWidth: 1,
      borderTopColor: t.border,
    },
  });
