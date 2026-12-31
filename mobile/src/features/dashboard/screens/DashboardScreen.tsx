import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Bell,
  ChevronRight,
  CircleAlert,
  Droplets,
  FlaskConical,
  FileText,
} from 'lucide-react-native';
import {
  READING_STATUS_LABELS,
  SAMPLE_POINT_LABELS,
  type ReadingStatus,
} from '@ro-wise/shared';
import { TrendChart, type TrendSeriesDef } from '@/components/charts/TrendChart';
import { PlantSwitcher } from '@/components/layout/PlantSwitcher';
import { BrandTile } from '@/components/layout/BrandMark';
import { Card } from '@/components/ui/Card';
import { DarkNote, EmptyState, ErrorState, Spinner } from '@/components/ui/Feedback';
import { RoundIconButton } from '@/components/ui/Header';
import { KpiTile } from '@/components/ui/KpiTile';
import { SamplePointBadge } from '@/components/ui/SamplePointBadge';
import { Screen } from '@/components/ui/Screen';
import { StatusPill, type PillTone } from '@/components/ui/StatusPill';
import { useGetSummaryQuery } from '@/features/dashboard/api';
import { ProcessHero } from '@/features/dashboard/components/ProcessHero';
import { useCurrentUser, usePlantPermission } from '@/features/auth/hooks';
import { usePlantContext } from '@/features/plants/hooks';
import { formatNumber, formatShortDate, formatTime, greetingFor } from '@/lib/format';
import { colors, fonts, radius, shadows, streams } from '@/theme';

const STATUS_TONE: Record<ReadingStatus, PillTone> = {
  final: 'success',
  draft: 'warning',
  void: 'neutral',
};

