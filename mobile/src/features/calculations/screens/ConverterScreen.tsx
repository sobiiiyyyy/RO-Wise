import { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeftRight,
  ChevronDown,
  Gauge as GaugeIcon,
  Info,
  RotateCcw,
} from 'lucide-react-native';
import { convertSchema, type ConvertResponse } from '@ro-wise/shared';
import { Alert, ErrorState, FootNote, Spinner } from '@/components/ui/Feedback';
import { PageHeader, RoundIconButton, ScreenHeader } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { Chips, type SegmentOption } from '@/components/ui/Segmented';
import { SheetSelect } from '@/components/ui/SheetSelect';
import { useHasPermission } from '@/features/auth/hooks';
import { useConvertMutation, useListUnitCategoriesQuery } from '@/features/calculations/api';
import { ApiError, zodFieldErrors } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { colors, fonts, radius, shadows } from '@/theme';

/** Common working pair per quantity — what plant staff actually convert each day. */
const DEFAULT_PAIRS: Record<string, [string, string]> = {
  pressure: ['bar', 'psi'],
  flow: ['m3/h', 'gpm'],
  concentration: ['mg/L', 'ppm'],
  conductivity: ['uS/cm', 'mS/cm'],
  temperature: ['degC', 'degF'],
  volume: ['m3', 'L'],
  mass: ['kg', 'lb'],
};

const DEFAULT_VALUE = '15.5';

