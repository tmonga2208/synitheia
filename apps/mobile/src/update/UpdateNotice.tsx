import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ArrowDownToLine, X } from 'lucide-react-native';
import { Text, Touchable } from '../components/primitives.js';
import { readFromPhone, saveOnPhone } from '../store/phoneStorage.js';
import { MIN_TAP_TARGET, radius, spacing, type Theme } from '../theme/theme.js';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider.js';
import { getUpdate, useUpdate } from './useUpdate.js';

/** The version whose notice was closed. The next one shows again. */
const CLOSED_KEY = 'synitheia.update-closed';

/** One line on Today when a newer version is out, until it is closed or installed. */
export function UpdateNotice() {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { newer } = useUpdate();
  /** Undefined until it is read, so a closed notice does not flash up first. */
  const [closed, setClosed] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    void readFromPhone(CLOSED_KEY).then(setClosed);
  }, []);

  if (newer === null || closed === undefined || closed === newer) return null;

  return (
    <View style={styles.notice}>
      <Touchable
        style={styles.link}
        onPress={getUpdate}
        accessibilityRole="link"
        accessibilityLabel={`Version ${newer} is out. Get it.`}
      >
        <ArrowDownToLine size={16} color={t.accent} strokeWidth={1.8} />
        <Text variant="bodyMedium" style={{ flex: 1 }}>
          {`Version ${newer} is out`}
        </Text>
        <Text variant="label" color={t.accent}>
          Get it
        </Text>
      </Touchable>

      <Touchable
        style={styles.close}
        haptic={false}
        onPress={() => {
          setClosed(newer);
          void saveOnPhone(CLOSED_KEY, newer);
        }}
        accessibilityRole="button"
        accessibilityLabel="Close this notice"
      >
        <X size={16} color={t.textFaint} strokeWidth={1.8} />
      </Touchable>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: spacing.lg,
      borderRadius: radius.md,
      backgroundColor: t.surface,
    },
    link: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: MIN_TAP_TARGET,
      paddingLeft: spacing.base,
    },
    close: {
      width: MIN_TAP_TARGET,
      height: MIN_TAP_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
