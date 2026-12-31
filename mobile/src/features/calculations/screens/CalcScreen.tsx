import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  ArrowLeftRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  FlaskConical,
  Gauge as GaugeIcon,
  Package,
  Wallet,
} from 'lucide-react-native';
import {
  DOSE_BASES,
  DOSE_BASIS_LABELS,
  calculateDosing,
  calculateRoPerformance,
  dosingSchema,
  roPerformanceSchema,
  type DoseBasis,
  type DosingRequestInput,
  type DosingResult,
  type RoPerformanceInput,
  type RoPerformanceResult,
} from '@ro-wise/shared';
import { MassBalanceDiagram } from '@/components/charts/MassBalanceDiagram';
import { RadialGauge } from '@/components/charts/RadialGauge';
import { Alert, FootNote } from '@/components/ui/Feedback';
import { PageHeader, RoundIconButton } from '@/components/ui/Header';
import { MetricTile } from '@/components/ui/KpiTile';
import { Screen } from '@/components/ui/Screen';
import { SegmentedTabs, Chips, type SegmentOption } from '@/components/ui/Segmented';
import { SheetSelect } from '@/components/ui/SheetSelect';
import { useHasPermission } from '@/features/auth/hooks';
import {
  useDosingMutation,
  useRoPerformanceMutation,
  type DosingResponseDto,
} from '@/features/calculations/api';
import { NumericField, ResultTile } from '@/features/calculations/components/fields';
import { useListChemicalsQuery } from '@/features/chemicals/api';
import { usePlantContext } from '@/features/plants/hooks';
import { ApiError, fieldErrorsFrom, zodFieldErrors } from '@/lib/errors';
import { formatNumber, formatTrimmed } from '@/lib/format';
import { colors, fonts, radius, shadows } from '@/theme';

type CalcTab = 'ro' | 'dosing';

type RoField =
  | 'feedFlowM3h'
  | 'permeateFlowM3h'
  | 'feedTdsMgL'
  | 'permeateTdsMgL'
  | 'feedPressureBar'
  | 'concentratePressureBar'
  | 'permeatePressureBar';

const RO_FIELDS: { key: RoField; label: string; unit: string }[] = [
  { key: 'feedFlowM3h', label: 'FEED FLOW', unit: 'm³/h' },
  { key: 'permeateFlowM3h', label: 'PERMEATE FLOW', unit: 'm³/h' },
  { key: 'feedTdsMgL', label: 'FEED TDS', unit: 'mg/L' },
  { key: 'permeateTdsMgL', label: 'PERMEATE TDS', unit: 'mg/L' },
  { key: 'feedPressureBar', label: 'FEED PRESSURE', unit: 'bar' },
  { key: 'concentratePressureBar', label: 'CONCENTRATE PRESSURE', unit: 'bar' },
  { key: 'permeatePressureBar', label: 'PERMEATE PRESSURE', unit: 'bar' },
];

/** Worked-example defaults: 60 m³/h feed, 70 % recovery, 1,250 → 28 mg/L TDS. */
const RO_DEFAULTS: Record<RoField, string> = {
  feedFlowM3h: '60',
  permeateFlowM3h: '42',
  feedTdsMgL: '1250',
  permeateTdsMgL: '28',
  feedPressureBar: '16.2',
  concentratePressureBar: '14.5',
  permeatePressureBar: '0.5',
};

type DosingField = 'flowM3h' | 'doseMgL' | 'stockKg' | 'pricePerKg';

const DOSING_DEFAULTS: Record<DosingField, string> = {
  flowM3h: '60',
  doseMgL: '5',
  stockKg: '40',
  pricePerKg: '0.42',
};

const DOSE_BASIS_OPTIONS: SegmentOption<DoseBasis>[] = DOSE_BASES.map((value) => ({
  value,
  label: DOSE_BASIS_LABELS[value],
}));

function toNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : undefined;
}

function healthFor(rejection: number | null): {
  label: string;
  color: string;
} {
  if (rejection === null) return { label: 'No data', color: colors.ink[300] };
  if (rejection >= 97) return { label: 'Healthy', color: colors.green[400] };
  if (rejection >= 95) return { label: 'Watch', color: colors.amber[400] };
  return { label: 'Investigate', color: colors.red[400] };
}

