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
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  Factory,
  Lock,
  FilePenLine,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react-native';
import {
  FEED_SOURCE_LABELS,
  SAMPLE_POINTS,
  SAMPLE_POINT_LABELS,
  createReadingSchema,
  type SamplePoint,
  type WaterQualityParameter,
} from '@ro-wise/shared';
import { Alert, ErrorState, Spinner } from '@/components/ui/Feedback';
import { PlantSwitcher } from '@/components/layout/PlantSwitcher';
import { Button } from '@/components/ui/Button';
import { ScreenHeader } from '@/components/ui/Header';
import { SAMPLE_POINT_VISUALS } from '@/components/ui/SamplePointBadge';
import { Screen } from '@/components/ui/Screen';
import { SheetSelect } from '@/components/ui/SheetSelect';
import { StatusPill } from '@/components/ui/StatusPill';
import { DateTimePickerSheet } from '@/components/ui/DateTimePickerSheet';
import { TextField } from '@/components/ui/TextField';
import { usePlantPermission } from '@/features/auth/hooks';
import { usePlantContext } from '@/features/plants/hooks';
import { useCreateReadingMutation, useListParametersQuery } from '@/features/water-quality/api';
import { ApiError, fieldErrorsFrom, zodFieldErrors } from '@/lib/errors';
import { formatDate, formatNumber, formatTime } from '@/lib/format';
import { colors, fonts, radius, shadows } from '@/theme';

interface Row {
  key: string;
  parameterId: string;
  value: string;
}

type ReadingStatusInput = 'draft' | 'final';

const DEFAULT_CODES = ['PH', 'TDS'];

function feedLabel(source: keyof typeof FEED_SOURCE_LABELS): string {
  return FEED_SOURCE_LABELS[source].split(' (')[0] ?? FEED_SOURCE_LABELS[source];
}

function boundsText(parameter: WaterQualityParameter): string | null {
  const { minAllowed, maxAllowed } = parameter;
  if (minAllowed === null && maxAllowed === null) return null;
  const left = minAllowed === null ? '—' : formatNumber(minAllowed, 2);
  const right = maxAllowed === null ? '—' : formatNumber(maxAllowed, 2);
  return `${left}–${right}`;
}

