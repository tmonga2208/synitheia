import { Fragment, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { MIN_TAP_TARGET, radius, spacing, type Theme } from '../theme/theme.js';
import { useTheme, useThemedStyles } from '../theme/ThemeProvider.js';
import { Button, Text, Touchable } from './primitives.js';
import { SheetSurface } from './SheetSurface.js';

interface SheetModalProps {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Holds a form that slides up over the screen, and gives it a fresh start each time it
 * opens, so a change abandoned last time is not still sitting in it. Counted during render
 * rather than in an effect, so the first frame of an opening sheet is already the new form.
 */
export function SheetModal({ visible, onClose, children }: SheetModalProps) {
  const [wasVisible, setWasVisible] = useState(visible);
  const [opened, setOpened] = useState(0);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setOpened(opened + 1);
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Fragment key={opened}>{children}</Fragment>
    </Modal>
  );
}

interface FormSheetProps {
  title: string;
  onClose: () => void;
  /** Shown here because a Modal sits above the toast layer on iOS. */
  error: string | null;
  submitLabel: string;
  submitting: boolean;
  disabled: boolean;
  onSubmit: () => void;
  children: ReactNode;
}

/**
 * The sheet itself: a title, the fields, and one button that stays put while they scroll.
 *
 * It has its own close button because with the keyboard up a longer form fills the screen,
 * which leaves no backdrop to tap, and an iPhone has no back button.
 */
export function FormSheet({
  title,
  onClose,
  error,
  submitLabel,
  submitting,
  disabled,
  onSubmit,
  children,
}: FormSheetProps) {
  const t = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      behavior="padding"
      // The sheet leaves room for the home indicator, which the keyboard covers when it is up.
      keyboardVerticalOffset={-insets.bottom}
      style={[styles.backdrop, { paddingTop: insets.top + spacing.sm }]}
    >
      <Touchable
        style={styles.dismiss}
        haptic={false}
        accessibilityRole="button"
        accessibilityLabel="Close without saving"
        onPress={onClose}
      />

      <SheetSurface style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.titleRow}>
          <Text variant="heading" style={styles.title}>
            {title}
          </Text>
          <Touchable
            style={styles.close}
            haptic={false}
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={onClose}
          >
            <X size={20} color={t.textMuted} />
          </Touchable>
        </View>

        <ScrollView
          style={styles.fields}
          contentContainerStyle={styles.fieldsContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>

        {error ? (
          <Text variant="caption" color={t.danger} style={styles.error} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

        <Button
          label={submitLabel}
          loading={submitting}
          disabled={disabled}
          onPress={onSubmit}
          style={styles.submit}
        />
      </SheetSurface>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    // The whole screen, so that with the keyboard up the sheet is held to the space left
    // above it and the fields scroll, rather than the top of the sheet going off screen.
    backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: t.scrim },
    dismiss: { flex: 1 },
    // A bottom sheet: t.surface, not t.surfaceRaised.
    sheet: {
      flexShrink: 1,
      backgroundColor: t.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.md,
      paddingBottom: spacing.base,
    },
    handle: {
      alignSelf: 'center',
      width: 96,
      height: 6,
      borderRadius: radius.full,
      backgroundColor: t.border,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: spacing.lg,
      marginBottom: spacing.base,
    },
    title: { flex: 1 },
    // A full-size target that adds no height to the row, with the cross on the fields' edge.
    close: {
      width: MIN_TAP_TARGET,
      height: MIN_TAP_TARGET,
      marginVertical: -spacing.md,
      marginRight: -spacing.md,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.full,
    },
    fields: { flexGrow: 0, flexShrink: 1 },
    fieldsContent: { gap: spacing.base, paddingBottom: spacing.sm },
    error: { marginTop: spacing.sm },
    submit: { marginTop: spacing.base },
  });
