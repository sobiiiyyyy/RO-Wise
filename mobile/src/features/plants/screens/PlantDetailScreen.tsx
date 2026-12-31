import { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { ChevronDown, Factory, ShieldCheck, UserMinus } from 'lucide-react-native';
import {
  FEED_SOURCE_LABELS,
  PLANT_ROLE_LABELS,
  PLANT_ROLES,
  PLANT_STATUS_LABELS,
  type PlantMember,
  type PlantRole,
  type PlantStatus,
} from '@ro-wise/shared';
import { Card } from '@/components/ui/Card';
import { PlantForm } from '../components/PlantForm';
import { Alert, ErrorState, FootNote, Spinner } from '@/components/ui/Feedback';
import { ScreenHeader } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { SheetSelect } from '@/components/ui/SheetSelect';
import { StatusPill, type PillTone } from '@/components/ui/StatusPill';
import { useCurrentUser, usePlantPermission } from '@/features/auth/hooks';
import {
  useGetPlantQuery,
  useListMembersQuery,
  useRemoveMemberMutation,
  useUpdateMemberRoleMutation,
} from '@/features/plants/api';
import { confirmAction } from '@/lib/confirm';
import { ApiError } from '@/lib/errors';
import { formatNumber, formatTrimmed, initials } from '@/lib/format';
import { colors, fonts, radius, shadows } from '@/theme';

const STATUS_TONE: Record<PlantStatus, PillTone> = {
  active: 'success',
  commissioning: 'warning',
  archived: 'neutral',
};

const AVATAR_COLORS = [
  { bg: colors.ink[900], fg: colors.white },
  { bg: colors.brand[600], fg: colors.white },
  { bg: colors.indigo[500], fg: colors.white },
  { bg: colors.violet[500], fg: colors.white },
  { bg: colors.amber[600], fg: colors.white },
  { bg: colors.green[600], fg: colors.white },
];

interface Banner {
  tone: 'success' | 'danger';
  text: string;
}

/** One plant's design record plus its members and role administration. */
export function PlantDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const plantId = Array.isArray(params.id) ? params.id[0] : (params.id ?? '');
  const user = useCurrentUser();
  const canManage = usePlantPermission(plantId, 'plant:members:manage');
  const canUpdate = usePlantPermission(plantId, 'plant:update');

  const plantQuery = useGetPlantQuery(plantId, { skip: !plantId });
  const membersQuery = useListMembersQuery(plantId, { skip: !plantId });
  const [updateMemberRole, { isLoading: updating }] = useUpdateMemberRoleMutation();
  const [removeMember, { isLoading: removing }] = useRemoveMemberMutation();

  const [roleTarget, setRoleTarget] = useState<PlantMember | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const plant = plantQuery.data;
  const members = membersQuery.data ?? [];

  async function onRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([plantQuery.refetch(), membersQuery.refetch()]);
    } finally {
      setRefreshing(false);
    }
  }

  async function changeRole(role: PlantRole) {
    const target = roleTarget;
    if (!target || !plantId) return;
    setBanner(null);
    setBusyUserId(target.userId);
    try {
      await updateMemberRole({ plantId, userId: target.userId, role }).unwrap();
      setBanner({
        tone: 'success',
        text: `${target.fullName} is now ${PLANT_ROLE_LABELS[role]} on this plant.`,
      });
    } catch (caught) {
      setBanner({ tone: 'danger', text: ApiError.from(caught).message });
    } finally {
      setBusyUserId(null);
      setRoleTarget(null);
    }
  }

  async function askRemove(member: PlantMember) {
    if (!plantId) return;
    const confirmed = await confirmAction({
      title: 'Remove plant member?',
      message: `${member.fullName} will lose access to this plant's readings, stock and calculations.`,
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (!confirmed) return;
    setBanner(null);
    setBusyUserId(member.userId);
    try {
      await removeMember({ plantId, userId: member.userId }).unwrap();
      setBanner({ tone: 'success', text: `${member.fullName} was removed from this plant.` });
    } catch (caught) {
      setBanner({ tone: 'danger', text: ApiError.from(caught).message });
    } finally {
      setBusyUserId(null);
    }
  }

  const busy = updating || removing;

  return (
    <Screen edges={['top']} testID="plant-detail-screen">
      <ScreenHeader title="Plant detail" />

      {plantQuery.isLoading ? (
        <Card style={styles.stateCard}>
          <Spinner label="Loading plant…" />
        </Card>
      ) : plantQuery.isError || !plant ? (
        <View style={styles.stateCard}>
          <ErrorState
            title="Plant unavailable"
            message="This plant may not exist or sits outside the plants you belong to."
            onRetry={() => void plantQuery.refetch()}
          />
        </View>
      ) : (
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
          {canUpdate && <PlantForm plant={plant} />}
          {banner ? (
            <Alert
              tone={banner.tone}
              testID={banner.tone === 'danger' ? 'plant-error' : 'plant-success'}
            >
              {banner.text}
            </Alert>
          ) : null}

          <Card>
            <View style={styles.heroRow}>
              <View style={styles.factoryTile}>
                <Factory size={24} color={colors.ink[500]} strokeWidth={1.9} />
              </View>
              <View style={styles.heroText}>
                <Text style={styles.plantName}>{plant.name}</Text>
                <Text style={styles.plantMeta}>
                  {plant.code}
                  {plant.location ? ` · ${plant.location}` : ''}
                </Text>
              </View>
              <StatusPill
                label={PLANT_STATUS_LABELS[plant.status]}
                tone={STATUS_TONE[plant.status]}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.grid}>
              <DetailItem label="FEED SOURCE" value={FEED_SOURCE_LABELS[plant.feedSource]} />
              <DetailItem
                label="DESIGN CAPACITY"
                value={
                  plant.designCapacityM3h !== null
                    ? `${formatNumber(plant.designCapacityM3h, 1)} m³/h`
                    : '—'
                }
              />
              <DetailItem
                label="DESIGN RECOVERY"
                value={
                  plant.designRecoveryPct !== null
                    ? `${formatTrimmed(plant.designRecoveryPct, 1)} %`
                    : '—'
                }
              />
              <DetailItem
                label="DESIGN PRESSURE"
                value={
                  plant.designPressureBar !== null
                    ? `${formatNumber(plant.designPressureBar, 1)} bar`
                    : '—'
                }
              />
              <DetailItem
                label="DESIGN TEMPERATURE"
                value={
                  plant.designTemperatureC !== null
                    ? `${formatNumber(plant.designTemperatureC, 1)} °C`
                    : '—'
                }
              />
              <DetailItem
                label="STAGES"
                value={plant.stages !== null ? String(plant.stages) : '—'}
              />
              <DetailItem
                label="VESSELS"
                value={plant.vesselsTotal !== null ? String(plant.vesselsTotal) : '—'}
              />
              <DetailItem
                label="MEMBRANES / VESSEL"
                value={plant.membranesPerVessel !== null ? String(plant.membranesPerVessel) : '—'}
              />
              <DetailItem label="MEMBRANE MODEL" value={plant.membraneModel ?? '—'} />
              <DetailItem
                label="YOUR ROLE"
                value={
                  plant.myRole
                    ? PLANT_ROLE_LABELS[plant.myRole]
                    : user?.globalRole === 'super_admin'
                      ? 'Super Admin'
                      : 'No plant role'
                }
              />
            </View>

            {plant.notes ? (
              <View style={styles.notesBox}>
                <Text style={styles.notesLabel}>NOTES</Text>
                <Text style={styles.notesText}>{plant.notes}</Text>
              </View>
            ) : null}
          </Card>

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Members</Text>
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>{plant.memberCount}</Text>
            </View>
          </View>

          {membersQuery.isLoading ? (
            <Card>
              <Spinner label="Loading members…" />
            </Card>
          ) : membersQuery.isError ? (
            <ErrorState
              title="Could not load members"
              message="The member list did not come back from the server."
              onRetry={() => void membersQuery.refetch()}
            />
          ) : members.length === 0 ? (
            <Card>
              <Text style={styles.emptyMembers}>
                No members are assigned to this plant yet.
              </Text>
            </Card>
          ) : (
            <Card padded={false}>
              {members.map((member, index) => {
                const palette = AVATAR_COLORS[index % AVATAR_COLORS.length]!;
                const isSelf = member.userId === user?.id;
                const memberBusy = busyUserId === member.userId;
                return (
                  <View
                    key={member.userId}
                    testID={`member-${member.email}`}
                    style={[styles.memberRow, index > 0 && styles.memberDivider]}
                  >
                    <View style={[styles.avatar, { backgroundColor: palette.bg }]}>
                      <Text style={[styles.avatarText, { color: palette.fg }]}>
                        {initials(member.fullName)}
                      </Text>
                    </View>
                    <View style={styles.memberBody}>
                      <Text style={styles.memberName} numberOfLines={1}>
                        {member.fullName}
                        {isSelf ? <Text style={styles.youTag}> (you)</Text> : null}
                      </Text>
                      <Text style={styles.memberEmail} numberOfLines={1}>
                        {member.email}
                      </Text>
                      {canManage ? (
                        <Pressable
                          testID={`member-role-${member.email}`}
                          accessibilityRole="button"
                          accessibilityLabel={`Change role for ${member.fullName}`}
                          accessibilityState={{ disabled: busy }}
                          disabled={busy}
                          onPress={() => setRoleTarget(member)}
                          style={({ pressed }) => [styles.roleChip, pressed && { opacity: 0.75 }]}
                        >
                          <Text style={styles.roleChipText}>
                            {PLANT_ROLE_LABELS[member.role]}
                          </Text>
                          <ChevronDown size={14} color={colors.brand[700]} />
                        </Pressable>
                      ) : (
                        <View style={styles.roleStatic}>
                          <ShieldCheck size={14} color={colors.brand[700]} />
                          <Text style={styles.roleStaticText}>
                            {PLANT_ROLE_LABELS[member.role]}
                          </Text>
                        </View>
                      )}
                    </View>
                    {canManage ? (
                      <Pressable
                        testID={`member-remove-${member.email}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${member.fullName}`}
                        accessibilityState={{ disabled: busy || memberBusy }}
                        disabled={busy}
                        onPress={() => void askRemove(member)}
                        hitSlop={8}
                        style={({ pressed }) => [styles.removeButton, pressed && { opacity: 0.7 }]}
                      >
                        {memberBusy ? (
                          <Text style={styles.busyText}>…</Text>
                        ) : (
                          <UserMinus size={18} color={colors.red[600]} />
                        )}
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
            </Card>
          )}

          <FootNote>
            Plant managers can change roles and remove members. Every plant needs at least one Plant
            Manager.
          </FootNote>
        </ScrollView>
      )}

      <SheetSelect
        visible={roleTarget !== null}
        title={roleTarget ? `Role for ${roleTarget.fullName}` : 'Plant role'}
        options={PLANT_ROLES.map((role) => ({
          value: role,
          label: PLANT_ROLE_LABELS[role],
          description:
            role === 'plant_manager'
              ? 'Full plant configuration, members, readings and stock'
              : role === 'engineer'
                ? 'Readings, chemicals, stock and calculations'
                : role === 'operator'
                  ? 'Record readings and stock movements, run calculations'
                  : 'Read-only access to plant data',
        }))}
        selected={roleTarget?.role ?? null}
        onSelect={(value) => {
          if (value !== roleTarget?.role) void changeRole(value as PlantRole);
          else setRoleTarget(null);
        }}
        onClose={() => setRoleTarget(null)}
        testID="member-role-sheet"
      />
    </Screen>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailItem}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stateCard: { marginHorizontal: 16, marginTop: 12 },
  scroll: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 28 },
  heroRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  factoryTile: {
    width: 50,
    height: 50,
    borderRadius: radius.md + 2,
    backgroundColor: colors.ink[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: { flex: 1, minWidth: 0 },
  plantName: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    lineHeight: 25,
    letterSpacing: -0.4,
    color: colors.ink[900],
  },
  plantMeta: { fontFamily: fonts.regular, fontSize: 13, color: colors.ink[500], marginTop: 3 },
  divider: { height: 1, backgroundColor: colors.ink[100], marginVertical: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, columnGap: 12 },
  detailItem: { width: '47%' },
  detailLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 1.1,
    color: colors.ink[500],
    marginBottom: 4,
  },
  detailValue: { fontFamily: fonts.semibold, fontSize: 13.5, lineHeight: 18, color: colors.ink[900] },
  notesBox: {
    backgroundColor: colors.brand[50],
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 16,
  },
  notesLabel: {
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 1.1,
    color: colors.brand[700],
    marginBottom: 4,
  },
  notesText: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, color: colors.ink[800] },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 20,
    marginBottom: 10,
  },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 19, letterSpacing: -0.3, color: colors.ink[900] },
  countPill: {
    backgroundColor: colors.brand[50],
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  countPillText: { fontFamily: fonts.bold, fontSize: 12, color: colors.brand[700] },
  emptyMembers: { fontFamily: fonts.regular, fontSize: 13.5, color: colors.ink[500], textAlign: 'center' },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  memberDivider: { borderTopWidth: 1, borderTopColor: colors.ink[100] },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, fontSize: 13.5, letterSpacing: 0.3 },
  memberBody: { flex: 1, minWidth: 0 },
  memberName: { fontFamily: fonts.bold, fontSize: 15, color: colors.ink[900] },
  youTag: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink[500] },
  memberEmail: { fontFamily: fonts.regular, fontSize: 12, color: colors.ink[500], marginTop: 2 },
  roleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: 7,
    backgroundColor: colors.brand[50],
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.brand[100],
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  roleChipText: { fontFamily: fonts.bold, fontSize: 12, color: colors.brand[700] },
  roleStatic: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
  roleStaticText: { fontFamily: fonts.semibold, fontSize: 12.5, color: colors.brand[700] },
  removeButton: {
    width: 36,
    height: 36,
    borderRadius: radius.sm + 2,
    backgroundColor: colors.red[50],
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.card,
  },
  busyText: { fontFamily: fonts.bold, fontSize: 16, color: colors.red[600] },
});
