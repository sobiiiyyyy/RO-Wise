import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  Check,
  CircleAlert,
  FileText,
  MoreHorizontal,
  ShieldCheck,
  X,
} from 'lucide-react-native';
import {
  READING_STATUS_LABELS,
  SAMPLE_POINT_LABELS,
  unitLabel,
  type ReadingDetail,
  type ReadingItem,
  type ReadingStatus,
} from '@ro-wise/shared';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Alert, DarkNote, ErrorState, Spinner } from '@/components/ui/Feedback';
import { RoundIconButton, ScreenHeader } from '@/components/ui/Header';
import { SamplePointBadge } from '@/components/ui/SamplePointBadge';
import { Screen } from '@/components/ui/Screen';
import { SheetSelect } from '@/components/ui/SheetSelect';
import { StatusPill, type PillTone } from '@/components/ui/StatusPill';
import { TextField } from '@/components/ui/TextField';
import { ApiError } from '@/lib/errors';
import { useCurrentUser, usePlantPermission } from '@/features/auth/hooks';
import { useGetReadingQuery, useListParametersQuery, useUpdateReadingMutation, useVoidReadingMutation } from '@/features/water-quality/api';
import { VoidReadingSheet } from '@/features/water-quality/components/VoidReadingSheet';
import { formatDateTime, formatNumber } from '@/lib/format';
import { colors, fonts, radius, shadows } from '@/theme';

const STATUS_TONE: Record<ReadingStatus, PillTone> = {
  final: 'success',
  draft: 'warning',
  void: 'neutral',
};

