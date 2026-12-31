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
import { Factory, Search, ShieldCheck, Users, X } from 'lucide-react-native';
import {
  FEED_SOURCE_LABELS,
  PLANT_ROLE_LABELS,
  PLANT_STATUS_LABELS,
  type Plant,
  type PlantStatus,
} from '@ro-wise/shared';
import { Card } from '@/components/ui/Card';
import { PlantForm } from '../components/PlantForm';
import { DarkNote, EmptyState, ErrorState, FootNote, Spinner } from '@/components/ui/Feedback';
import { PageHeader, RoundIconButton } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { StatusPill, type PillTone } from '@/components/ui/StatusPill';
import { useCurrentUser } from '@/features/auth/hooks';
import { usePlantContext } from '@/features/plants/hooks';
import { formatNumber, formatTrimmed } from '@/lib/format';
import { colors, fonts, radius, shadows } from '@/theme';

const STATUS_TONE: Record<PlantStatus, PillTone> = {
  active: 'success',
  commissioning: 'warning',
  archived: 'neutral',
};

function roleLabel(plant: Plant, isSuperAdmin: boolean): string {
  if (plant.myRole) return PLANT_ROLE_LABELS[plant.myRole];
  return isSuperAdmin ? 'Super Admin' : 'No plant role';
}