/** Unit converter screen: server-validated conversions from the shared registry. */
export function ConverterScreen() {
  const canRun = useHasPermission('calculation:run');
  const { data: categories, isLoading, isError, refetch } = useListUnitCategoriesQuery();
  const [convert, { isLoading: converting }] = useConvertMutation();

  const [categoryKey, setCategoryKey] = useState('pressure');
  const [from, setFrom] = useState('bar');
  const [to, setTo] = useState('psi');
  const [value, setValue] = useState(DEFAULT_VALUE);
  const [result, setResult] = useState<ConvertResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [valueError, setValueError] = useState<string | null>(null);

  const [fromSheet, setFromSheet] = useState(false);
  const [toSheet, setToSheet] = useState(false);

  const valueRef = useRef(value);
  valueRef.current = value;
  const lastAutoKey = useRef('');


  const category = useMemo(
    () => categories?.find((entry) => entry.key === categoryKey),
    [categories, categoryKey]
  );

  const categoryOptions: SegmentOption[] = useMemo(
    () => (categories ?? []).map((entry) => ({ value: entry.key, label: entry.label })),
    [categories]
  );

  const fromMeta = category?.units.find((unit) => unit.unit === from);
  const toMeta = category?.units.find((unit) => unit.unit === to);
  const baseUnitLabel = category
    ? (category.units.find((unit) => unit.unit === category.baseUnit)?.label ?? category.baseUnit)
    : '—';

  const unitOptions = useMemo(
    () =>
      (category?.units ?? []).map((unit) => ({
        value: unit.unit,
        label: unit.unit,
        description: unit.label,
      })),
    [category]
  );

  // Pick a sensible pair whenever the quantity changes (bar→psi, m³/h→gpm …).
  useEffect(() => {
    if (!category || category.units.length < 2) return;
    const available = new Set(category.units.map((unit) => unit.unit));
    const preferred = DEFAULT_PAIRS[category.key];
    const [nextFrom, nextTo] =
      preferred && available.has(preferred[0]) && available.has(preferred[1])
        ? preferred
        : [category.units[0]!.unit, category.units[1]!.unit];
    setFrom(nextFrom);
    setTo(nextTo);
    setResult(null);
    setError(null);
    setValueError(null);
  }, [category]);

  const lastCategory = useRef<string>('pressure');

  async function runConvert(next?: { from?: string; to?: string; value?: string }) {
    const source = next?.from ?? from;
    const target = next?.to ?? to;
    const rawValue = next?.value ?? valueRef.current;
    setError(null);
    setValueError(null);

    const parsed = convertSchema.safeParse({ value: rawValue, from: source, to: target });
    if (!parsed.success) {
      const fields = zodFieldErrors(parsed.error.issues);
      setValueError(fields.value ?? fields.from ?? fields.to ?? 'Enter a valid number');
      setResult(null);
      return;
    }

    try {
      const response = await convert(parsed.data).unwrap();
      setResult(response);
    } catch (caught) {
      setResult(null);
      setError(ApiError.from(caught).message);
    }
  }

  // Auto-run once the default pair settles (and whenever category/units change).
  useEffect(() => {
    if (!canRun || !category || !from || !to || from === to) return;
    const key = `${categoryKey}|${from}|${to}`;
    if (lastAutoKey.current === key) return;
    lastAutoKey.current = key;
    void runConvert({ from, to });
  }, [canRun, category, categoryKey, from, to]);

  function changeCategory(nextKey: string) {
    if (nextKey === categoryKey) return;
    lastCategory.current = nextKey;
    setCategoryKey(nextKey);
  }

  function swapUnits() {
    if (from === to) return;
    const nextFrom = to;
    const nextTo = from;
    setFrom(nextFrom);
    setTo(nextTo);
    void runConvert({ from: nextFrom, to: nextTo });
  }

  function reset() {
    lastCategory.current = 'pressure';
    setCategoryKey('pressure');
    setValue(DEFAULT_VALUE);
    setFrom('bar');
    setTo('psi');
    setResult(null);
    setError(null);
    setValueError(null);
    lastAutoKey.current = '';
  }

  if (isLoading) {
    return (
      <Screen edges={['top']} testID="converter-screen">
        <ScreenHeader title="Unit converter" />
        <View style={styles.stateWrap}>
          <Spinner label="Loading units…" />
        </View>
      </Screen>
    );
  }

  if (isError || !categories || categories.length === 0) {
    return (
      <Screen edges={['top']} testID="converter-screen">
        <ScreenHeader title="Unit converter" />
        <View style={styles.stateWrap}>
          <ErrorState
            title="Unit registry unavailable"
            message="The list of supported quantities did not come back from the server."
            onRetry={() => void refetch()}
          />
        </View>
      </Screen>
    );
  }

  const activeCategory = category ?? categories[0]!;
  const displayResult = result && result.from === from && result.to === to ? result : null;

  return (
    <Screen edges={['top']} testID="converter-screen">
      <ScreenHeader
        title="Unit converter"
        right={
          <RoundIconButton
            accessibilityLabel="Reset converter"
            testID="converter-reset"
            onPress={reset}
            size={40}
          >
            <RotateCcw size={18} color={colors.ink[700]} />
          </RoundIconButton>
        }
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <PageHeader
            eyebrow="CALCULATION ENGINE"
            title="Unit converter"
            subtitle="Gauges, lab reports and supplier datasheets — one accurate answer"
          />

          <Chips
            options={categoryOptions}
            value={activeCategory.key}
            onChange={changeCategory}
            testID="converter-categories"
          />

          {!canRun ? (
            <View style={styles.notice}>
              <Alert tone="warning" title="Calculation access needed">
                Your role can open the converter but not run conversions. Ask a plant manager for
                calculation access.
              </Alert>
            </View>
          ) : null}

          <LinearGradient
            colors={['#0d2c35', '#062028', colors.rail]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.resultCard}
          >
            <View style={styles.resultTop}>
              <View style={styles.flex}>
                <Text style={styles.resultEyebrow}>
                  RESULT · {activeCategory.label.toUpperCase()}
                </Text>
                <Text style={styles.resultLead} numberOfLines={1}>
                  {formatNumber(Number(value) || 0, 6)} {from} equals
                </Text>
                <View style={styles.resultValueRow}>
                  <Text
                    style={styles.resultValue}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.58}
                    testID="converter-result"
                  >
                    {displayResult ? formatNumber(displayResult.result, 2) : '—'}
                  </Text>
                  <Text style={styles.resultUnit} numberOfLines={1}>
                    {to}
                  </Text>
                </View>
              </View>
              <View style={styles.gaugeTile}>
                <GaugeIcon size={24} color={colors.brand[200]} strokeWidth={1.9} />
              </View>
            </View>

            <View style={styles.resultDivider} />

            <Text style={styles.resultExact} numberOfLines={2} testID="converter-exact">
              {displayResult
                ? `${formatNumber(displayResult.value, 6)} ${displayResult.from} = ${formatNumber(
                    displayResult.result,
                    6
                  )} ${displayResult.to} exact · base unit: ${baseUnitLabel}`
                : `Enter a value and press Convert · base unit: ${baseUnitLabel}`}
            </Text>
          </LinearGradient>

          <View style={styles.pairRow}>
            <UnitCard
              label="FROM"
              symbol={from}
              name={fromMeta?.label ?? 'Select unit'}
              onPress={() => setFromSheet(true)}
              testID="converter-from"
            />
            <Pressable
              testID="converter-swap"
              accessibilityRole="button"
              accessibilityLabel="Swap units"
              accessibilityState={{ disabled: from === to }}
              disabled={from === to}
              onPress={swapUnits}
              style={({ pressed }) => [
                styles.swapButton,
                from === to && { opacity: 0.45 },
                pressed && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <ArrowLeftRight size={18} color={colors.white} strokeWidth={2.2} />
            </Pressable>
            <UnitCard
              label="TO"
              symbol={to}
              name={toMeta?.label ?? 'Select unit'}
              onPress={() => setToSheet(true)}
              testID="converter-to"
            />
          </View>

          <View style={styles.valueCard}>
            <View style={styles.valueHeader}>
              <Text style={styles.valueLabel}>VALUE</Text>
              {valueError ? <Text style={styles.valueErrorText}>{valueError}</Text> : null}
            </View>
            <View style={[styles.valueShell, valueError && styles.valueShellError]}>
              <TextInput
                testID="converter-value"
                accessibilityLabel="Value to convert"
                value={value}
                onChangeText={(next) => {
                  setValue(next);
                  setValueError(null);
                  setError(null);
                }}
                keyboardType="decimal-pad"
                inputMode="decimal"
                placeholder="0"
                placeholderTextColor={colors.ink[300]}
                maxLength={18}
                style={styles.valueInput}
              />
              <View style={styles.unitChip}>
                <Text style={styles.unitChipText} numberOfLines={1}>
                  {from}
                </Text>
              </View>
            </View>
          </View>

          {error ? (
            <Alert tone="danger" title="Cannot convert" testID="converter-error">
              {error}
            </Alert>
          ) : null}

          <Pressable
            testID="converter-convert"
            accessibilityRole="button"
            accessibilityLabel="Convert"
            accessibilityState={{ disabled: !canRun || converting, busy: converting }}
            disabled={!canRun || converting}
            onPress={() => void runConvert()}
            style={({ pressed }) => [
              styles.convertButton,
              (!canRun || converting) && { opacity: 0.55 },
              pressed && { opacity: 0.86 },
            ]}
          >
            <ArrowLeftRight size={18} color={colors.white} strokeWidth={2.2} />
            <Text style={styles.convertButtonText}>
              {converting ? 'Converting…' : 'Convert'}
            </Text>
          </Pressable>

          <View style={styles.infoCard}>
            <View style={styles.infoIcon}>
              <Info size={18} color={colors.brand[700]} strokeWidth={2} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.infoTitle}>Why accurate units matter</Text>
              <Text style={styles.infoText}>
                A gauge in bar, a lab report in mg/L and a datasheet in psi all end up in the same
                calculation. Every conversion runs on the server from one shared registry, so the
                numbers you check on the floor match the numbers RO-Wise validates later.
              </Text>
            </View>
          </View>

          <FootNote>
            Conversions use exact factors (1 psi = 6,894.757293168 Pa). Rounded display never feeds
            the next calculation.
          </FootNote>
        </ScrollView>
      </KeyboardAvoidingView>

      <SheetSelect
        visible={fromSheet}
        title="Convert from"
        options={unitOptions}
        selected={from}
        onSelect={(unit) => {
          setFrom(unit);
          setResult(null);
          setError(null);
          if (unit !== to) void runConvert({ from: unit });
        }}
        onClose={() => setFromSheet(false)}
        testID="converter-from-sheet"
      />

      <SheetSelect
        visible={toSheet}
        title="Convert to"
        options={unitOptions}
        selected={to}
        onSelect={(unit) => {
          setTo(unit);
          setResult(null);
          setError(null);
          if (unit !== from) void runConvert({ to: unit });
        }}
        onClose={() => setToSheet(false)}
        testID="converter-to-sheet"
      />
    </Screen>
  );
}

