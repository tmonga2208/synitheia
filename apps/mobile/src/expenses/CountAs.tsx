import { StyleSheet, View } from 'react-native';
import { Chip, Text } from '../components/primitives.js';
import { spacing } from '../theme/theme.js';
import { useTheme } from '../theme/ThemeProvider.js';

export const SAVINGS_NOTE = 'Stays in your list, but not in what you spent.';

/** Whether a payment was spent, or put aside: sent to family to keep, or moved to savings. */
export function CountAs({ isSaving, onChange }: { isSaving: boolean; onChange: (isSaving: boolean) => void }) {
  const t = useTheme();

  return (
    <View style={styles.field}>
      <Text variant="label" color={t.textMuted}>
        Count as
      </Text>
      <View style={styles.pills}>
        <Chip
          label="Spending"
          selected={!isSaving}
          accessibilityLabel="Count as spending"
          onPress={() => onChange(false)}
        />
        <Chip
          label="Savings"
          selected={isSaving}
          accessibilityLabel="Count as savings"
          onPress={() => onChange(true)}
        />
      </View>
      {isSaving ? (
        <Text variant="caption" color={t.textMuted}>
          {SAVINGS_NOTE}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