/** Home tab: live process view, KPIs, TDS trend and the newest readings. */
export function DashboardScreen() {
  const router = useRouter();
  const user = useCurrentUser();
  const { plants, selected, selectPlant, effectivePlantId, isLoading: plantsLoading, isError: plantsError, refetch: refetchPlants } =
    usePlantContext();
  const canRecord = usePlantPermission(effectivePlantId, 'reading:create');
  const [refreshing, setRefreshing] = useState(false);

  const summaryQuery = useGetSummaryQuery(
    { plantId: effectivePlantId, days: 90 },
    { skip: !effectivePlantId }
  );
  const { data, isLoading, isError, refetch } = summaryQuery;

  const trendSeries = useMemo<TrendSeriesDef[]>(() => {
    const trends = data?.trends ?? [];
    const feed = trends.find((entry) => entry.samplePoint === 'raw_feed' && entry.parameter.code === 'TDS');
    const permeate = trends.find((entry) => entry.samplePoint === 'permeate' && entry.parameter.code === 'TDS');
    const series: TrendSeriesDef[] = [];
    if (feed) {
      series.push({
        label: 'Raw feed',
        color: streams.feed,
        points: feed.points,
        area: true,
        formatValue: (value) => `${formatNumber(value, 0)} ${feed.parameter.unit}`,
      });
    }
    if (permeate) {
      series.push({
        label: 'Permeate',
        color: streams.permeate,
        points: permeate.points,
        dashed: true,
        formatValue: (value) => `${formatNumber(value, 0)} ${permeate.parameter.unit}`,
      });
    }
    return series;
  }, [data]);

  const firstName = user?.fullName ?? 'there';

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([refetch(), refetchPlants()]);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <Screen testID="home-screen">
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.brand[600]}
          />
        }
      >
        <View style={styles.header}>
          <BrandTile size={46} />
          <View style={styles.headerText}>
            <Text style={styles.greeting}>{greetingFor().toUpperCase()}</Text>
            <Text style={styles.name} numberOfLines={1}>
              {firstName}
            </Text>
          </View>
          <RoundIconButton
            onPress={() => router.push('/profile')}
            accessibilityLabel="Open account"
            testID="open-profile"
          >
            <View>
              <Bell size={20} color={colors.ink[800]} />
              <View style={styles.bellDot} />
            </View>
          </RoundIconButton>
        </View>

        {plants.length > 0 ? (
          <PlantSwitcher plants={plants} selected={selected} onSelect={selectPlant} leading="dot" />
        ) : null}

        {plantsLoading || (isLoading && effectivePlantId) ? (
          <Card style={styles.block}>
            <Spinner label="Loading dashboard…" />
          </Card>
        ) : plantsError ? (
          <View style={styles.block}>
            <ErrorState
              title="Could not load your plants"
              message="Check the connection and try again."
              onRetry={refetchPlants}
            />
          </View>
        ) : plants.length === 0 ? (
          <Card style={styles.block}>
            <EmptyState
              title="No plant in scope"
              description="An administrator must assign you to a plant before there is anything to show."
            />
          </Card>
        ) : isError || !data ? (
          <View style={styles.block}>
            <ErrorState
              title="Could not load the dashboard"
              message="The summary did not come back from the server."
              onRetry={() => void refetch()}
            />
          </View>
        ) : (
          <>
            <View style={styles.block}>
              <ProcessHero performance={data.performance} />
            </View>

            <View style={styles.kpiRow} accessibilityLabel="Key figures">
              <KpiTile
                label={`Readings · ${data.windowDays}d`}
                value={data.kpis.readingsInWindow}
                hint={`${data.kpis.drafts} draft · ${data.kpis.voided} void`}
                accent="teal"
              />
              <KpiTile
                label="Parameters"
                value={data.kpis.parametersRecorded}
                hint="Across the window"
                accent="none"
              />
              <KpiTile
                label="Out of range"
                value={data.kpis.outOfRange}
                hint={data.kpis.outOfRange === 0 ? 'All plausible' : 'Review needed'}
                hintColor={data.kpis.outOfRange === 0 ? colors.green[700] : colors.amber[700]}
                accent={data.kpis.outOfRange === 0 ? 'green' : 'amber'}
              />
            </View>

            <Card style={styles.block} testID="trend-card">
              <View style={styles.cardHeaderRow}>
                <View style={styles.flex}>
                  <Text style={styles.cardTitle}>Water quality trend</Text>
                  <Text style={styles.cardSubtitle}>
                    Feed vs permeate TDS · last {data.windowDays} days
                  </Text>
                </View>
                <View style={styles.windowChip}>
                  <Text style={styles.windowChipText}>{data.windowDays}d</Text>
                </View>
              </View>
              <TrendChart
                series={trendSeries}
                emptyLabel="No TDS readings recorded in this window yet"
              />
            </Card>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Recent readings</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/quality')}
                style={styles.viewAll}
              >
                <Text style={styles.viewAllText}>View all</Text>
                <ChevronRight size={16} color={colors.brand[700]} />
              </Pressable>
            </View>

            <Card padded={false}>
              {data.recentReadings.length === 0 ? (
                <EmptyState
                  title="No readings yet"
                  description="Record the first water-quality reading for this plant."
                />
              ) : (
                data.recentReadings.slice(0, 4).map((reading, index) => (
                  <Pressable
                    key={reading.id}
                    accessibilityRole="button"
                    onPress={() => router.push(`/reading/${reading.id}`)}
                    style={({ pressed }) => [
                      styles.readingRow,
                      index > 0 && styles.readingDivider,
                      pressed && styles.pressed,
                    ]}
                  >
                    <SamplePointBadge samplePoint={reading.samplePoint} size={42} />
                    <View style={styles.readingBody}>
                      <Text style={styles.readingTitle} numberOfLines={1}>
                        {SAMPLE_POINT_LABELS[reading.samplePoint]}
                      </Text>
                      <Text style={styles.readingMeta} numberOfLines={1}>
                        {formatShortDate(reading.sampledAt)} · {formatTime(reading.sampledAt)} ·{' '}
                        {reading.recordedBy.fullName}
                      </Text>
                    </View>
                    <StatusPill
                      label={READING_STATUS_LABELS[reading.status]}
                      tone={STATUS_TONE[reading.status]}
                    />
                  </Pressable>
                ))
              )}
            </Card>

            <View style={styles.block}>
              <DarkNote title="Membrane health at a glance" icon={<Droplets size={18} color={colors.brand[300]} />}>
                {data.performance
                  ? `Salt rejection is ${formatNumber(data.performance.saltRejectionPct, 1)} % from the latest feed and permeate TDS readings.`
                  : 'Record a raw feed and permeate TDS reading to see the plant’s observed salt rejection.'}
              </DarkNote>
            </View>

            <View style={styles.quickRow}>
              {canRecord && <QuickLink
                icon={<FileText size={18} color={colors.brand[700]} />}
                title="Record reading"
                onPress={() => router.push('/reading/new')}
              />}
              {user?.permissions.includes('calculation:run') && <QuickLink
                icon={<FlaskConical size={18} color={colors.indigo[600]} />}
                title="Dosing calc"
                onPress={() => router.push('/calc')}
              />}
              {user?.permissions.includes('inventory:read') && <QuickLink
                icon={<CircleAlert size={18} color={colors.amber[600]} />}
                title="Stock"
                onPress={() => router.push('/stock')}
              />}
            </View>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function QuickLink({
  icon,
  title,
  onPress,
}: {
  icon: ReactNode;
  title: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.quickLink, pressed && styles.pressed]}
    >
      {icon}
      <Text style={styles.quickLinkText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 30 },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  headerText: { flex: 1 },
  greeting: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    letterSpacing: 1.5,
    color: colors.ink[500],
  },
  name: {
    fontFamily: fonts.extrabold,
    fontSize: 24,
    lineHeight: 29,
    letterSpacing: -0.5,
    color: colors.ink[900],
    marginTop: 1,
  },
  bellDot: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.red[500],
    borderWidth: 1.5,
    borderColor: colors.white,
  },
  block: { marginTop: 14 },
  kpiRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 6 },
  cardTitle: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 23, color: colors.ink[900] },
  cardSubtitle: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.ink[500], marginTop: 2 },
  windowChip: {
    backgroundColor: colors.brand[50],
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  windowChipText: { fontFamily: fonts.bold, fontSize: 13, color: colors.brand[700] },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 10,
  },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink[900] },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 },
  viewAllText: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.brand[700] },
  readingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  readingDivider: { borderTopWidth: 1, borderTopColor: colors.ink[100] },
  pressed: { opacity: 0.75 },
  readingBody: { flex: 1, minWidth: 0 },
  readingTitle: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink[900] },
  readingMeta: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.ink[500], marginTop: 3 },
  quickRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  quickLink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.ink[200],
    borderRadius: radius.md,
    paddingVertical: 11,
    ...shadows.card,
  },
  quickLinkText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.ink[800] },
});