function UnitCard({
  label,
  symbol,
  name,
  onPress,
  testID,
}: {
  label: string;
  symbol: string;
  name: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${label} unit ${symbol}`}
      onPress={onPress}
      style={({ pressed }) => [styles.unitCard, pressed && { opacity: 0.82 }]}
    >
      <Text style={styles.unitCardLabel}>{label}</Text>
      <View style={styles.unitCardRow}>
        <View style={styles.flex}>
          <Text style={styles.unitSymbol} numberOfLines={1}>
            {symbol}
          </Text>
          <Text style={styles.unitName} numberOfLines={1}>
            {name}
          </Text>
        </View>
        <ChevronDown size={17} color={colors.ink[400]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stateWrap: { paddingHorizontal: 16, paddingTop: 16 },
  scroll: { paddingHorizontal: 16, paddingBottom: 30 },
  notice: { marginTop: 12 },
  resultCard: {
    borderRadius: 24,
    padding: 18,
    marginTop: 14,
    overflow: 'hidden',
    shadowColor: colors.rail,
    shadowOpacity: 0.26,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 9 },
    elevation: 6,
  },
  resultTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  resultEyebrow: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1.4,
    color: colors.brand[300],
    marginBottom: 8,
  },
  resultLead: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.ink[300] },
  resultValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 2 },
  resultValue: {
    flexShrink: 1,
    fontFamily: fonts.extrabold,
    fontSize: 44,
    lineHeight: 52,
    letterSpacing: -1.4,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  resultUnit: { fontFamily: fonts.bold, fontSize: 20, color: colors.brand[200] },
  gaugeTile: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: 'rgba(46,186,186,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 14 },
  resultExact: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.ink[300] },
  pairRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    marginBottom: 4,
  },
  unitCard: {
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
  unitCardLabel: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    letterSpacing: 1.2,
    color: colors.ink[500],
    marginBottom: 5,
  },
  unitCardRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  unitSymbol: {
    fontFamily: fonts.extrabold,
    fontSize: 18,
    letterSpacing: -0.3,
    color: colors.ink[900],
  },
  unitName: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.ink[500], marginTop: 1 },
  swapButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.brand[600],
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    shadowColor: colors.brand[700],
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  valueCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    padding: 14,
    marginTop: 12,
    ...shadows.card,
  },
  valueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  valueLabel: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1.3,
    color: colors.ink[500],
  },
  valueErrorText: { fontFamily: fonts.medium, fontSize: 12, color: colors.red[600] },
  valueShell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderColor: colors.brand[600],
    borderRadius: radius.md,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    height: 58,
  },
  valueShellError: { borderColor: colors.red[500], backgroundColor: colors.red[50] },
  valueInput: {
    flex: 1,
    fontFamily: fonts.extrabold,
    fontSize: 28,
    letterSpacing: -0.6,
    color: colors.ink[900],
    paddingVertical: 8,
    fontVariant: ['tabular-nums'],
  },
  unitChip: {
    backgroundColor: colors.brand[50],
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    maxWidth: 110,
  },
  unitChipText: { fontFamily: fonts.bold, fontSize: 13.5, color: colors.brand[700] },
  convertButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 52,
    borderRadius: radius.md + 2,
    backgroundColor: colors.brand[600],
    marginTop: 14,
    shadowColor: colors.brand[700],
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  convertButtonText: { fontFamily: fonts.bold, fontSize: 15.5, color: colors.white },
  infoCard: {
    flexDirection: 'row',
    gap: 11,
    backgroundColor: colors.brand[50],
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.brand[100],
    padding: 14,
    marginTop: 16,
  },
  infoIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoTitle: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.ink[900], marginBottom: 4 },
  infoText: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.ink[700] },
});
