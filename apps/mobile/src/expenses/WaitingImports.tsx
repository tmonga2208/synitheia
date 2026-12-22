import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { FileClock } from 'lucide-react-native';
import { LinkRow } from '../components/LinkRow.js';
import { useAuth } from '../store/auth.js';
import { spacing } from '../theme/theme.js';
import { waitingImports, waitingQuery } from './waiting.js';

const ACCENT_COLOR = '#7D927D';
/** Enough to find the last one; more would push the month off the screen. */
const SHOWN = 3;

/** The way back to an import whose review was left halfway. Nothing at all without one. */
export function WaitingImports() {
  const timezone = useAuth((s) => s.user?.timezone) ?? 'UTC';
  const { data } = useQuery(waitingQuery);
  const waiting = waitingImports(data?.items ?? [], timezone).slice(0, SHOWN);

  if (waiting.length === 0) return null;

  return (
    <View style={styles.list}>
      {waiting.map(({ id, title, detail }) => (
        <LinkRow
          key={id}
          icon={FileClock}
          color={ACCENT_COLOR}
          title={title}
          detail={detail}
          accessibilityLabel={`${title}. ${detail}. Finish it.`}
          onPress={() => router.push({ pathname: '/expenses/review', params: { id } })}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm, marginTop: spacing.base, marginBottom: spacing.base },
});
