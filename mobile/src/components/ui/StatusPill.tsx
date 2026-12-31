import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius } from '@/theme';

export type PillTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

const TONES: Record<PillTone, { bg: string; fg: string; dot: string }> = {
  success: { bg: colors.green[50], fg: colors.green[700], dot: colors.green[600] },
  warning: { bg: colors.amber[50], fg: colors.amber[700], dot: colors.amber[600] },
  danger: { bg: colors.red[50], fg: colors.red[700], dot: colors.red[600] },
  neutral: { bg: colors.ink[100], fg: colors.ink[600], dot: colors.ink[400] },
  info: { bg: colors.brand[50], fg: colors.brand[700], dot: colors.brand[600] },
};

interface StatusPillProps {
  label: string;
  tone?: PillTone;
  dot?: boolean;
}

/** Rounded status badge with a leading dot. Tones follow the semantic tokens. */
export function StatusPill({ label, tone = 'neutral', dot = true }: StatusPillProps) {
  const palette = TONES[tone];
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      {dot ? <View style={[styles.dot, { backgroundColor: palette.dot }]} /> : null}
      <Text style={[styles.label, { color: palette.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dot: { width: 6, height: 6, borderRadius: 3, marginRight: 6 },
  label: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16 },
});