/** Calculation engine tab: RO performance and chemical dosing, with live previews. */
export function CalcScreen() {
  const router = useRouter();
  const canRun = useHasPermission('calculation:run');
  const { selected: plant } = usePlantContext();
  const [tab, setTab] = useState<CalcTab>('ro');

  /* ── RO performance ─────────────────────────────────────────────────────── */
  const [roValues, setRoValues] = useState<Record<RoField, string>>(RO_DEFAULTS);
  const [roErrors, setRoErrors] = useState<Record<string, string>>({});
  const [roTopError, setRoTopError] = useState<string | null>(null);
  const [roSheet, setRoSheet] = useState(false);
  const [savedRo, setSavedRo] = useState<{
    signature: string;
    result: RoPerformanceResult;
    input: RoPerformanceInput;
  } | null>(null);
  const [runRo, { isLoading: savingRo }] = useRoPerformanceMutation();

  const roRaw = useMemo(
    () => ({
      feedFlowM3h: toNumber(roValues.feedFlowM3h),
      permeateFlowM3h: toNumber(roValues.permeateFlowM3h),
      feedTdsMgL: toNumber(roValues.feedTdsMgL),
      permeateTdsMgL: toNumber(roValues.permeateTdsMgL),
      feedPressureBar: toNumber(roValues.feedPressureBar),
      concentratePressureBar: toNumber(roValues.concentratePressureBar),
      permeatePressureBar: toNumber(roValues.permeatePressureBar),
    }),
    [roValues]
  );
  const roParsed = useMemo(() => roPerformanceSchema.safeParse(roRaw), [roRaw]);
  const roPreview = useMemo(() => {
    if (!roParsed.success) return null;
    const calc = calculateRoPerformance(roParsed.data);
    return calc.ok ? calc.value : null;
  }, [roParsed]);
  const roSignature = roParsed.success ? JSON.stringify(roParsed.data) : null;
  const roValidated = Boolean(savedRo && roSignature && savedRo.signature === roSignature);
  const roResult = roValidated && savedRo ? savedRo.result : roPreview;
  const roInput = roValidated && savedRo ? savedRo.input : roParsed.success ? roParsed.data : null;
  const roHealth = healthFor(roResult?.saltRejectionPct ?? null);

  function updateRo(key: RoField, value: string) {
    setRoValues((current) => ({ ...current, [key]: value }));
    setRoErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    setRoTopError(null);
  }

  function prefillFromPlant() {
    if (!plant || plant.designCapacityM3h === null || plant.designRecoveryPct === null) return;
    const feed = plant.designCapacityM3h;
    const permeate = (feed * plant.designRecoveryPct) / 100;
    setRoValues((current) => ({
      ...current,
      feedFlowM3h: formatTrimmed(feed, 2),
      permeateFlowM3h: formatTrimmed(permeate, 2),
      feedPressureBar:
        plant.designPressureBar !== null ? formatTrimmed(plant.designPressureBar, 2) : current.feedPressureBar,
    }));
    setRoErrors({});
    setRoTopError(null);
    setRoSheet(false);
  }

  async function saveRo() {
    setRoTopError(null);
    setRoErrors({});
    const parsed = roPerformanceSchema.safeParse(roRaw);
    if (!parsed.success) {
      setRoErrors(zodFieldErrors(parsed.error.issues));
      setRoTopError('Check the highlighted inputs before calculating.');
      return;
    }
    try {
      const result = await runRo(parsed.data).unwrap();
      setSavedRo({ signature: JSON.stringify(parsed.data), result, input: parsed.data });
    } catch (caught) {
      setRoErrors(fieldErrorsFrom(caught));
      setRoTopError(ApiError.from(caught).message);
    }
  }

  const canPrefill = Boolean(
    plant && plant.designCapacityM3h !== null && plant.designRecoveryPct !== null
  );

  /* ── Chemical dosing ────────────────────────────────────────────────────── */
  const chemicalsQuery = useListChemicalsQuery({ pageSize: 100 });
  const chemicals = useMemo(
    () => (chemicalsQuery.data?.items ?? []).filter((chemical) => chemical.isActive),
    [chemicalsQuery.data]
  );
  const [chemicalId, setChemicalId] = useState('');
  const [chemicalSheet, setChemicalSheet] = useState(false);
  const [dosingValues, setDosingValues] = useState<Record<DosingField, string>>(DOSING_DEFAULTS);
  const [doseBasis, setDoseBasis] = useState<DoseBasis>('product');
  const [doseErrors, setDoseErrors] = useState<Record<string, string>>({});
  const [doseTopError, setDoseTopError] = useState<string | null>(null);
  const [dosingNotice, setDosingNotice] = useState<{ warnings: string[] } | null>(null);
  const [savedDosing, setSavedDosing] = useState<{
    signature: string;
    response: DosingResponseDto;
  } | null>(null);
  const [runDosing, { isLoading: savingDosing }] = useDosingMutation();

  useEffect(() => {
    if (chemicals.length === 0) return;
    if (chemicalId && chemicals.some((chemical) => chemical.id === chemicalId)) return;
    const preferred =
      chemicals.find((chemical) => chemical.code === 'HCL-33') ?? chemicals[0] ?? null;
    if (preferred) setChemicalId(preferred.id);
  }, [chemicals, chemicalId]);

  const selectedChemical = useMemo(
    () => chemicals.find((chemical) => chemical.id === chemicalId) ?? null,
    [chemicals, chemicalId]
  );

  function buildDosingRaw() {
    return {
      flowM3h: toNumber(dosingValues.flowM3h),
      doseMgL: toNumber(dosingValues.doseMgL),
      doseBasis,
      productStrengthPct: selectedChemical?.productStrengthPct,
      densityKgL: selectedChemical?.densityKgL,
      solutionStrengthPct: 100,
      operatingHoursPerDay: 24,
      stockKg: toNumber(dosingValues.stockKg),
      pricePerKg: toNumber(dosingValues.pricePerKg),
    };
  }

  const dosingRaw = buildDosingRaw();
  const dosingParsed = selectedChemical ? dosingSchema.safeParse(dosingRaw) : null;
  const dosingPreview: DosingResult | null = useMemo(() => {
    if (!dosingParsed?.success) return null;
    const calc = calculateDosing(dosingParsed.data);
    return calc.ok ? calc.value : null;
  }, [dosingParsed]);
  const dosingSignature = dosingParsed?.success ? JSON.stringify(dosingParsed.data) : null;
  const dosingValidated = Boolean(
    savedDosing && dosingSignature && savedDosing.signature === dosingSignature
  );
  const dosingResult = dosingValidated && savedDosing ? savedDosing.response.result : dosingPreview;
  const displayedDosingInput =
    dosingValidated && savedDosing
      ? savedDosing.response.input
      : dosingParsed?.success
        ? dosingParsed.data
        : null;

  function updateDosing(key: DosingField, value: string) {
    setDosingValues((current) => ({ ...current, [key]: value }));
    setDoseErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    setDoseTopError(null);
    setDosingNotice(null);
  }

  function chooseChemical(value: string) {
    setChemicalId(value);
    setDoseErrors({});
    setDoseTopError(null);
    setDosingNotice(null);
  }

  async function saveDosing() {
    setDoseTopError(null);
    setDoseErrors({});
    setDosingNotice(null);
    if (!selectedChemical) {
      setDoseTopError('Choose a chemical from the master data first.');
      return;
    }
    const parsed = dosingSchema.safeParse(buildDosingRaw());
    if (!parsed.success) {
      setDoseErrors(zodFieldErrors(parsed.error.issues));
      setDoseTopError('Check the highlighted inputs before calculating.');
      return;
    }
    const body: DosingRequestInput = {
      chemicalId: selectedChemical.id,
      flowM3h: parsed.data.flowM3h,
      doseMgL: parsed.data.doseMgL,
      doseBasis: parsed.data.doseBasis,
      solutionStrengthPct: 100,
      operatingHoursPerDay: 24,
      ...(parsed.data.stockKg !== undefined ? { stockKg: parsed.data.stockKg } : {}),
      ...(parsed.data.pricePerKg !== undefined ? { pricePerKg: parsed.data.pricePerKg } : {}),
    };
    try {
      const response = await runDosing(body).unwrap();
      setSavedDosing({ signature: JSON.stringify(parsed.data), response });
      setDosingNotice({ warnings: response.warnings });
    } catch (caught) {
      setDoseErrors(fieldErrorsFrom(caught));
      setDoseTopError(ApiError.from(caught).message);
    }
  }

  let rangeLabel: { text: string; ok: boolean } | null = null;
  if (selectedChemical && dosingResult) {
    const { doseMinMgL, doseMaxMgL } = selectedChemical;
    if (doseMinMgL !== null || doseMaxMgL !== null) {
      const effective = dosingResult.productDoseMgL;
      const outside =
        (doseMinMgL !== null && effective < doseMinMgL) ||
        (doseMaxMgL !== null && effective > doseMaxMgL);
      rangeLabel = {
        text: outside ? 'Outside supplier range' : 'Within supplier range',
        ok: !outside,
      };
    }
  }

  const rejection = roResult?.saltRejectionPct ?? null;
  const massBalanceReady = Boolean(roResult && roInput);

  const tabOptions: SegmentOption<CalcTab>[] = [
    {
      value: 'ro',
      label: 'RO performance',
      icon: (
        <GaugeIcon
          size={16}
          color={tab === 'ro' ? colors.white : colors.ink[500]}
          strokeWidth={2}
        />
      ),
    },
    {
      value: 'dosing',
      label: 'Chemical dosing',
      icon: (
        <FlaskConical
          size={16}
          color={tab === 'dosing' ? colors.white : colors.ink[500]}
          strokeWidth={2}
        />
      ),
    },
  ];

  return (
    <Screen testID="calc-screen">
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <PageHeader
          eyebrow="CALCULATION ENGINE"
          title={tab === 'ro' ? 'RO performance' : 'Chemical dosing'}
          subtitle="Validated engineering calculations for decision support"
          action={
            <RoundIconButton
              accessibilityLabel="Open unit converter"
              testID="open-converter"
              onPress={() => router.push('/converter')}
            >
              <ArrowLeftRight size={20} color={colors.ink[700]} />
            </RoundIconButton>
          }
        />

        <SegmentedTabs
          options={tabOptions}
          value={tab}
          onChange={setTab}
          testID="calc-tabs"
        />

        {!canRun ? (
          <View style={styles.notice}>
            <Alert tone="info" title="Preview only">
              Your role can preview calculations but cannot save validated results. Ask a plant
              manager for calculation access.
            </Alert>
          </View>
        ) : null}

        {tab === 'ro' ? (
          <View testID="ro-panel">
            <LinearGradient
              colors={['#0d2c35', '#062028', colors.rail]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.hero}
            >
              <Text style={styles.heroEyebrow}>
                {roValidated ? 'VALIDATED RESULT · SALT REJECTION' : 'WORKED EXAMPLE · SALT REJECTION'}
              </Text>
              <View style={styles.heroMain}>
                <View style={styles.heroLeft}>
                  <View style={styles.bigRow}>
                    <Text
                      style={styles.bigNumber}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.6}
                      testID="ro-rejection"
                    >
                      {rejection === null ? '—' : formatNumber(rejection, 2)}
                    </Text>
                    <Text style={styles.bigUnit}>%</Text>
                  </View>
                  <Text style={styles.formula} numberOfLines={2}>
                    {roInput &&
                    roInput.feedTdsMgL !== undefined &&
                    roInput.permeateTdsMgL !== undefined
                      ? `1 − Cp ÷ Cf · feed ${formatNumber(roInput.feedTdsMgL, 0)} → permeate ${formatNumber(roInput.permeateTdsMgL, 0)} mg/L`
                      : 'Enter feed and permeate TDS to calculate salt rejection'}
                  </Text>
                </View>
                <RadialGauge
                  value={rejection ?? 0}
                  size={104}
                  strokeWidth={8}
                  color={roHealth.color}
                  trackColor="rgba(255,255,255,0.12)"
                  accessibilityLabel={`Salt rejection ${roHealth.label}`}
                >
                  <GaugeIcon size={16} color={colors.brand[300]} strokeWidth={2} />
                  <Text style={styles.gaugeLabel}>{roHealth.label.toUpperCase()}</Text>
                </RadialGauge>
              </View>

              <View style={styles.heroDivider} />

              <View style={styles.heroMetrics}>
                <HeroMetric
                  label="RECOVERY"
                  value={roResult ? roResult.recoveryPct.toFixed(2) : '—'}
                  unit="%"
                />
                <View style={styles.heroMetricDivider} />
                <HeroMetric
                  label="Δ PRESSURE"
                  value={
                    roResult && roResult.differentialPressureBar !== null
                      ? roResult.differentialPressureBar.toFixed(2)
                      : '—'
                  }
                  unit="bar"
                />
                <View style={styles.heroMetricDivider} />
                <HeroMetric
                  label="CONCENTRATE"
                  value={roResult ? roResult.concentrateFlowM3h.toFixed(2) : '—'}
                  unit="m³/h"
                />
              </View>
            </LinearGradient>

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.flex}>
                  <Text style={styles.cardTitle}>Mass balance</Text>
                  <Text style={styles.cardSubtitle}>Stream widths are proportional to flow</Text>
                </View>
                <View style={[styles.balancePill, !massBalanceReady && styles.balancePillIdle]}>
                  <Text
                    style={[styles.balancePillText, !massBalanceReady && styles.balancePillTextIdle]}
                  >
                    {massBalanceReady ? 'Balanced' : 'Awaiting inputs'}
                  </Text>
                </View>
              </View>

              {massBalanceReady && roResult && roInput ? (
                <MassBalanceDiagram
                  feedFlowM3h={roInput.feedFlowM3h}
                  permeateFlowM3h={roInput.permeateFlowM3h}
                  concentrateFlowM3h={roResult.concentrateFlowM3h}
                  feedTdsMgL={roInput.feedTdsMgL ?? null}
                  permeateTdsMgL={roInput.permeateTdsMgL ?? null}
                  concentrateTdsMgL={roResult.concentrateTdsMgL}
                  recoveryPct={roResult.recoveryPct}
                />
              ) : (
                <View style={styles.massPlaceholder}>
                  <Text style={styles.massPlaceholderText}>
                    Enter a valid feed flow and permeate flow (permeate below feed) to draw the
                    mass balance.
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.tileRow}>
              <ResultTile
                label="Salt passage"
                value={
                  roResult && roResult.saltPassagePct !== null
                    ? formatNumber(roResult.saltPassagePct, 2)
                    : '—'
                }
                unit="%"
                testID="ro-salt-passage"
              />
              <ResultTile
                label="Concentration factor"
                value={roResult ? formatNumber(roResult.concentrationFactor, 2) : '—'}
                unit="×"
                testID="ro-cf"
              />
              <ResultTile
                label="Concentrate TDS"
                value={
                  roResult && roResult.concentrateTdsMgL !== null
                    ? formatNumber(roResult.concentrateTdsMgL, 0)
                    : '—'
                }
                unit="mg/L"
                testID="ro-concentrate-tds"
              />
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.flex}>
                  <Text style={styles.cardTitle}>Inputs</Text>
                  <Text style={styles.cardSubtitle}>
                    Flows, lab TDS and gauge pressures — edit to test a scenario
                  </Text>
                </View>
                <Pressable
                  testID="ro-prefill"
                  accessibilityRole="button"
                  accessibilityLabel="Prefill from plant design"
                  accessibilityState={{ disabled: !canPrefill }}
                  disabled={!canPrefill}
                  onPress={() => setRoSheet(true)}
                  style={({ pressed }) => [
                    styles.prefillButton,
                    !canPrefill && { opacity: 0.45 },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <ClipboardList size={14} color={colors.brand[700]} />
                  <Text style={styles.prefillText}>Prefill</Text>
                </Pressable>
              </View>

              {roTopError ? (
                <Alert tone="danger" testID="ro-error">
                  {roTopError}
                </Alert>
              ) : null}

              <View style={styles.fieldGrid}>
                {RO_FIELDS.map((field) => (
                  <View key={field.key} style={styles.fieldCell}>
                    <NumericField
                      testID={`ro-${field.key}`}
                      label={field.label}
                      unit={field.unit}
                      value={roValues[field.key]}
                      onChangeText={(value) => updateRo(field.key, value)}
                      error={roErrors[field.key]}
                    />
                  </View>
                ))}
              </View>

              <Pressable
                testID="ro-prefill-inline"
                accessibilityRole="button"
                accessibilityState={{ disabled: !canPrefill }}
                disabled={!canPrefill}
                onPress={() => setRoSheet(true)}
                style={styles.prefillInline}
              >
                <ClipboardList size={15} color={colors.brand[700]} />
                <Text style={styles.prefillInlineText}>
                  {canPrefill
                    ? `Prefill from plant design${plant ? ` · ${plant.name}` : ''}`
                    : 'Plant design figures are not recorded for prefill'}
                </Text>
              </Pressable>

              <Pressable
                testID="ro-calculate"
                accessibilityRole="button"
                accessibilityLabel="Calculate and save RO performance"
                accessibilityState={{ disabled: !canRun || savingRo, busy: savingRo }}
                disabled={!canRun || savingRo}
                onPress={() => void saveRo()}
                style={({ pressed }) => [
                  styles.calcButton,
                  (!canRun || savingRo) && { opacity: 0.55 },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <GaugeIcon size={18} color={colors.white} strokeWidth={2.2} />
                <Text style={styles.calcButtonText}>
                  {savingRo ? 'Calculating…' : roValidated ? 'Recalculate & save' : 'Calculate & save'}
                </Text>
              </Pressable>

              {roValidated ? (
                <View style={styles.savedRow} testID="ro-validated-note">
                  <CheckCircle2 size={15} color={colors.green[600]} />
                  <Text style={styles.savedText}>
                    Validated by the server and saved to the calculation log.
                  </Text>
                </View>
              ) : null}
            </View>

            <FootNote>
              Results inform qualified staff — RO-Wise never drives pumps or dosing equipment.
            </FootNote>
          </View>
        ) : (
          <View testID="dosing-panel">
            <LinearGradient
              colors={['#0d2c35', '#062028', colors.rail]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.hero}
            >
              <Text style={styles.heroEyebrow}>
                {dosingValidated ? 'VALIDATED · DOSING PUMP SETPOINT' : 'DOSING PUMP SETPOINT'}
              </Text>
              <View style={styles.pumpRow}>
                <Text
                  style={styles.pumpNumber}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.65}
                  testID="dosing-pump-lh"
                >
                  {dosingResult ? dosingResult.pumpLitresPerHour.toFixed(3) : '—'}
                </Text>
                <Text style={styles.pumpUnit}>L/h</Text>
                <Text style={styles.pumpSmall}>
                  {dosingResult ? dosingResult.pumpMillilitresPerMinute.toFixed(1) : '—'}
                </Text>
                <Text style={styles.pumpSmallUnit}>mL/min</Text>
              </View>
              <Text style={styles.pumpSubtitle} numberOfLines={2}>
                {displayedDosingInput && selectedChemical
                  ? `${selectedChemical.name} · ${formatTrimmed(displayedDosingInput.doseMgL, 2)} mg/L ${
                      displayedDosingInput.doseBasis === 'active' ? 'active' : 'product'
                    } into ${formatTrimmed(displayedDosingInput.flowM3h, 2)} m³/h`
                  : 'Choose a chemical and enter a flow and target dose to see the pump setpoint'}
              </Text>
            </LinearGradient>

            <Pressable
              testID="dosing-chemical"
              accessibilityRole="button"
              accessibilityLabel="Choose chemical"
              onPress={() => setChemicalSheet(true)}
              style={({ pressed }) => [styles.chemicalCard, pressed && { opacity: 0.85 }]}
            >
              <View style={styles.flaskTile}>
                <FlaskConical size={22} color={colors.brand[700]} strokeWidth={2} />
              </View>
              <View style={styles.chemicalText}>
                <Text style={styles.chemicalName} numberOfLines={1}>
                  {selectedChemical
                    ? `${selectedChemical.name} (${selectedChemical.code})`
                    : chemicalsQuery.isLoading
                      ? 'Loading chemicals…'
                      : 'Select a chemical'}
                </Text>
                <Text style={styles.chemicalMeta} numberOfLines={2}>
                  {selectedChemical
                    ? `${formatTrimmed(selectedChemical.productStrengthPct, 1)} % w/w · ${formatNumber(
                        selectedChemical.densityKgL,
                        2
                      )} kg/L · ${
                        selectedChemical.doseMinMgL !== null || selectedChemical.doseMaxMgL !== null
                          ? `supplier range ${
                              selectedChemical.doseMinMgL !== null
                                ? formatNumber(selectedChemical.doseMinMgL, 1)
                                : '—'
                            }–${
                              selectedChemical.doseMaxMgL !== null
                                ? formatNumber(selectedChemical.doseMaxMgL, 1)
                                : '—'
                            } mg/L`
                          : 'no supplier range recorded'
                      }`
                    : 'Product strength and density come from the chemical master data.'}
                </Text>
              </View>
              <ChevronDown size={18} color={colors.ink[400]} />
            </Pressable>

            {chemicalsQuery.isError ? (
              <Alert tone="danger">The chemical master could not be loaded.</Alert>
            ) : null}

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.flex}>
                  <Text style={styles.sectionEyebrow}>DOSING INPUTS</Text>
                </View>
                <GaugeIcon size={16} color={colors.ink[400]} />
              </View>

              {doseTopError ? (
                <Alert tone="danger" testID="dosing-error">
                  {doseTopError}
                </Alert>
              ) : null}

              <View style={styles.fieldGrid}>
                <View style={styles.fieldCell}>
                  <NumericField
                    testID="dosing-flow"
                    label="Dosed flow"
                    unit="m³/h"
                    layout="inline"
                    value={dosingValues.flowM3h}
                    onChangeText={(value) => updateDosing('flowM3h', value)}
                    error={doseErrors.flowM3h}
                  />
                </View>
                <View style={styles.fieldCell}>
                  <NumericField
                    testID="dosing-dose"
                    label="Target dose"
                    unit="mg/L"
                    layout="inline"
                    value={dosingValues.doseMgL}
                    onChangeText={(value) => updateDosing('doseMgL', value)}
                    error={doseErrors.doseMgL}
                  />
                </View>
                <View style={styles.fieldCell}>
                  <NumericField
                    testID="dosing-stock"
                    label="Stock on hand"
                    unit="kg"
                    layout="inline"
                    value={dosingValues.stockKg}
                    onChangeText={(value) => updateDosing('stockKg', value)}
                    error={doseErrors.stockKg}
                  />
                </View>
                <View style={styles.fieldCell}>
                  <NumericField
                    testID="dosing-price"
                    label="Price"
                    unit="/kg"
                    layout="inline"
                    value={dosingValues.pricePerKg}
                    onChangeText={(value) => updateDosing('pricePerKg', value)}
                    error={doseErrors.pricePerKg}
                  />
                </View>
              </View>

              <Text style={styles.basisLabel}>DOSE BASIS</Text>
              <Chips
                options={DOSE_BASIS_OPTIONS}
                value={doseBasis}
                onChange={(value) => {
                  setDoseBasis(value);
                  setDoseErrors({});
                  setDoseTopError(null);
                  setDosingNotice(null);
                }}
                testID="dosing-basis"
              />
            </View>

            <View style={styles.outputsHeader}>
              <Text style={styles.sectionEyebrow}>CALCULATED OUTPUTS</Text>
              {rangeLabel ? (
                <Text
                  style={[
                    styles.rangeLabel,
                    { color: rangeLabel.ok ? colors.green[700] : colors.amber[700] },
                  ]}
                  testID="dosing-range"
                >
                  {rangeLabel.text}
                </Text>
              ) : null}
            </View>

            <View style={styles.outputGrid}>
              <MetricTile
                testID="dosing-consumption"
                label="Product consumption"
                value={dosingResult ? formatTrimmed(dosingResult.productKgPerDay, 2) : '—'}
                unit="kg/day"
                tone="teal"
                icon={<Package size={19} color={colors.brand[700]} strokeWidth={2} />}
                style={styles.outputTile}
              />
              <MetricTile
                testID="dosing-days"
                label="Days of stock"
                value={
                  dosingResult && dosingResult.daysOfStock !== null
                    ? formatNumber(dosingResult.daysOfStock, 1)
                    : '—'
                }
                unit="days"
                tone="indigo"
                icon={<CalendarDays size={19} color={colors.indigo[600]} strokeWidth={2} />}
                style={styles.outputTile}
              />
              <MetricTile
                testID="dosing-cost"
                label="Chemical cost"
                value={
                  dosingResult && dosingResult.costPerDay !== null
                    ? dosingResult.costPerDay.toFixed(2)
                    : '—'
                }
                unit="/day"
                tone="amber"
                icon={<Wallet size={19} color={colors.amber[600]} strokeWidth={2} />}
                style={styles.outputTile}
              />
              <MetricTile
                testID="dosing-active"
                label="Active delivered"
                value={dosingResult ? formatTrimmed(dosingResult.activeGramsPerHour, 1) : '—'}
                unit="g/h"
                tone="neutral"
                icon={<GaugeIcon size={19} color={colors.ink[600]} strokeWidth={2} />}
                style={styles.outputTile}
              />
            </View>

            <Pressable
              testID="dosing-calculate"
              accessibilityRole="button"
              accessibilityLabel="Calculate and save dosing"
              accessibilityState={{ disabled: !canRun || savingDosing, busy: savingDosing }}
              disabled={!canRun || savingDosing}
              onPress={() => void saveDosing()}
              style={({ pressed }) => [
                styles.calcButton,
                { marginTop: 14 },
                (!canRun || savingDosing) && { opacity: 0.55 },
                pressed && { opacity: 0.85 },
              ]}
            >
              <FlaskConical size={18} color={colors.white} strokeWidth={2.2} />
              <Text style={styles.calcButtonText}>
                {savingDosing
                  ? 'Calculating…'
                  : dosingValidated
                    ? 'Recalculate & save'
                    : 'Calculate & save'}
              </Text>
            </Pressable>

            {dosingValidated ? (
              <View style={styles.savedRow}>
                <CheckCircle2 size={15} color={colors.green[600]} />
                <Text style={styles.savedText}>
                  Validated by the server and saved to the calculation log.
                </Text>
              </View>
            ) : null}

            {dosingNotice && dosingNotice.warnings.length > 0 ? (
              <View style={{ marginTop: 12 }}>
                <Alert tone="warning" title="Calculation notes" testID="dosing-warnings">
                  {dosingNotice.warnings.join('\n')}
                </Alert>
              </View>
            ) : null}

            <FootNote>
              Dosing values are computed from the dose you specify. Confirm against the supplier
              datasheet and plant SOP before adjusting a pump.
            </FootNote>
          </View>
        )}
      </ScrollView>

      <SheetSelect
        visible={roSheet}
        title="Prefill from plant design"
        options={
          plant && canPrefill
            ? [
                {
                  value: 'design',
                  label: plant.name,
                  description: `Design ${formatNumber(plant.designCapacityM3h ?? 0, 1)} m³/h · ${formatNumber(
                    plant.designRecoveryPct ?? 0,
                    1
                  )} % recovery${
                    plant.designPressureBar !== null
                      ? ` · ${formatNumber(plant.designPressureBar, 1)} bar`
                      : ''
                  }`,
                },
              ]
            : []
        }
        onSelect={() => prefillFromPlant()}
        onClose={() => setRoSheet(false)}
        emptyText="No design capacity and recovery recorded for this plant"
        testID="ro-prefill-sheet"
      />

      <SheetSelect
        visible={chemicalSheet}
        title="Select chemical"
        options={chemicals.map((chemical) => ({
          value: chemical.id,
          label: `${chemical.name} (${chemical.code})`,
          description: `${formatTrimmed(chemical.productStrengthPct, 1)} % w/w · ${formatNumber(
            chemical.densityKgL,
            2
          )} kg/L${
            chemical.doseMinMgL !== null || chemical.doseMaxMgL !== null
              ? ` · supplier range ${chemical.doseMinMgL ?? '—'}–${chemical.doseMaxMgL ?? '—'} mg/L`
              : ''
          }`,
        }))}
        selected={chemicalId}
        onSelect={chooseChemical}
        onClose={() => setChemicalSheet(false)}
        emptyText="No active chemicals in the master data"
        testID="dosing-chemical-sheet"
      />
    </Screen>
  );
}

