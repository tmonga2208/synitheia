import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import type { ListResponse, WireHabit } from '../../src/api/types.js';
import { api } from '../../src/api/client.js';
import { ErrorState } from '../../src/components/primitives.js';
import { ScreenHeader } from '../../src/components/ScreenHeader.js';
import { SkeletonScreen } from '../../src/components/Skeleton.js';
import { HabitForm } from '../../src/habits/HabitForm.js';
import { screen } from '../../src/theme/theme.js';
import { useTheme } from '../../src/theme/ThemeProvider.js';

/** `/habit/edit?id=…`. Opened from the habit's own page, which has already loaded it. */
export default function EditHabit() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();

  const habits = useQuery({
    queryKey: ['habits'],
    queryFn: () => api.get<ListResponse<WireHabit>>('/habits'),
  });
  const habit = habits.data?.items.find((h) => h._id === id);

  if (habit) return <HabitForm habit={habit} />;
  if (habits.isPending) return <SkeletonScreen header={<ScreenHeader title="Edit habit" />} />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top']}>
      <View style={{ paddingHorizontal: screen.gutter, paddingTop: screen.top }}>
        <ScreenHeader title="Edit habit" />
        <ErrorState
          error={habits.error}
          message="This habit no longer exists."
          onRetry={() => void habits.refetch()}
        />
      </View>
    </SafeAreaView>
  );
}
