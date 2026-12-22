import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { errorLine } from '../api/errorCopy.js';
import type { WireCategory } from '../api/types.js';
import { Button, Chip, Input, Text } from '../components/primitives.js';
import { spacing } from '../theme/theme.js';
import { useTheme } from '../theme/ThemeProvider.js';
import { quickCategories } from './quickCategories.js';

export const CATEGORIES_KEY = ['expense-categories'] as const;

/** Drawn from the habit accent palette so a custom category never looks bolted on. */
const CUSTOM_COLORS = ['#A98DA9', '#7DA095', '#8A9AA9', '#B0917D', '#7D8FA9', '#B08A8A'] as const;

interface CategoryPickerProps {
  items: WireCategory[];
  /** Most used first. */
  usualIds: readonly string[];
  value: string | null;
  onChange: (id: string) => void;
  /** Offer to make a new category, under More. */
  allowNew?: boolean;
}

/** The three likeliest categories, and the rest behind "More". */
export function CategoryPicker({ items, usualIds, value, onChange, allowNew = false }: CategoryPickerProps) {
  const t = useTheme();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');

  function choose(id: string): void {
    onChange(id);
    setOpen(false);
    setNaming(false);
    setName('');
  }

  // Made and chosen in one motion, with a colour picked for the user: nobody naming a
  // category wants to go and find it, or choose its colour, afterwards.
  const create = useMutation({
    meta: { reportsOwnError: true },
    mutationFn: () =>
      api.post<{ category: WireCategory }>('/expense-categories', {
        name: name.trim(),
        icon: 'circle-dashed',
        color: CUSTOM_COLORS[items.length % CUSTOM_COLORS.length]!,
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: CATEGORIES_KEY });
      choose(result.category._id);
    },
  });

  // The server lists the app's own categories first, then the user's.
  const shown = open ? items : quickCategories(items, usualIds, value);

  return (
    <View style={styles.wrap}>
      <View style={styles.pills}>
        {shown.map((category) => (
          <Chip
            style={styles.pill}
            key={category._id}
            label={category.name}
            accent={category.color}
            selected={value === category._id}
            accessibilityLabel={`Category ${category.name}`}
            onPress={() => choose(category._id)}
          />
        ))}
        {open && allowNew ? (
          <Chip
            style={styles.pill}
            label="+ New"
            accent={t.textMuted}
            selected={naming}
            accessibilityLabel="Make a new category"
            onPress={() => setNaming((on) => !on)}
          />
        ) : null}
        <Chip
          style={styles.pill}
          label={open ? 'Fewer' : 'More'}
          accent={t.textMuted}
          accessibilityLabel={open ? 'Show fewer categories' : 'Show all categories'}
          onPress={() => {
            setOpen((on) => !on);
            setNaming(false);
          }}
        />
      </View>

      {open && naming ? (
        <View style={styles.newRow}>
          <View style={styles.newName}>
            <Input
              value={name}
              onChangeText={setName}
              placeholder="New category name"
              accessibilityLabel="New category name"
              autoFocus
              maxLength={40}
              returnKeyType="done"
              onSubmitEditing={() => {
                if (name.trim() !== '' && !create.isPending) create.mutate();
              }}
            />
          </View>
          <Button
            label="Add"
            fullWidth={false}
            loading={create.isPending}
            disabled={name.trim() === ''}
            onPress={() => create.mutate()}
          />
        </View>
      ) : null}

      {open && naming && create.error ? (
        <Text variant="caption" color={t.danger} accessibilityLiveRegion="polite">
          {errorLine(create.error, 'Couldn’t create that category')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  // Tighter than a chip elsewhere, so three and "More" sit on one line.
  pill: { paddingHorizontal: spacing.md },
  newRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  newName: { flex: 1 },
});