function HeroMetric({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={styles.heroMetric}>
      <Text style={styles.heroMetricLabel}>{label}</Text>
      <Text style={styles.heroMetricValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {value}
        <Text style={styles.heroMetricUnit}> {unit}</Text>
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 30 },
  flex: { flex: 1 },
  notice: { marginTop: 12 },
  hero: {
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
  heroEyebrow: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 1.4,
    color: colors.brand[300],
    marginBottom: 8,
  },
  heroMain: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroLeft: { flex: 1, minWidth: 0 },
  bigRow: { flexDirection: 'row', alignItems: 'flex-start' },
  bigNumber: {
    fontFamily: fonts.extrabold,
    fontSize: 54,
    lineHeight: 58,
    letterSpacing: -1.8,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  bigUnit: {
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 36,
    color: colors.brand[300],
    marginLeft: 2,
    marginTop: 8,
  },
  formula: {
    fontFamily: fonts.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.ink[300],
    marginTop: 6,
  },
  gaugeLabel: {
    fontFamily: fonts.bold,
    fontSize: 8.5,
    letterSpacing: 0.8,
    color: colors.brand[200],
    marginTop: 4,
  },
  heroDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 14 },
  heroMetrics: { flexDirection: 'row', alignItems: 'flex-start' },
  heroMetric: { flex: 1, minWidth: 0, paddingRight: 6 },
  heroMetricDivider: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.12)', marginRight: 10 },
  heroMetricLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 1.1,
    color: colors.ink[300],
    marginBottom: 4,
  },
  heroMetricValue: {
    fontFamily: fonts.extrabold,
    fontSize: 19,
    lineHeight: 24,
    letterSpacing: -0.4,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  heroMetricUnit: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.brand[200], letterSpacing: 0 },
  pumpRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 5 },
  pumpNumber: {
    fontFamily: fonts.extrabold,
    fontSize: 50,
    lineHeight: 54,
    letterSpacing: -1.6,
    color: colors.white,
    fontVariant: ['tabular-nums'],
  },
  pumpUnit: { fontFamily: fonts.bold, fontSize: 20, color: colors.white, marginRight: 4 },
  pumpSmall: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    color: colors.brand[200],
    fontVariant: ['tabular-nums'],
  },
  pumpSmallUnit: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink[300] },
  pumpSubtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink[300],
    marginTop: 8,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    padding: 16,
    marginTop: 14,
    ...shadows.card,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 10 },
  cardTitle: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 23, letterSpacing: -0.2, color: colors.ink[900] },
  cardSubtitle: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.ink[500], marginTop: 2 },
  balancePill: {
    backgroundColor: colors.brand[50],
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  balancePillIdle: { backgroundColor: colors.ink[100] },
  balancePillText: { fontFamily: fonts.bold, fontSize: 13, color: colors.brand[700] },
  balancePillTextIdle: { color: colors.ink[500], fontSize: 11.5 },
  massPlaceholder: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.ink[200],
    borderRadius: radius.md,
    padding: 20,
    alignItems: 'center',
  },
  massPlaceholderText: {
    fontFamily: fonts.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.ink[500],
    textAlign: 'center',
  },
  tileRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  prefillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: colors.brand[100],
    backgroundColor: colors.brand[50],
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  prefillText: { fontFamily: fonts.bold, fontSize: 12, color: colors.brand[700] },
  fieldGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  fieldCell: { flexGrow: 1, flexBasis: '46%', minWidth: 140 },
  prefillInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingVertical: 6,
  },
  prefillInlineText: { flex: 1, fontFamily: fonts.semibold, fontSize: 12.5, color: colors.brand[700] },
  calcButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: radius.md + 2,
    backgroundColor: colors.brand[600],
    marginTop: 10,
    shadowColor: colors.brand[700],
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  calcButtonText: { fontFamily: fonts.bold, fontSize: 15, color: colors.white },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  savedText: { flex: 1, fontFamily: fonts.medium, fontSize: 12, lineHeight: 17, color: colors.green[700] },
  chemicalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    padding: 14,
    marginTop: 14,
    ...shadows.card,
  },
  flaskTile: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.brand[50],
    alignItems: 'center',
    justifyContent: 'center',
  },
  chemicalText: { flex: 1, minWidth: 0 },
  chemicalName: { fontFamily: fonts.bold, fontSize: 15.5, letterSpacing: -0.1, color: colors.ink[900] },
  chemicalMeta: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.ink[500], marginTop: 3 },
  sectionEyebrow: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    letterSpacing: 1.3,
    color: colors.ink[500],
  },
  basisLabel: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    letterSpacing: 1.2,
    color: colors.ink[500],
    marginTop: 10,
    marginBottom: 6,
  },
  outputsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    marginBottom: 10,
    gap: 8,
  },
  rangeLabel: { fontFamily: fonts.bold, fontSize: 12.5 },
  outputGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  outputTile: { flexBasis: '46%', flexGrow: 1, minWidth: 140 },
});
