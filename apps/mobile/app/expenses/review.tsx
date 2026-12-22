import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ErrorState } from '../../src/components/primitives.js';
import { ScreenHeader } from '../../src/components/ScreenHeader.js';
import { SkeletonScreen } from '../../src/components/Skeleton.js';
import { ReviewImport } from '../../src/expenses/ReviewImport.js';
import { waitingQuery } from '../../src/expenses/waiting.js';
import { useOpened } from '../../src/forms/useOpened.js';
import { goBackOrHome } from '../../src/navigation/goBackOrHome.js';
import { screen } from '../../src/theme/theme.js';
import { useTheme } from '../../src/theme/ThemeProvider.js';

/** `/expenses/review?id=…`: an import left halfway, opened from its row on Expenses. */
export default function FinishImport() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();

  const waiting = useQuery(waitingQuery);
  const ingestion = useOpened(waiting.data?.items.find((i) => i._id === id));

  if (ingestion) {
    return <ReviewImport ingestion={ingestion} onDiscarded={() => goBackOrHome(router)} />;
  }
  if (waiting.isPending) return <SkeletonScreen header={<ScreenHeader title="Review" />} />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top']}>
      <View style={{ paddingHorizontal: screen.gutter, paddingTop: screen.top }}>
        <ScreenHeader title="Review" />
        <ErrorState
          error={waiting.error}
          message="This import is finished, or was kept for its week and is gone."
          onRetry={() => void waiting.refetch()}
        />
      </View>
    </SafeAreaView>
  );
}
