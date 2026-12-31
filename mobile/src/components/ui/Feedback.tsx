import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  AlertTriangle,
  CheckCircle2,
  CircleAlert,
  Info,
  RefreshCw,
} from 'lucide-react-native';
import { colors, fonts, radius } from '@/theme';

/* ── Alert banner ─────────────────────────────────────────────────────────── */

type AlertTone = 'info' | 'success' | 'warning' | 'danger';

const ALERT_TONES: Record<AlertTone, { bg: string; border: string; fg: string; icon: typeof Info }> = {
  info: { bg: colors.brand[50], border: colors.brand[100], fg: colors.brand[700], icon: Info },
  success: { bg: colors.green[50], border: colors.green[100], fg: colors.green[700], icon: CheckCircle2 },
  warning: { bg: colors.amber[50], border: colors.amber[100], fg: colors.amber[700], icon: AlertTriangle },
  danger: { bg: colors.red[50], border: colors.red[100], fg: colors.red[700], icon: CircleAlert },
};

interface AlertProps {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  testID?: string;
}

export function Alert({ tone = 'info', title, children, testID }: AlertProps) {
  const palette = ALERT_TONES[tone];
  const Icon = palette.icon;
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      style={[styles.alert, { backgroundColor: palette.bg, borderColor: palette.border }]}
    >
      <Icon size={18} color={palette.fg} style={styles.alertIcon} />
      <View style={styles.alertBody}>
        {title ? <Text style={[styles.alertTitle, { color: palette.fg }]}>{title}</Text> : null}
        <Text style={[styles.alertText, { color: tone === 'danger' ? colors.red[700] : colors.ink[700] }]}>
          {children}
        </Text>
      </View>
    </View>
  );
}

/* ── Spinner ──────────────────────────────────────────────────────────────── */

export function Spinner({ label }: { label?: string }) {
  return (
    <View style={styles.centerBox} accessibilityRole="progressbar" accessibilityLabel={label ?? 'Loading'}>
      <ActivityIndicator color={colors.brand[600]} size="large" />
      {label ? <Text style={styles.spinnerLabel}>{label}</Text> : null}
    </View>
  );
}

/* ── Empty state ──────────────────────────────────────────────────────────── */

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.centerBox}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {description ? <Text style={styles.emptyText}>{description}</Text> : null}
      {action ? <View style={styles.emptyAction}>{action}</View> : null}
    </View>
  );
}

/* ── Error state with retry ───────────────────────────────────────────────── */

export function ErrorState({
  title = 'Could not load this screen',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.errorBox} accessibilityRole="alert">
      <AlertTriangle size={22} color={colors.danger} />
      <Text style={styles.errorTitle}>{title}</Text>
      <Text style={styles.errorText}>{message}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} style={styles.retry} accessibilityRole="button">
          <RefreshCw size={14} color={colors.brand[700]} />
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ── Immutable / info callout on dark background ──────────────────────────── */

export function DarkNote({
  title,
  children,
  icon,
}: {
  title: string;
  children: string;
  icon?: ReactNode;
}) {
  return (
    <View style={styles.darkNote}>
      {icon ? <View style={styles.darkNoteIcon}>{icon}</View> : null}
      <View style={styles.darkNoteBody}>
        <Text style={styles.darkNoteTitle}>{title}</Text>
        <Text style={styles.darkNoteText}>{children}</Text>
      </View>
    </View>
  );
}

/** Small "i" note used under sections. */
export function FootNote({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View style={styles.footNote} testID={testID}>
      <Info size={14} color={colors.ink[400]} style={styles.footNoteIcon} />
      <Text style={styles.footNoteText}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  alert: {
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  alertIcon: { marginRight: 10, marginTop: 1 },
  alertBody: { flex: 1 },
  alertTitle: { fontFamily: fonts.bold, fontSize: 13, marginBottom: 2 },
  alertText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  centerBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 36, paddingHorizontal: 16 },
  spinnerLabel: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink[500], marginTop: 10 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.ink[900], textAlign: 'center' },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink[500],
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 300,
  },
  emptyAction: { marginTop: 16 },
  errorBox: {
    alignItems: 'center',
    backgroundColor: colors.red[50],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.red[100],
    padding: 20,
  },
  errorTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink[900], marginTop: 8 },
  errorText: { fontFamily: fonts.regular, fontSize: 13, color: colors.ink[600], textAlign: 'center', marginTop: 4 },
  retry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.ink[200],
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  retryText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.brand[700] },
  darkNote: {
    flexDirection: 'row',
    backgroundColor: colors.rail,
    borderRadius: radius.lg,
    padding: 16,
    gap: 12,
  },
  darkNoteIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(46,186,186,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  darkNoteBody: { flex: 1 },
  darkNoteTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.white, marginBottom: 4 },
  darkNoteText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: colors.ink[300] },
  footNote: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 4, marginTop: 10 },
  footNoteIcon: { marginRight: 6, marginTop: 1 },
  footNoteText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.ink[500] },
});
