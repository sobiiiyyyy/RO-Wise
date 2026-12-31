import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, X } from 'lucide-react-native';
import { colors, fonts, radius, shadows, text } from '@/theme';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Tab-screen header: eyebrow, large title, subtitle and a right-hand action. */
export function PageHeader({ eyebrow, title, subtitle, action, style }: PageHeaderProps) {
  return (
    <View style={[styles.pageHeader, style]}>
      <View style={styles.pageHeaderText}>
        {eyebrow ? <Text style={text.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.pageTitle}>{title}</Text>
        {subtitle ? <Text style={styles.pageSubtitle}>{subtitle}</Text> : null}
      </View>
      {action ? <View style={styles.pageHeaderAction}>{action}</View> : null}
    </View>
  );
}

interface RoundIconButtonProps {
  onPress: () => void;
  accessibilityLabel: string;
  children: ReactNode;
  variant?: 'light' | 'primary' | 'dark';
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  disabled?: boolean;
}

/** Square-ish floating icon button used in headers (+ add, search, filter, back). */
export function RoundIconButton({
  onPress,
  accessibilityLabel,
  children,
  variant = 'light',
  size = 44,
  style,
  testID,
  disabled,
}: RoundIconButtonProps) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled) }}
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        styles.round,
        { width: size, height: size },
        variant === 'primary' && styles.roundPrimary,
        variant === 'dark' && styles.roundDark,
        pressed && styles.roundPressed,
        disabled && { opacity: 0.5 },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

interface ScreenHeaderProps {
  title: string;
  right?: ReactNode;
  onBack?: () => void;
  /** Forced flows (change password) have nowhere to go back to. */
  hideBack?: boolean;
  /** Close (X) reads better on creation forms; the default is a back arrow. */
  backIcon?: 'arrow' | 'close';
  testID?: string;
}

/** Stack-screen header: back button on the left, centered title, optional action. */
export function ScreenHeader({
  title,
  right,
  onBack,
  hideBack = false,
  backIcon = 'arrow',
  testID,
}: ScreenHeaderProps) {
  const router = useRouter();
  const goBack = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));

  return (
    <View style={styles.screenHeader} testID={testID}>
      <View style={styles.screenSide}>
        {hideBack ? null : (
          <RoundIconButton
            onPress={goBack}
            accessibilityLabel={backIcon === 'close' ? 'Close' : 'Go back'}
            testID="header-back"
          >
            {backIcon === 'close' ? (
              <X size={20} color={colors.ink[800]} />
            ) : (
              <ArrowLeft size={20} color={colors.ink[800]} />
            )}
          </RoundIconButton>
        )}
      </View>
      <Text style={styles.screenTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.screenSide, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 18,
  },
  pageHeaderText: { flex: 1 },
  pageTitle: { ...text.pageTitle, marginTop: 4 },
  pageSubtitle: { ...text.pageSubtitle, marginTop: 6 },
  pageHeaderAction: { paddingTop: 2 },
  round: {
    borderRadius: radius.md + 2,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.ink[200],
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  roundPrimary: { backgroundColor: colors.brand[600], borderColor: colors.brand[600] },
  roundDark: { backgroundColor: colors.ink[900], borderColor: colors.ink[900] },
  roundPressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  screenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  screenSide: { width: 44 },
  screenTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.ink[900],
  },
});
