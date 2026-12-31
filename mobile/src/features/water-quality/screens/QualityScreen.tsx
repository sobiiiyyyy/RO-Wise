import { useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Plus, Search, SlidersHorizontal, X } from 'lucide-react-native';
import {
  READING_STATUS_LABELS,
  SAMPLE_POINT_LABELS,
  SAMPLE_POINTS,
  type ReadingStatus,
  type ReadingSummary,
  type SamplePoint,
} from '@ro-wise/shared';
import { Card } from '@/components/ui/Card';
import { EmptyState, ErrorState, FootNote, Spinner } from '@/components/ui/Feedback';
import { PageHeader, RoundIconButton } from '@/components/ui/Header';
import { SamplePointBadge } from '@/components/ui/SamplePointBadge';
import { Screen } from '@/components/ui/Screen';
import { Chips, type SegmentOption } from '@/components/ui/Segmented';
import { StatusPill, type PillTone } from '@/components/ui/StatusPill';
import { usePlantPermission } from '@/features/auth/hooks';
import { usePlantContext } from '@/features/plants/hooks';
import { useListReadingsQuery } from '@/features/water-quality/api';
import { formatMonthHeading, formatShortDate, formatTime } from '@/lib/format';
import { colors, fonts, radius, shadows } from '@/theme';

type PointFilter = 'all' | SamplePoint;
type StatusFilter = 'all' | ReadingStatus;

const POINT_OPTIONS: SegmentOption<PointFilter>[] = [
  { value: 'all', label: 'All' },
  ...SAMPLE_POINTS.map((point) => ({ value: point as PointFilter, label: SAMPLE_POINT_LABELS[point] })),
];

const STATUS_OPTIONS: SegmentOption<StatusFilter>[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'final', label: 'Final' },
  { value: 'draft', label: 'Draft' },
  { value: 'void', label: 'Voided' },
];

const STATUS_TONE: Record<ReadingStatus, PillTone> = {
  final: 'success',
  draft: 'warning',
  void: 'neutral',
};

/** Laboratory register — every reading in scope for the selected plant. */
export function QualityScreen() {
  const router = useRouter();
  const {
    selected,
    effectivePlantId,
    isLoading: plantsLoading,
    isError: plantsError,
    refetch: refetchPlants,
  } = usePlantContext();
  const canCreate = usePlantPermission(effectivePlantId, 'reading:create');

  const [point, setPoint] = useState<PointFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { data, isLoading, isError, refetch } = useListReadingsQuery(
    {
      plantId: effectivePlantId,
      samplePoint: point === 'all' ? undefined : point,
      status: status === 'all' ? undefined : status,
      pageSize: 100,
    },
    { skip: !effectivePlantId }
  );

  const readings = data?.items ?? [];
  const total = data?.meta.total ?? readings.length;

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return readings;
    return readings.filter((reading) => {
      const haystack = [
        SAMPLE_POINT_LABELS[reading.samplePoint],
        reading.plantCode,
        reading.plantName,
        formatShortDate(reading.sampledAt),
        formatTime(reading.sampledAt),
        reading.recordedBy.fullName,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [readings, search]);

  const groups = useMemo(() => {
    const map = new Map<string, ReadingSummary[]>();
    for (const reading of filtered) {
      const key = formatMonthHeading(reading.sampledAt);
      const list = map.get(key) ?? [];
      list.push(reading);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [filtered]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([refetch(), refetchPlants()]);
    } finally {
      setRefreshing(false);
    }
  }

  const hasActiveFilter = point !== 'all' || status !== 'all' || search.trim().length > 0;

  return (
    <Screen testID="quality-screen">
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.brand[600]}
          />
        }
      >
        <PageHeader
          eyebrow="LABORATORY REGISTER"
          title="Water quality"
          subtitle={
            selected
              ? `${selected.name} · ${total} readings in scope`
              : 'Readings in your plants'
          }
          action={
            canCreate ? (
              <RoundIconButton
                variant="primary"
                accessibilityLabel="Record a reading"
                testID="add-reading"
                onPress={() => router.push('/reading/new')}
              >
                <Plus size={22} color={colors.white} strokeWidth={2.4} />
              </RoundIconButton>
            ) : undefined
          }
        />

        <View style={styles.searchRow}>
          <View style={styles.searchShell}>
            <Search size={18} color={colors.ink[400]} />
            <TextInput
              testID="quality-search"
              accessibilityLabel="Search readings"
              value={search}
              onChangeText={setSearch}
              placeholder="Search sample point or date…"
              placeholderTextColor={colors.ink[400]}
              style={styles.searchInput}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            {search.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear search"
                onPress={() => setSearch('')}
                hitSlop={8}
              >
                <X size={17} color={colors.ink[400]} />
              </Pressable>
            ) : null}
          </View>
          <RoundIconButton
            variant={showFilters ? 'dark' : 'light'}
            accessibilityLabel="Toggle filters"
            testID="toggle-filters"
            onPress={() => setShowFilters((current) => !current)}
          >
            <SlidersHorizontal size={19} color={showFilters ? colors.white : colors.ink[700]} />
          </RoundIconButton>
        </View>

        {showFilters ? (
          <View style={styles.filterBlock}>
            <Text style={styles.filterLabel}>STATUS</Text>
            <Chips options={STATUS_OPTIONS} value={status} onChange={setStatus} testID="status-chips" />
          </View>
        ) : null}

        <View style={styles.pointChips}>
          <Chips options={POINT_OPTIONS} value={point} onChange={setPoint} testID="point-chips" />
        </View>

        {plantsError ? (
          <ErrorState
            title="Could not load your plants"
            message="Check the connection and try again."
            onRetry={refetchPlants}
          />
        ) : plantsLoading || (isLoading && effectivePlantId) ? (
          <Card>
            <Spinner label="Loading readings…" />
          </Card>
        ) : isError ? (
          <ErrorState
            title="Could not load readings"
            message="The register did not come back from the server."
            onRetry={() => void refetch()}
          />
        ) : !selected ? (
          <Card>
            <EmptyState
              title="No plant in scope"
              description="An administrator must assign you to a plant before readings appear here."
            />
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <EmptyState
              title="No readings found"
              description={
                hasActiveFilter
                  ? 'Try clearing the search or filters to see more of the register.'
                  : 'Record the first water-quality reading for this plant.'
              }
              action={
                hasActiveFilter ? undefined : canCreate ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push('/reading/new')}
                    style={styles.emptyAction}
                  >
                    <Text style={styles.emptyActionText}>Record a reading</Text>
                  </Pressable>
                ) : undefined
              }
            />
          </Card>
        ) : (
          groups.map(([month, items]) => (
            <View key={month} style={styles.group}>
              <View style={styles.groupHeader}>
                <Text style={styles.groupTitle}>{month}</Text>
                <Text style={styles.groupOrder}>Newest first</Text>
              </View>
              {items.map((reading) => (
                <ReadingCard
                  key={reading.id}
                  reading={reading}
                  onPress={() => router.push(`/reading/${reading.id}`)}
                />
              ))}
            </View>
          ))
        )}

        <FootNote>
          Final readings are immutable — corrections are a void plus a new record.
        </FootNote>
      </ScrollView>
    </Screen>
  );
}

