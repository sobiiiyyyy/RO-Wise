import { useState } from 'react';
import { useRouter } from 'expo-router';
import { ScrollView, Text } from 'react-native';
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
import { text } from '@/theme';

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
  return (
    <Screen>
      <ScreenHeader title="Account" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 16 }}
      >
        <Card>
          <Text style={text.cardTitle}>{user.fullName}</Text>
          <Text style={text.body}>{user.email}</Text>
          <Text style={text.secondary}>{GLOBAL_ROLE_LABELS[user.globalRole]}</Text>
        </Card>
        {user.permissions.includes('user:manage') && (
          <Button title="Staff accounts" onPress={() => router.push('/staff')} />
        )}
        {user.permissions.includes('user:manage') &&
          (changingName ? (
            <ChangeOwnName onDone={() => setChangingName(false)} />
          ) : (
            <Button
              testID="change-name"
              title="Change name"
              variant="outline"
              onPress={() => setChangingName(true)}
            />
          ))}
        {user.permissions.includes('user:manage') &&
          (changingEmail ? (
            <ChangeOwnEmail onCancel={() => setChangingEmail(false)} />
          ) : (
            <Button
              testID="change-email"
              title="Change e-mail"
              variant="outline"
              onPress={() => setChangingEmail(true)}
            />
          ))}
        <Button
          title="Change password"
          variant="outline"
          onPress={() => router.push('/change-password')}
        />
        <Button title="Sign out" variant="outline" loading={isLoading} onPress={signOut} />
      </ScrollView>
    </Screen>
  );
}