function validateValue(
  parameter: WaterQualityParameter,
  raw: string
): { tone: 'ok' | 'warn' | 'error' | 'idle'; text: string } {
  const bounds = boundsText(parameter);
  const trimmed = raw.trim();
  if (trimmed === '') {
    return {
      tone: 'idle',
      text: bounds ? `Awaiting value · plausible ${bounds}` : 'Awaiting value',
    };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { tone: 'error', text: 'Enter a number' };
  const lowBad = parameter.minAllowed !== null && value < parameter.minAllowed;
  const highBad = parameter.maxAllowed !== null && value > parameter.maxAllowed;
  if (lowBad || highBad) {
    return {
      tone: 'warn',
      text: bounds ? `Outside plausible ${bounds}` : 'Outside plausible range',
    };
  }
  return { tone: 'ok', text: bounds ? `In range · plausible ${bounds}` : 'In range' };
}

/** Record a laboratory reading: header, sample point, timestamp and measurements. */
export function RecordReadingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { plants, selected, selectPlant, effectivePlantId, isLoading: loadingPlants, isError: plantError, refetch: retryPlants } = usePlantContext();
  const canCreate = usePlantPermission(effectivePlantId, 'reading:create');

  const { data: parameters, isLoading: parametersLoading, isError: parametersError, refetch } =
    useListParametersQuery(undefined, { skip: !canCreate });
  const [createReading, { isLoading: saving }] = useCreateReadingMutation();

  const [samplePoint, setSamplePoint] = useState<SamplePoint>('permeate');
  const [sampledAt, setSampledAt] = useState(() => new Date());
  const [status, setStatus] = useState<ReadingStatusInput>('final');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [topError, setTopError] = useState<string | null>(null);
  const [lineError, setLineError] = useState<string | null>(null);

  const [plantSheet, setPlantSheet] = useState(false);
  const [parameterSheet, setParameterSheet] = useState(false);
  const [dateSheet, setDateSheet] = useState(false);

  const seeded = useRef(false);

  const parameterById = useMemo(
    () => new Map((parameters ?? []).map((parameter) => [parameter.id, parameter])),
    [parameters]
  );
  const usedIds = useMemo(() => new Set(rows.map((row) => row.parameterId)), [rows]);
  const availableParameters = useMemo(
    () =>
      (parameters ?? [])
        .filter((parameter) => !usedIds.has(parameter.id))
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [parameters, usedIds]
  );

  // Seed pH and TDS once the parameter master arrives (the two routine field tests).
  useEffect(() => {
    if (seeded.current || !parameters || parameters.length === 0) return;
    seeded.current = true;
    const defaults = DEFAULT_CODES.map((code) =>
      parameters.find((parameter) => parameter.code === code)
    ).filter((parameter): parameter is WaterQualityParameter => Boolean(parameter));
    const seed = defaults.length > 0 ? defaults : parameters.slice(0, 2);
    setRows(
      seed.map((parameter, index) => ({
        key: `${parameter.id}-${index}`,
        parameterId: parameter.id,
        value: '',
      }))
    );
  }, [parameters]);

  function addParameter(parameterId: string) {
    setRows((current) => [
      ...current,
      { key: `${parameterId}-${Date.now()}`, parameterId, value: '' },
    ]);
    setParameterSheet(false);
  }

  function setValue(key: string, value: string) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, value } : row)));
    if (rowErrors[key]) {
      setRowErrors((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  }

  function removeRow(key: string) {
    setRows((current) => current.filter((row) => row.key !== key));
    if (rowErrors[key]) {
      setRowErrors((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  }

  async function submit() {
    setTopError(null);
    setLineError(null);
    setRowErrors({});

    if (!effectivePlantId) {
      setTopError('Select a plant before saving the reading.');
      return;
    }

    const payload = {
      plantId: effectivePlantId,
      samplePoint,
      sampledAt: sampledAt.toISOString(),
      status,
      notes: notes.trim() ? notes.trim() : undefined,
      items: rows.map((row) => {
        const parameter = parameterById.get(row.parameterId);
        return {
          parameterId: row.parameterId,
          value: row.value.trim() === '' ? Number.NaN : row.value.trim(),
          unit: parameter?.canonicalUnit ?? '',
        };
      }),
    };

    const parsed = createReadingSchema.safeParse(payload);
    if (!parsed.success) {
      const fields = zodFieldErrors(parsed.error.issues);
      const nextRowErrors: Record<string, string> = {};
      let nextLineError: string | null = null;
      for (const [path, message] of Object.entries(fields)) {
        if (path.startsWith('items.')) {
          const [, indexText, ...rest] = path.split('.');
          const row = rows[Number(indexText)];
          if (row && rest[0] === 'value') nextRowErrors[row.key] = message;
          else nextLineError ??= message;
        }
      }
      const general =
        fields.plantId ??
        fields.samplePoint ??
        fields.sampledAt ??
        fields.status ??
        fields.notes ??
        fields.items;
      setRowErrors(nextRowErrors);
      setLineError(nextLineError);
      if (general) setTopError(general);
      else if (Object.keys(nextRowErrors).length > 0) {
        setTopError('Check the highlighted measurement values.');
      }
      return;
    }

    try {
      const created = await createReading(parsed.data).unwrap();
      router.replace(`/reading/${created.id}`);
    } catch (caught) {
      const fields = fieldErrorsFrom(caught);
      const nextRowErrors: Record<string, string> = {};
      for (const [path, message] of Object.entries(fields)) {
        if (path.startsWith('items.')) {
          const [, indexText] = path.split('.');
          const row = rows[Number(indexText)];
          if (row) nextRowErrors[row.key] = message;
        }
      }
      setRowErrors(nextRowErrors);
      const general =
        fields.plantId ?? fields.items ?? fields.sampledAt ?? fields.notes ?? fields.status;
      setTopError(general ?? ApiError.from(caught).message);
    }
  }

  if (!canCreate) {
    return (
      <Screen edges={['top']}>
        <ScreenHeader title="Record a reading" backIcon="close" />
        <View style={styles.stateWrap}>
          {loadingPlants ? <Spinner label="Loading plants" /> : plantError ? (
            <ErrorState message="Could not load plants." onRetry={retryPlants} />
          ) : (
            <>
              <PlantSwitcher plants={plants} selected={selected} onSelect={selectPlant} />
              <Alert tone="info">Choose a plant where you can record readings.</Alert>
            </>
          )}
        </View>
      </Screen>
    );
  }

  const activePlant = selected;

  return (
    <Screen edges={['top']} testID="record-reading-screen">
      <ScreenHeader
        title="Record a reading"
        backIcon="close"
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/quality'))}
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
          {topError ? (
            <Alert tone="danger" testID="reading-form-error">
              {topError}
            </Alert>
          ) : null}

          <Pressable
            testID="reading-plant"
            accessibilityRole="button"
            accessibilityLabel="Change plant"
            onPress={() => plants.length > 0 && setPlantSheet(true)}
            style={({ pressed }) => [styles.plantCard, pressed && styles.pressed]}
          >
            <View style={styles.plantIcon}>
              <Factory size={22} color={colors.ink[500]} strokeWidth={1.9} />
            </View>
            <View style={styles.plantText}>
              <Text style={styles.plantName} numberOfLines={1}>
                {activePlant ? activePlant.name : 'No plant in scope'}
              </Text>
              <Text style={styles.plantMeta} numberOfLines={1}>
                {activePlant
                  ? [
                      activePlant.code,
                      feedLabel(activePlant.feedSource),
                      activePlant.designCapacityM3h
                        ? `${formatNumber(activePlant.designCapacityM3h, 1)} m³/h`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'An administrator must assign you to a plant'}
              </Text>
            </View>
            <StatusPill
              label={status === 'final' ? 'Final' : 'Draft'}
              tone={status === 'final' ? 'success' : 'warning'}
            />
          </Pressable>

          <Text style={styles.sectionLabel}>SAMPLE POINT</Text>
          <View style={styles.pointGrid}>
            {SAMPLE_POINTS.map((point) => {
              const visual = SAMPLE_POINT_VISUALS[point];
              const Icon = visual.icon;
              const active = point === samplePoint;
              return (
                <Pressable
                  key={point}
                  testID={`point-${point}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setSamplePoint(point)}
                  style={[styles.pointChip, active && styles.pointChipActive]}
                >
                  <Icon
                    size={15}
                    color={active ? colors.white : visual.color}
                    strokeWidth={2}
                  />
                  <Text
                    style={[styles.pointChipText, active && styles.pointChipTextActive]}
                    numberOfLines={1}
                  >
                    {SAMPLE_POINT_LABELS[point]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.twoCol}>
            <Pressable
              testID="reading-sampled-at"
              accessibilityRole="button"
              accessibilityLabel="Change sampling time"
              onPress={() => setDateSheet(true)}
              style={({ pressed }) => [styles.metaCard, pressed && styles.pressed]}
            >
              <Text style={styles.metaLabel}>SAMPLED AT</Text>
              <View style={styles.metaRow}>
                <Text style={styles.metaValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78}>
                  {formatDate(sampledAt)} · {formatTime(sampledAt)}
                </Text>
                <Calendar size={16} color={colors.ink[400]} />
              </View>
            </Pressable>

            <Pressable
              testID="reading-status-toggle"
              accessibilityRole="button"
              accessibilityLabel="Toggle draft or final"
              onPress={() => setStatus((current) => (current === 'final' ? 'draft' : 'final'))}
              style={({ pressed }) => [styles.metaCard, pressed && styles.pressed]}
            >
              <Text style={styles.metaLabel}>STATUS</Text>
              <View style={styles.metaRow}>
                <View style={styles.statusLeft}>
                  {status === 'final' ? (
                    <Lock size={15} color={colors.ink[800]} />
                  ) : (
                    <FilePenLine size={15} color={colors.amber[600]} />
                  )}
                  <Text style={styles.metaValue}>{status === 'final' ? 'Final' : 'Draft'}</Text>
                </View>
                <Text
                  style={[
                    styles.statusHint,
                    { color: status === 'final' ? colors.green[700] : colors.amber[600] },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {status === 'final' ? 'Locks on save' : 'Editable later'}
                </Text>
              </View>
            </Pressable>
          </View>

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Measurements</Text>
            <Text style={styles.sectionCount}>
              {rows.length} {rows.length === 1 ? 'parameter' : 'parameters'}
            </Text>
          </View>

          {parametersLoading ? (
            <View style={styles.loadingBox}>
              <Text style={styles.loadingText}>Loading parameters…</Text>
            </View>
          ) : parametersError ? (
            <ErrorState
              title="Parameter master unavailable"
              message="The parameter list could not be loaded from the server."
              onRetry={() => void refetch()}
            />
          ) : (
            <View style={styles.measureCard}>
              {rows.length === 0 ? (
                <View style={styles.emptyMeasure}>
                  <Text style={styles.emptyMeasureText}>
                    No parameters yet. Add the first one below.
                  </Text>
                </View>
              ) : (
                rows.map((row, index) => {
                  const parameter = parameterById.get(row.parameterId);
                  if (!parameter) return null;
                  const state = validateValue(parameter, row.value);
                  const error = rowErrors[row.key];
                  const hintColor =
                    state.tone === 'ok'
                      ? colors.green[700]
                      : state.tone === 'warn'
                        ? colors.amber[700]
                        : state.tone === 'error'
                          ? colors.red[600]
                          : colors.ink[400];
                  return (
                    <View
                      key={row.key}
                      style={[styles.measureRow, index > 0 && styles.measureDivider]}
                    >
                      <View style={styles.measureInfo}>
                        <Text style={styles.measureName}>{parameter.name}</Text>
                        <View style={styles.hintRow}>
                          {state.tone === 'ok' ? (
                            <Check size={12} color={colors.green[600]} strokeWidth={2.6} />
                          ) : state.tone === 'warn' || state.tone === 'error' ? (
                            <AlertTriangle size={12} color={colors.amber[600]} />
                          ) : null}
                          <Text
                            style={[
                              styles.hintText,
                              { color: error ? colors.red[600] : hintColor },
                              state.tone === 'ok' && !error && styles.hintTextOk,
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.85}
                          >
                            {error ?? state.text}
                          </Text>
                        </View>
                      </View>

                      <View style={[styles.valueBox, error && styles.valueBoxError]}>
                        <Text style={styles.valueUnit} numberOfLines={1}>
                          {parameter.canonicalUnit}
                        </Text>
                        <TextInput
                          testID={`measurement-${parameter.code}`}
                          accessibilityLabel={`${parameter.name} value`}
                          value={row.value}
                          onChangeText={(value) => setValue(row.key, value)}
                          placeholder="—"
                          placeholderTextColor={colors.ink[300]}
                          keyboardType="decimal-pad"
                          inputMode="decimal"
                          style={styles.valueInput}
                          maxLength={16}
                        />
                      </View>

                      {rows.length > 1 ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${parameter.name}`}
                          onPress={() => removeRow(row.key)}
                          hitSlop={8}
                          style={styles.removeButton}
                        >
                          <X size={15} color={colors.ink[400]} />
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })
              )}
            </View>
          )}

          {lineError ? (
            <Text style={styles.lineError} testID="reading-items-error">
              {lineError}
            </Text>
          ) : null}

          <Pressable
            testID="add-parameter"
            accessibilityRole="button"
            onPress={() => setParameterSheet(true)}
            disabled={availableParameters.length === 0}
            style={({ pressed }) => [
              styles.addButton,
              pressed && styles.pressed,
              availableParameters.length === 0 && { opacity: 0.5 },
            ]}
          >
            <Plus size={18} color={colors.brand[700]} strokeWidth={2.3} />
            <Text style={styles.addButtonText}>
              {availableParameters.length === 0 && (parameters?.length ?? 0) > 0
                ? 'All parameters added'
                : 'Add another parameter'}
            </Text>
          </Pressable>

          <TextField
            testID="reading-notes"
            label="NOTES"
            value={notes}
            onChangeText={setNotes}
            placeholder="Routine morning round"
            multiline
            maxLength={1000}
            autoCapitalize="sentences"
            autoCorrect
          />

          <View style={styles.footRow}>
            <ShieldCheck size={15} color={colors.ink[400]} />
            <Text style={styles.footText}>
              Values are validated against the parameter master again on save.
            </Text>
          </View>
        </ScrollView>

        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/quality'))}
            style={styles.cancel}
            hitSlop={8}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
          <Button
            testID="save-reading"
            title={status === 'final' ? 'Save final reading' : 'Save draft reading'}
            size="lg"
            iconRight={<ArrowRight size={18} color={colors.white} />}
            onPress={() => void submit()}
            loading={saving}
            style={styles.saveButton}
          />
        </View>
      </KeyboardAvoidingView>

      <SheetSelect
        visible={plantSheet}
        title="Select plant"
        options={plants.map((plant) => ({
          value: plant.id,
          label: plant.name,
          description: `${plant.code}${plant.location ? ` · ${plant.location}` : ''}`,
        }))}
        selected={effectivePlantId}
        onSelect={selectPlant}
        onClose={() => setPlantSheet(false)}
        testID="reading-plant-sheet"
      />

      <SheetSelect
        visible={parameterSheet}
        title="Add a parameter"
        options={availableParameters.map((parameter) => ({
          value: parameter.id,
          label: parameter.name,
          description: `${parameter.code} · ${parameter.canonicalUnit}${
            boundsText(parameter) ? ` · plausible ${boundsText(parameter)}` : ''
          }`,
        }))}
        onSelect={addParameter}
        onClose={() => setParameterSheet(false)}
        emptyText="Every parameter in the master is already on this reading"
        testID="parameter-sheet"
      />

      <DateTimePickerSheet
        visible={dateSheet}
        value={sampledAt}
        maximum={new Date(Date.now() + 5 * 60 * 1000)}
        onConfirm={(next) => {
          setSampledAt(next);
          setDateSheet(false);
        }}
        onClose={() => setDateSheet(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stateWrap: { paddingHorizontal: 16, paddingTop: 16 },
  scroll: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 26 },
  pressed: { opacity: 0.8 },
  plantCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    padding: 14,
    marginBottom: 18,
    ...shadows.card,
  },
  plantIcon: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.ink[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  plantText: { flex: 1, minWidth: 0 },
  plantName: {
    fontFamily: fonts.bold,
    fontSize: 17,
    letterSpacing: -0.2,
    color: colors.ink[900],
  },
  plantMeta: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.ink[500], marginTop: 3 },
  sectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    letterSpacing: 1.4,
    color: colors.ink[500],
    marginBottom: 9,
  },
  pointGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  pointChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.ink[200],
    ...shadows.card,
  },
  pointChipActive: { backgroundColor: colors.ink[900], borderColor: colors.ink[900] },
  pointChipText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.ink[700] },
  pointChipTextActive: { color: colors.white },
  twoCol: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  metaCard: {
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
  metaLabel: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    letterSpacing: 1.1,
    color: colors.ink[500],
    marginBottom: 6,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  metaValue: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 14.5, color: colors.ink[900] },
  statusLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  statusHint: { fontFamily: fonts.bold, fontSize: 11.5, flexShrink: 0 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 19, letterSpacing: -0.3, color: colors.ink[900] },
  sectionCount: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink[500] },
  loadingBox: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    padding: 20,
    alignItems: 'center',
  },
  loadingText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink[500] },
  measureCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    ...shadows.card,
  },
  emptyMeasure: { padding: 18, alignItems: 'center' },
  emptyMeasureText: { fontFamily: fonts.regular, fontSize: 13, color: colors.ink[500] },
  measureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 8,
  },
  measureDivider: { borderTopWidth: 1, borderTopColor: colors.ink[100] },
  measureInfo: { flex: 1, minWidth: 0 },
  measureName: { fontFamily: fonts.bold, fontSize: 15.5, letterSpacing: -0.1, color: colors.ink[900] },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  hintText: { fontFamily: fonts.medium, fontSize: 12, flexShrink: 1 },
  hintTextOk: { fontFamily: fonts.semibold },
  valueBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    width: 118,
    flexShrink: 0,
    borderRadius: radius.md,
    backgroundColor: colors.ink[50],
    borderWidth: 1,
    borderColor: colors.ink[200],
    paddingHorizontal: 10,
    height: 46,
  },
  valueBoxError: { borderColor: colors.red[500], backgroundColor: colors.red[50] },
  valueUnit: { fontFamily: fonts.medium, fontSize: 11, color: colors.ink[500], maxWidth: 38 },
  valueInput: {
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.ink[900],
    paddingVertical: 6,
    fontVariant: ['tabular-nums'],
  },
  removeButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink[50],
  },
  lineError: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.red[600],
    marginTop: 8,
    marginHorizontal: 4,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 50,
    borderRadius: radius.md + 2,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.ink[300],
    marginTop: 12,
    marginBottom: 20,
  },
  addButtonText: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.brand[700] },
  footRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, marginTop: 10, paddingHorizontal: 2 },
  footText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.ink[500] },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.ink[50],
    borderTopWidth: 1,
    borderTopColor: colors.ink[200],
  },
  cancel: { paddingHorizontal: 14, height: 50, justifyContent: 'center' },
  cancelText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink[700] },
  saveButton: { flex: 1 },
});