function ReadingCard({ reading, onPress }: { reading: ReadingSummary; onPress: () => void }) {
  return (
    <Card padded={false} style={styles.readingCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${SAMPLE_POINT_LABELS[reading.samplePoint]} reading, ${READING_STATUS_LABELS[reading.status]}`}
        onPress={onPress}
        style={({ pressed }) => [styles.readingPress, pressed && styles.pressed]}
      >
        <SamplePointBadge samplePoint={reading.samplePoint} size={48} />
        <View style={styles.readingBody}>
          <View style={styles.readingTop}>
            <Text style={styles.readingTitle} numberOfLines={1}>
              {SAMPLE_POINT_LABELS[reading.samplePoint]}
            </Text>
            <StatusPill
              label={READING_STATUS_LABELS[reading.status]}
              tone={STATUS_TONE[reading.status]}
            />
          </View>
          <Text style={styles.readingSubtitle} numberOfLines={1}>
            {reading.plantCode} · {formatShortDate(reading.sampledAt)} · {formatTime(reading.sampledAt)}
          </Text>
          <View style={styles.readingPills}>
            <View style={styles.metaPill}>
              <Text style={styles.metaPillText}>
                {reading.itemCount} {reading.itemCount === 1 ? 'parameter' : 'parameters'}
              </Text>
            </View>
            <View style={styles.metaPill}>
              <Text style={styles.metaPillText} numberOfLines={1}>
                {reading.recordedBy.fullName}
              </Text>
            </View>
          </View>
        </View>
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 26 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  searchShell: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.ink[200],
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    height: 48,
    ...shadows.card,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 14.5,
    color: colors.ink[900],
    paddingVertical: 8,
  },
  filterBlock: { marginBottom: 4 },
  filterLabel: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    letterSpacing: 1.3,
    color: colors.ink[500],
    marginBottom: 6,
  },
  pointChips: { marginBottom: 6 },
  group: { marginTop: 6 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  groupTitle: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 1.3,
    color: colors.ink[500],
  },
  groupOrder: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink[500] },
  readingCard: { marginBottom: 10 },
  readingPress: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14 },
  pressed: { opacity: 0.78 },
  readingBody: { flex: 1, minWidth: 0 },
  readingTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  readingTitle: { flex: 1, fontFamily: fonts.bold, fontSize: 17, letterSpacing: -0.2, color: colors.ink[900] },
  readingSubtitle: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.ink[500], marginTop: 3 },
  readingPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 9 },
  metaPill: {
    backgroundColor: colors.ink[100],
    borderRadius: radius.sm - 2,
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxWidth: 150,
  },
  metaPillText: { fontFamily: fonts.semibold, fontSize: 11.5, color: colors.ink[600] },
  emptyAction: {
    backgroundColor: colors.brand[600],
    borderRadius: radius.md,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  emptyActionText: { fontFamily: fonts.bold, fontSize: 14, color: colors.white },
});
