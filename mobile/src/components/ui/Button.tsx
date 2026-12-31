import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors, fonts, radius } from '@/theme';

type Variant = 'primary' | 'dark' | 'outline' | 'ghost' | 'danger' | 'danger-outline';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  iconRight?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

const HEIGHT: Record<Size, number> = { sm: 38, md: 48, lg: 54 };

/** Primary action button. Variants mirror the web Button: teal fill, dark, outline, danger. */
export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  iconRight,
  loading = false,
  disabled = false,
  style,
  testID,
  accessibilityLabel,
}: ButtonProps) {
  const inactive = disabled || loading;
  const foreground = foregroundFor(variant);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={inactive ? undefined : onPress}
      style={({ pressed }) => [
        styles.base,
        { height: HEIGHT[size] },
        variantStyles[variant],
        pressed && !inactive && styles.pressed,
        inactive && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foreground} size="small" />
      ) : (
        <View style={styles.content}>
          {icon ? <View style={styles.icon}>{icon}</View> : null}
          <Text style={[styles.label, { color: foreground }, size === 'sm' && styles.labelSmall]}>
            {title}
          </Text>
          {iconRight ? <View style={styles.icon}>{iconRight}</View> : null}
        </View>
      )}
    </Pressable>
  );
}

function foregroundFor(variant: Variant): string {
  switch (variant) {
    case 'outline':
      return colors.ink[800];
    case 'ghost':
      return colors.brand[700];
    case 'danger':
      return colors.white;
    case 'danger-outline':
      return colors.danger;
    default:
      return colors.white;
  }
}

const variantStyles: Record<Variant, ViewStyle> = {
  primary: {
    backgroundColor: colors.brand[600],
    shadowColor: colors.brand[700],
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  dark: { backgroundColor: colors.ink[900] },
  outline: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.ink[200] },
  ghost: { backgroundColor: 'transparent' },
  danger: { backgroundColor: colors.red[600] },
  'danger-outline': {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.red[200],
  },
};

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md + 2,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.995 }] },
  disabled: { opacity: 0.55 },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  icon: { marginHorizontal: 6 },
  label: {
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: 0.1,
  },
  labelSmall: { fontSize: 13 },
});