/** Full measurement record for one reading, with the append-only void action. */
export function ReadingDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string }>();
  const readingId = Array.isArray(params.id) ? params.id[0] : params.id;

  const { data: reading, isLoading, isError, refetch } = useGetReadingQuery(readingId ?? '', {
    skip: !readingId,
  });
  const { data: parameters } = useListParametersQuery();
  const [voidReading, { isLoading: voiding }] = useVoidReadingMutation();
  const canVoid = usePlantPermission(reading?.plantId, 'reading:void');

  const user = useCurrentUser();
  const canUpdate = usePlantPermission(reading?.plantId, 'reading:update');
  const [actionsOpen, setActionsOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voided, setVoided] = useState(false);

  const decimalsByParameter = useMemo(
    () => new Map((parameters ?? []).map((parameter) => [parameter.id, parameter.decimals])),
    [parameters]
  );

  const outOfRange = reading?.items.filter((item) => !item.withinRange).length ?? 0;
  const canActuallyVoid = canVoid && !!reading && reading.status !== 'void';

  async function submitVoid(reason: string) {
    if (!readingId) return;
    await voidReading({ id: readingId, body: { reason } }).unwrap();
    setVoidOpen(false);
    setVoided(true);
  }

  return (
    <Screen edges={['top']} testID="reading-detail-screen">
      <ScreenHeader
        title="Reading detail"
        right={
          <RoundIconButton
            accessibilityLabel="Reading actions"
            testID="reading-actions"
            onPress={() => setActionsOpen(true)}
          >
            <MoreHorizontal size={20} color={colors.ink[800]} />
          </RoundIconButton>
        }
      />

      {isLoading ? (
        <Card style={styles.stateCard}>
          <Spinner label="Loading reading…" />
        </Card>
      ) : isError || !reading ? (
        <View style={styles.stateCard}>
          <ErrorState
            title="Reading unavailable"
            message="The reading may not exist or sits outside the plants you belong to."
            onRetry={() => void refetch()}
          />
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
            {reading.status === 'draft' && canUpdate && (canVoid || reading.recordedBy.id === user?.id) && <DraftEditor key={reading.id} reading={reading} />}
            {voided && reading.status === 'void' ? (
              <Alert tone="success" testID="void-success">
                Reading voided. The original values and your reason stay in the audit trail.
              </Alert>
            ) : null}

            <Card>
              <View style={styles.heroRow}>
                <SamplePointBadge samplePoint={reading.samplePoint} size={56} />
                <View style={styles.heroText}>
                  <Text style={styles.heroTitle} numberOfLines={2}>
                    {SAMPLE_POINT_LABELS[reading.samplePoint]}
                  </Text>
                  <Text style={styles.heroSubtitle} numberOfLines={1}>
                    {reading.plantName} · {reading.plantCode}
                  </Text>
                </View>
                <StatusPill
                  label={READING_STATUS_LABELS[reading.status]}
                  tone={STATUS_TONE[reading.status]}
                />
              </View>

              <View style={styles.divider} />

              <View style={styles.metaRow}>
                <View style={styles.metaCol}>
                  <Text style={styles.metaLabel}>SAMPLED AT</Text>
                  <Text style={styles.metaValue}>{formatDateTime(reading.sampledAt)}</Text>
                </View>
                <View style={styles.metaCol}>
                  <Text style={styles.metaLabel}>RECORDED BY</Text>
                  <Text style={styles.metaValue} numberOfLines={1}>
                    {reading.recordedBy.fullName}
                  </Text>
                </View>
              </View>

              {reading.notes ? (
                <View style={styles.notesBox}>
                  <FileText size={16} color={colors.brand[600]} style={styles.notesIcon} />
                  <Text style={styles.notesText}>{reading.notes}</Text>
                </View>
              ) : null}

              {reading.status === 'void' && reading.voidReason ? (
                <View style={styles.voidBox}>
                  <CircleAlert size={16} color={colors.red[600]} style={styles.notesIcon} />
                  <Text style={styles.voidText}>Voided: {reading.voidReason}</Text>
                </View>
              ) : null}
            </Card>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Measurements</Text>
              <Text
                style={[
                  styles.sectionMeta,
                  { color: outOfRange === 0 ? colors.green[700] : colors.amber[700] },
                ]}
              >
                {reading.items.length} {reading.items.length === 1 ? 'value' : 'values'} ·{' '}
                {outOfRange === 0 ? 'all in range' : `${outOfRange} out of range`}
              </Text>
            </View>

            <View style={styles.grid}>
              {reading.items.map((item) => (
                <MeasurementCard
                  key={item.parameterId}
                  item={item}
                  decimals={decimalsByParameter.get(item.parameterId)}
                />
              ))}
            </View>

            {reading.status === 'final' ? (
              <View style={styles.noteBlock}>
                <DarkNote
                  title="Immutable record"
                  icon={<ShieldCheck size={18} color={colors.brand[300]} />}
                >
                  A final reading cannot be edited. Corrections are a void plus a new reading — both
                  stay in the audit trail.
                </DarkNote>
              </View>
            ) : reading.status === 'draft' ? (
              <View style={styles.noteBlock}>
                <Alert tone="info" title="Draft reading">
                  The author or a plant manager can edit the measurements before saving this reading as final.
                </Alert>
              </View>
            ) : (
              <View style={styles.noteBlock}>
                <Alert tone="warning" title="Voided reading">
                  This record is kept for the audit trail and is excluded from final results.
                </Alert>
              </View>
            )}
          </ScrollView>

          <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            {canActuallyVoid ? (
              <Button
                testID="void-reading-button"
                title="Void reading"
                variant="danger-outline"
                icon={<X size={17} color={colors.danger} />}
                onPress={() => setVoidOpen(true)}
                style={styles.barButton}
              />
            ) : null}
            <Button
              title="Close"
              variant={canActuallyVoid ? 'outline' : 'dark'}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/quality'))}
              style={styles.barButton}
            />
          </View>

          <SheetSelect
            visible={actionsOpen}
            title="Reading actions"
            options={
              canActuallyVoid
                ? [
                    {
                      value: 'void',
                      label: 'Void reading',
                      description: 'Keeps the record in the audit trail and asks for a reason',
                    },
                  ]
                : []
            }
            emptyText={
              reading.status === 'void'
                ? 'This reading is already voided'
                : 'No actions are available for this reading'
            }
            onSelect={(value) => {
              if (value === 'void') setVoidOpen(true);
            }}
            onClose={() => setActionsOpen(false)}
          />

          <VoidReadingSheet
            visible={voidOpen}
            loading={voiding}
            onClose={() => setVoidOpen(false)}
            onSubmit={submitVoid}
          />
        </>
      )}
    </Screen>
  );
}

