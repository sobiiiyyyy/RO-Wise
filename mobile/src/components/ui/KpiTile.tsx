import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fonts, radius, shadows } from '@/theme';

type Accent = 'teal' | 'green' | 'amber' | 'red' | 'none';
type Tone = 'teal' | 'indigo' | 'amber' | 'green' | 'neutral';

const ACCENTS: Record<Accent, string | null> = {
  teal: colors.brand[500],
  green: colors.green[600],
  amber: colors.amber[400],
  red: colors.red[500],
  none: null,
};

interface KpiTileProps {
  label: string;
  value: string | number;
  hint?: string;
  hintColor?: string;
  accent?: Accent;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Compact metric tile used in rows of three on the dashboard. */
export function KpiTile({ label, value, hint, hintColor, accent = 'teal', style, testID }: KpiTileProps) {
  const accentColor = ACCENTS[accent];
  return (
    <View style={[styles.kpi, style]} testID={testID}>
      {accentColor ? <View style={[styles.accentBar, { backgroundColor: accentColor }]} /> : null}
      <Text style={styles.kpiLabel} numberOfLines={2}>
        {label}
      </Text>
      <Text style={styles.kpiValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {hint ? (
        <Text style={[styles.kpiHint, hintColor ? { color: hintColor } : null]} numberOfLines={2}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const TONES: Record<Tone, { bg: string; fg: string }> = {
  teal: { bg: colors.brand[50], fg: colors.brand[700] },
  indigo: { bg: colors.indigo[100], fg: colors.indigo[600] },
  amber: { bg: colors.amber[100], fg: colors.amber[600] },
  green: { bg: colors.green[50], fg: colors.green[700] },
  neutral: { bg: colors.ink[100], fg: colors.ink[600] },
};

interface MetricTileProps {
  label: string;
  value: string;
  unit?: string;
  icon?: ReactNode;
  tone?: Tone;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Icon + label + value tile used for calculated outputs. */
export function MetricTile({ label, value, unit, icon, tone = 'neutral', style, testID }: MetricTileProps) {
  const palette = TONES[tone];
  return (
    <View style={[styles.metric, style]} testID={testID}>
      {icon ? <View style={[styles.metricIcon, { backgroundColor: palette.bg }]}>{icon}</View> : null}
      <View style={styles.metricBody}>
        <Text style={styles.metricLabel} numberOfLines={2}>
          {label}
        </Text>
        <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit>
          {value}
          {unit ? <Text style={styles.metricUnit}> {unit}</Text> : null}
        </Text>
      </View>
    </View>
  );
}

interface StatTileProps {
  label: string;
  value: string | number;
  suffix?: string;
  icon?: ReactNode;
  tone?: Tone;
  accent?: Accent;
  style?: StyleProp<ViewStyle>;
}

/** Taller tile with a leading icon tile and side accent, used on the stock tab. */
export function StatTile({ label, value, suffix, icon, tone = 'teal', accent = 'teal', style }: StatTileProps) {
  const palette = TONES[tone];
  const accentColor = ACCENTS[accent];
  return (
    <View style={[styles.stat, style]}>
      {accentColor ? <View style={[styles.statAccent, { backgroundColor: accentColor }]} /> : null}
      {icon ? <View style={[styles.statIcon, { backgroundColor: palette.bg }]}>{icon}</View> : null}
      <View style={styles.statBody}>
        <Text style={styles.statLabel} numberOfLines={2}>
          {label}
        </Text>
        <Text style={styles.statValue} numberOfLines={1}>
          {value}
          {suffix ? <Text style={styles.statSuffix}> {suffix}</Text> : null}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  kpi: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    paddingHorizontal: 12,
    paddingTop: 16,
    paddingBottom: 12,
    overflow: 'hidden',
    ...shadows.card,
  },
  accentBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  kpiLabel: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colors.ink[500] },
  kpiValue: {
    fontFamily: fonts.extrabold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.8,
    color: colors.ink[900],
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
  kpiHint: { fontFamily: fonts.medium, fontSize: 11.5, lineHeight: 15, color: colors.ink[500], marginTop: 2 },
  metric: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    padding: 12,
    gap: 10,
    ...shadows.card,
  },
  metricIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  metricBody: { flex: 1 },
  metricLabel: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 15, color: colors.ink[500] },
  metricValue: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.4,
    color: colors.ink[900],
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  metricUnit: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink[500], letterSpacing: 0 },
  stat: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    paddingVertical: 14,
    paddingLeft: 14,
    paddingRight: 10,
    gap: 10,
    overflow: 'hidden',
    ...shadows.card,
  },
  statAccent: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 4 },
  statIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  statBody: { flex: 1 },
  statLabel: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 15, color: colors.ink[500] },
  statValue: {
    fontFamily: fonts.extrabold,
    fontSize: 24,
    lineHeight: 28,
    letterSpacing: -0.6,
    color: colors.ink[900],
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  statSuffix: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink[500], letterSpacing: 0 },
});
