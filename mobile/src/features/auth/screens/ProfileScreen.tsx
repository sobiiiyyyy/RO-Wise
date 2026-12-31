import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AtSign, ChevronRight, KeyRound, LogOut, UserRound, Users, type LucideIcon } from 'lucide-react-native';
import { GLOBAL_ROLE_LABELS } from '@ro-wise/shared';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenHeader } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { useLogoutMutation } from '../api';
import { signedOut } from '../authSlice';
import { useCurrentUser } from '../hooks';
import { ChangeOwnName } from '@/features/users/components/ChangeOwnName';
import { ChangeOwnEmail } from '@/features/users/components/ChangeOwnEmail';
import { clearRefreshToken } from '@/lib/sessionStore';
import { useAppDispatch } from '@/store/hooks';
import { initials } from '@/lib/format';
import { colors, fonts, text } from '@/theme';

export function ProfileScreen() {
  const user = useCurrentUser();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [changingName, setChangingName] = useState(false);
  const [changingEmail, setChangingEmail] = useState(false);
  const [logout, { isLoading }] = useLogoutMutation();

  async function signOut() {
    await logout();
    await clearRefreshToken();
    dispatch(signedOut());
  }
  if (!user) return null;
  const canManage = user.permissions.includes('user:manage');
  return (
    <Screen>
      <ScreenHeader title="Account" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 16 }}
      >
        <View style={styles.identity}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(user.fullName)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={text.sectionTitle}>{user.fullName}</Text>
            <Text style={text.secondary}>{user.email}</Text>
            <Text style={text.secondary}>{GLOBAL_ROLE_LABELS[user.globalRole]}</Text>
          </View>
        </View>
        {canManage && (
          <Card padded={false}>
            <Row icon={Users} title="Staff accounts" detail="Add people, reset passwords" onPress={() => router.push('/staff')} last />
          </Card>
        )}
        {changingName && <ChangeOwnName onDone={() => setChangingName(false)} />}
        {changingEmail && <ChangeOwnEmail onCancel={() => setChangingEmail(false)} />}
        <Card padded={false}>
          {canManage && !changingName && (
            <Row testID="change-name" icon={UserRound} title="Change name" onPress={() => setChangingName(true)} />
          )}
          {canManage && !changingEmail && (
            <Row testID="change-email" icon={AtSign} title="Change e-mail" onPress={() => setChangingEmail(true)} />
          )}
          <Row icon={KeyRound} title="Change password" onPress={() => router.push('/change-password')} last />
        </Card>
        <Button
          title="Sign out"
          variant="danger-outline"
          icon={<LogOut size={18} color={colors.danger} />}
          loading={isLoading}
          onPress={signOut}
        />
      </ScrollView>
    </Screen>
  );
}

function Row({
  icon: Icon,
  title,
  detail,
  onPress,
  last = false,
  testID,
}: {
  icon: LucideIcon;
  title: string;
  detail?: string;
  onPress: () => void;
  last?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !last && styles.rowDivider, pressed && { opacity: 0.6 }]}
    >
      <Icon size={20} color={colors.ink[600]} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {detail ? <Text style={text.secondary}>{detail}</Text> : null}
      </View>
      <ChevronRight size={18} color={colors.ink[400]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 4 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink[900],
  },
  avatarText: { fontFamily: fonts.bold, fontSize: 19, color: colors.white },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingHorizontal: 16, paddingVertical: 10 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.ink[100] },
  rowTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.ink[900] },
});