function MeasurementCard({ item, decimals }: { item: ReadingItem; decimals: number | undefined }) {
  const valueText =
    decimals !== undefined && decimals > 0
      ? item.value.toFixed(decimals)
      : formatNumber(item.value, decimals ?? 2);

  const bounds =
    item.minAllowed !== null || item.maxAllowed !== null
      ? `Plausible ${item.minAllowed === null ? '—' : formatNumber(item.minAllowed, 0)}–${
          item.maxAllowed === null ? '—' : formatNumber(item.maxAllowed, 0)
        }`
      : 'No plausibility bounds';

  return (
    <View style={styles.measureCard}>
      <View style={styles.measureTop}>
        <Text style={styles.measureName} numberOfLines={2}>
          {item.name}
        </Text>
        <View style={[styles.measureBadge, !item.withinRange && styles.measureBadgeWarn]}>
          {item.withinRange ? (
            <Check size={13} color={colors.green[600]} strokeWidth={2.6} />
          ) : (
            <AlertTriangle size={13} color={colors.amber[600]} />
          )}
        </View>
      </View>
      <View style={styles.measureValueRow}>
        <Text style={styles.measureValue} numberOfLines={1} adjustsFontSizeToFit>
          {valueText}
        </Text>
        <Text style={styles.measureUnit}>{unitLabel(item.unit)}</Text>
      </View>
      <Text style={styles.measureBounds} numberOfLines={1}>
        {bounds}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stateCard: { marginHorizontal: 16, marginTop: 12 },
  scroll: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 24 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroText: { flex: 1, minWidth: 0 },
  heroTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 23,
    lineHeight: 28,
    letterSpacing: -0.5,
    color: colors.ink[900],
  },
  heroSubtitle: { fontFamily: fonts.regular, fontSize: 13, color: colors.ink[500], marginTop: 3 },
  divider: { height: 1, backgroundColor: colors.ink[100], marginVertical: 14 },
  metaRow: { flexDirection: 'row', gap: 12 },
  metaCol: { flex: 1 },
  metaLabel: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    letterSpacing: 1.2,
    color: colors.ink[500],
    marginBottom: 4,
  },
  metaValue: { fontFamily: fonts.semibold, fontSize: 13.5, lineHeight: 19, color: colors.ink[900] },
  notesBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.brand[50],
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 14,
  },
  notesIcon: { marginRight: 8, marginTop: 1 },
  notesText: { flex: 1, fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, color: colors.ink[800] },
  voidBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.red[50],
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  voidText: { flex: 1, fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, color: colors.red[700] },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 20,
    marginBottom: 10,
  },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink[900] },
  sectionMeta: { fontFamily: fonts.semibold, fontSize: 12.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  measureCard: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 150,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.ink[200],
    padding: 12,
    ...shadows.card,
  },
  measureTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 },
  measureName: { flex: 1, fontFamily: fonts.semibold, fontSize: 12.5, lineHeight: 17, color: colors.ink[600] },
  measureBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.green[50],
    alignItems: 'center',
    justifyContent: 'center',
  },
  measureBadgeWarn: { backgroundColor: colors.amber[50] },
  measureValueRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 8 },
  measureValue: {
    fontFamily: fonts.extrabold,
    fontSize: 24,
    lineHeight: 29,
    letterSpacing: -0.6,
    color: colors.ink[900],
    fontVariant: ['tabular-nums'],
  },
  measureUnit: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.ink[500], marginLeft: 4 },
  measureBounds: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.ink[400], marginTop: 6 },
  noteBlock: { marginTop: 18 },
  bottomBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.ink[50],
    borderTopWidth: 1,
    borderTopColor: colors.ink[200],
  },
  barButton: { flex: 1 },
});

function DraftEditor({ reading }: { reading: ReadingDetail }) {
  const [update, { isLoading }] = useUpdateReadingMutation();
  const [notes, setNotes] = useState(reading.notes ?? '');
  const [values, setValues] = useState(reading.items.map(item => String(item.value)));
  const [message, setMessage] = useState('');
  async function saveDraft(finalize: boolean) {
    const items = reading.items.map((item, index) => ({
      parameterId: item.parameterId, unit: item.unit, value: Number(values[index]),
    }));
    if (values.some(value => !value.trim()) || items.some(item => !Number.isFinite(item.value))) {
      setMessage('Enter a number for each measurement.');
      return;
    }
    try {
      await update({ id: reading.id, changes: { notes, items, ...(finalize ? { status: 'final' as const } : {}) } }).unwrap();
      setMessage('Draft saved.');
    } catch (error) {
      setMessage(ApiError.from(error).message);
    }
  }


  return <View style={{ gap: 10 }}>
    {reading.items.map((item, index) => <TextField key={item.parameterId} label={item.name + ' (' + unitLabel(item.unit) + ')'}
      value={values[index] ?? ''} keyboardType="decimal-pad"
      onChangeText={text => setValues(previous => previous.map((value, i) => i === index ? text : value))} />)}
    <TextField label="Draft notes" value={notes} maxLength={1000} onChangeText={setNotes} />
    {message ? <Text accessibilityRole="alert">{message}</Text> : null}
    <Button title="Save draft" variant="outline" disabled={isLoading} onPress={() => void saveDraft(false)} />
    <Button title="Save as final" disabled={isLoading} onPress={() => void saveDraft(true)} />
  </View>;
}
