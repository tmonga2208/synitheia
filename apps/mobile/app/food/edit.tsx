import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { isLocalDate } from '@synitheia/shared';
import { ErrorState } from '../../src/components/primitives.js';
import { ScreenHeader } from '../../src/components/ScreenHeader.js';
import { SkeletonScreen } from '../../src/components/Skeleton.js';
import { MealForm } from '../../src/food/MealForm.js';
import { foodQuery } from '../../src/food/food.js';
import { useOpened } from '../../src/forms/useOpened.js';
import { screen } from '../../src/theme/theme.js';
import { useTheme } from '../../src/theme/ThemeProvider.js';

/** `/food/edit?id=…&date=…`. Opened from the day's list, which has already loaded it. */
export default function EditFood() {
  const t = useTheme();
  const { id, date } = useLocalSearchParams<{ id: string; date?: string }>();

  const meals = useQuery(foodQuery(date && isLocalDate(date) ? date : null));
  const entry = useOpened(meals.data?.items.find((m) => m._id === id));

  if (entry) return <MealForm entry={entry} />;
  if (meals.isPending) return <SkeletonScreen header={<ScreenHeader title="Edit meal" />} />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top']}>
      <View style={{ paddingHorizontal: screen.gutter, paddingTop: screen.top }}>
        <ScreenHeader title="Edit meal" />
        <ErrorState
          error={meals.error}
          message="This meal is no longer here."
          onRetry={() => void meals.refetch()}
        />
      </View>
    </SafeAreaView>
  );
}