/** Plants tab: every plant in scope with design figures and the caller's role. */
export function PlantsScreen() {
  const router = useRouter();
  const user = useCurrentUser();
  const { plants, isLoading, isError, refetch } = usePlantContext();
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return plants;
    return plants.filter((plant) =>
      [plant.name, plant.code, plant.location ?? '', FEED_SOURCE_LABELS[plant.feedSource]]
        .join(' ')
        .toLowerCase()
        .includes(needle)
    );
  }, [plants, search]);

  async function onRefresh() {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }

  const isSuperAdmin = user?.globalRole === 'super_admin';
  const count = plants.length;

  return (
    <Screen testID="plants-screen">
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
          eyebrow="CONFIGURATION"
          title="Plants"
          subtitle={
            <>
              <Text style={styles.subtitleStrong}>{count} plants</Text> in your scope · visibility
              follows membership
            </>
          }
          action={
            <RoundIconButton
              variant={searchOpen ? 'dark' : 'light'}
              accessibilityLabel="Search plants"
              testID="plants-search-toggle"
              onPress={() => {
                setSearchOpen((current) => !current);
                if (searchOpen) setSearch('');
              }}
            >
              {searchOpen ? (
                <X size={20} color={colors.white} />
              ) : (
                <Search size={20} color={colors.ink[700]} />
              )}
            </RoundIconButton>
          }
        />

        {user?.permissions.includes('plant:create') && (
          <View style={styles.addPlant}>
            <PlantForm />
          </View>
        )}
        {searchOpen ? (
          <View style={styles.searchShell}>
            <Search size={18} color={colors.ink[400]} />
            <TextInput
              testID="plants-search-input"
              accessibilityLabel="Search plants"
              value={search}
              onChangeText={setSearch}
              placeholder="Search name, code or location…"
              placeholderTextColor={colors.ink[400]}
              style={styles.searchInput}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
          </View>
        ) : null}

        {isLoading ? (
          <Card>
            <Spinner label="Loading plants…" />
          </Card>
        ) : isError ? (
          <ErrorState
            title="Could not load plants"
            message="The plant list did not come back from the server."
            onRetry={() => void refetch()}
          />
        ) : filtered.length === 0 ? (
          <Card>
            <EmptyState
              title={search.trim() ? 'No matching plant' : 'No plant in scope'}
              description={
                search.trim()
                  ? 'Try a different name, code or location.'
                  : 'An administrator must add you to a plant before it appears here.'
              }
            />
          </Card>
        ) : (
          filtered.map((plant) => (
            <Pressable
              key={plant.id}
              testID={`plant-card-${plant.code}`}
              accessibilityRole="button"
              accessibilityLabel={`Open ${plant.name}`}
              onPress={() => router.push(`/plant/${plant.id}`)}
              style={({ pressed }) => [styles.cardPress, pressed && styles.pressed]}
            >
              <Card>
                <View style={styles.cardTop}>
                  <View style={styles.factoryTile}>
                    <Factory size={24} color={colors.ink[500]} strokeWidth={1.9} />
                  </View>
                  <View style={styles.cardTitleBlock}>
                    <Text style={styles.plantName} numberOfLines={2}>
                      {plant.name}
                    </Text>
                    <Text style={styles.plantMeta} numberOfLines={2}>
                      {plant.code}
                      {plant.location ? ` · ${plant.location}` : ` · ${FEED_SOURCE_LABELS[plant.feedSource]}`}
                    </Text>
                  </View>
                  <StatusPill
                    label={PLANT_STATUS_LABELS[plant.status]}
                    tone={STATUS_TONE[plant.status]}
                  />
                </View>

                <View style={styles.divider} />

                <View style={styles.statsRow}>
                  <View style={styles.statCol}>
                    <Text style={styles.statLabel}>CAPACITY</Text>
                    <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                      {plant.designCapacityM3h !== null
                        ? formatNumber(plant.designCapacityM3h, 1)
                        : '—'}
                      {plant.designCapacityM3h !== null ? (
                        <Text style={styles.statUnit}> m³/h</Text>
                      ) : null}
                    </Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.statCol}>
                    <Text style={styles.statLabel}>RECOVERY</Text>
                    <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
                      {plant.designRecoveryPct !== null
                        ? formatTrimmed(plant.designRecoveryPct, 1)
                        : '—'}
                      {plant.designRecoveryPct !== null ? (
                        <Text style={styles.statUnit}> %</Text>
                      ) : null}
                    </Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={[styles.statCol, styles.statColWide]}>
                    <Text style={styles.statLabel}>CONFIGURATION</Text>
                    <Text style={styles.statValueSmall} numberOfLines={1}>
                      {plant.stages !== null && plant.vesselsTotal !== null
                        ? `${plant.stages}-stage · ${plant.vesselsTotal} vessels`
                        : 'Not recorded'}
                    </Text>
                    {plant.membraneModel ? (
                      <Text style={styles.membraneModel} numberOfLines={1}>
                        {plant.membraneModel}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.divider} />

                <View style={styles.cardBottom}>
                  <View style={styles.membersBlock}>
                    <View style={styles.membersIcon}>
                      <Users size={16} color={colors.ink[600]} strokeWidth={2} />
                    </View>
                    <Text style={styles.membersText} numberOfLines={1}>
                      {plant.memberCount} {plant.memberCount === 1 ? 'member' : 'members'}
                    </Text>
                  </View>
                  <View style={styles.roleBlock}>
                    <ShieldCheck size={16} color={colors.brand[700]} strokeWidth={2} />
                    <Text style={styles.roleText} numberOfLines={1}>
                      {roleLabel(plant, isSuperAdmin)}
                    </Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          ))
        )}

        <View style={styles.noteWrap}>
          <DarkNote
            title="Plant-scoped access"
            icon={<ShieldCheck size={18} color={colors.brand[300]} />}
          >
            Every reading, chemical and calculation is limited to the plants you belong to.
            Cross-plant requests return not found.
          </DarkNote>
        </View>

        <FootNote>Tap a plant to view members and roles</FootNote>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 26 },
  subtitleStrong: { fontFamily: fonts.bold, color: colors.ink[900] },
  addPlant: { marginBottom: 14 },
  searchShell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.ink[200],
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    height: 46,
    marginBottom: 12,
    ...shadows.card,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.ink[900],
    paddingVertical: 8,
  },
  cardPress: { marginBottom: 12 },
  pressed: { opacity: 0.82 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  factoryTile: {
    width: 50,
    height: 50,
    borderRadius: radius.md + 2,
    backgroundColor: colors.ink[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitleBlock: { flex: 1, minWidth: 0, paddingTop: 1 },
  plantName: {
    fontFamily: fonts.extrabold,
    fontSize: 19,
    lineHeight: 24,
    letterSpacing: -0.4,
    color: colors.ink[900],
  },
  plantMeta: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: colors.ink[500], marginTop: 3 },
  divider: { height: 1, backgroundColor: colors.ink[100], marginVertical: 13 },
  statsRow: { flexDirection: 'row', alignItems: 'flex-start' },
  statCol: { flex: 1, minWidth: 0, paddingRight: 6 },
  statColWide: { flex: 1.35 },
  statDivider: { width: 1, alignSelf: 'stretch', backgroundColor: colors.ink[100], marginRight: 10 },
  statLabel: {
    fontFamily: fonts.bold,
    fontSize: 10.5,
    letterSpacing: 1.1,
    color: colors.ink[500],
    marginBottom: 5,
  },
  statValue: {
    fontFamily: fonts.extrabold,
    fontSize: 16.5,
    lineHeight: 21,
    letterSpacing: -0.3,
    color: colors.ink[900],
    fontVariant: ['tabular-nums'],
  },
  statUnit: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.ink[500], letterSpacing: 0 },
  statValueSmall: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    lineHeight: 18,
    color: colors.ink[900],
  },
  membraneModel: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.ink[500],
    marginTop: 2,
    letterSpacing: 0.2,
  },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  membersBlock: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  membersIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.ink[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  membersText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink[600] },
  roleBlock: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  roleText: { fontFamily: fonts.bold, fontSize: 12.5, color: colors.brand[700] },
  noteWrap: { marginTop: 6 },
});
