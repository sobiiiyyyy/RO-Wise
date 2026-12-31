import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fonts, radius, shadows } from '@/theme';

interface NumericFieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  unit?: string;
  error?: string;
  placeholder?: string;
  testID?: string;
  /** "boxed" is the tall label-over-input field; "inline" is label-left used on dosing. */
  layout?: 'boxed' | 'inline';
  editable?: boolean;
}

/** Numeric input with a unit suffix and inline validation message. */
export function NumericField({
  label,
  value,
  onChangeText,
  unit,
  error,
  placeholder,
  testID,
  layout = 'boxed',
  editable = true,
}: NumericFieldProps) {
  return (
    <View style={styles.fieldWrap}>
      {layout === 'boxed' ? <Text style={styles.label}>{label}</Text> : null}
      <View style={[styles.inputShell, error && styles.inputShellError]}>
        {layout === 'inline' ? <Text style={styles.inlineLabel}>{label}</Text> : null}
        <TextInput
          testID={testID}
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.ink[400]}
          keyboardType="decimal-pad"
          inputMode="decimal"
          editable={editable}
          maxLength={18}
          style={[styles.input, layout === 'inline' && styles.inputInline]}
        />
        {unit ? <Text style={styles.unit}>{unit}</Text> : null}
      </View>
      {error ? (
        <Text style={styles.error} numberOfLines={2}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

interface ResultTileProps {
  label: string;
  value: string;
  unit?: string;
  accent?: string;
  testID?: string;
}

/** Compact read-only output tile (label, big value, small unit). */
export function ResultTile({ label, value, unit, accent, testID }: ResultTileProps) {
  return (
    <View style={styles.tile} testID={testID}>
      <Text style={styles.tileLabel} numberOfLines={2}>
        {label}
      </Text>
      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        <Text style={accent ? { color: accent } : undefined}>{value}</Text>
        {unit ? <Text style={styles.tileUnit}> {unit}</Text> : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fieldWrap: { flex: 1, minWidth: 0 },
  label: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    letterSpacing: 1,
    color: colors.ink[500],
    marginBottom: 5,
  },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.ink[50],
    borderWidth: 1,
    borderColor: colors.ink[200],
    borderRadius: radius.md,
    paddingHorizontal: 11,
    minHeight: 46,
  },
  inputShellError: { borderColor: colors.red[500], backgroundColor: colors.red[50] },
  inlineLabel: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 12.5, color: colors.ink[600] },
  input: {
    flex: 1,
    minWidth: 42,
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.ink[900],
    paddingVertical: 8,
    fontVariant: ['tabular-nums'],
  },
  inputInline: { textAlign: 'right', fontSize: 16.5, paddingVertical: 6 },
  unit: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink[500] },
  error: { fontFamily: fonts.medium, fontSize: 11.5, lineHeight: 15, color: colors.red[600], marginTop: 4 },
  tile: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    paddingHorizontal: 12,
    paddingVertical: 11,
    ...shadows.card,
  },
  tileLabel: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.ink[500] },
  tileValue: {
    fontFamily: fonts.extrabold,
    fontSize: 21,
    lineHeight: 27,
    letterSpacing: -0.5,
    color: colors.ink[900],
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  tileUnit: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink[500], letterSpacing: 0 },
});
