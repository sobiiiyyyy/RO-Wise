import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { CheckCircle2, Circle, KeyRound, LogOut } from 'lucide-react-native';
import { changePasswordSchema } from '@ro-wise/shared';
import { Alert } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { RoundIconButton, ScreenHeader } from '@/components/ui/Header';
import { Screen } from '@/components/ui/Screen';
import { PasswordField } from '@/components/ui/TextField';
import { useChangePasswordMutation, useLogoutMutation } from '@/features/auth/api';
import { signedOut } from '@/features/auth/authSlice';
import { useCurrentUser } from '@/features/auth/hooks';
import { ApiError, fieldErrorsFrom, zodFieldErrors } from '@/lib/errors';
import { clearRefreshToken } from '@/lib/sessionStore';
import { useAppDispatch } from '@/store/hooks';
import { colors, fonts, radius, shadows } from '@/theme';

/**
 * Change password — mandatory after an administrator issues a temporary password,
 * and available to everyone from the account screen.
 *
 * A successful change revokes every session on the server, so the user signs in
 * again with the new password.
 */
export function ChangePasswordScreen() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const user = useCurrentUser();
  const forced = Boolean(user?.mustChangePassword);

  const [changePassword, { isLoading }] = useChangePasswordMutation();
  const [logout] = useLogoutMutation();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const matches = newPassword.length > 0 && newPassword === confirm;

  async function submit() {
    setFormError(null);
    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword });
    const nextErrors: Record<string, string | undefined> = parsed.success
      ? {}
      : zodFieldErrors(parsed.error.issues);
    if (newPassword !== confirm) nextErrors.confirm = 'The two new passwords do not match';
    if (!parsed.success || nextErrors.confirm) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    try {
      await changePassword(parsed.data).unwrap();
      await clearRefreshToken();
      dispatch(signedOut());
      router.replace({
        pathname: '/login',
        params: { notice: 'Your password was changed. Sign in with your new password.' },
      });
    } catch (caught) {
      const fields = fieldErrorsFrom(caught);
      setErrors({ currentPassword: fields.currentPassword, newPassword: fields.newPassword });
      setFormError(
        fields.currentPassword ?? fields.newPassword ?? ApiError.from(caught).message
      );
    }
  }

  async function signOut() {
    try {
      await logout().unwrap();
    } catch {
      // Local sign-out still happens when the session is already dead.
    }
    await clearRefreshToken();
    dispatch(signedOut());
    router.replace('/login');
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <ScreenHeader
        title={forced ? 'Set your own password' : 'Change password'}
        hideBack={forced}
        right={
          <RoundIconButton onPress={() => void signOut()} accessibilityLabel="Sign out">
            <LogOut size={18} color={colors.ink[700]} />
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
          <Card>
            <View style={styles.iconTile}>
              <KeyRound size={22} color={colors.brand[700]} />
            </View>
            <Text style={styles.title}>
              {forced ? 'Replace your temporary password' : 'Choose a new password'}
            </Text>
            <Text style={styles.description}>
              {forced
                ? 'Your administrator issued a temporary password. Set your own before continuing.'
                : 'Changing your password signs you out on every device. Sign back in with the new one.'}
            </Text>

            {forced ? (
              <Alert tone="info" title="Password change required">
                Other screens stay locked until your own password is set.
              </Alert>
            ) : null}
            {formError ? (
              <Alert tone="danger" testID="change-password-error">
                {formError}
              </Alert>
            ) : null}

            <PasswordField
              testID="current-password"
              label="Current password"
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Current or temporary password"
              error={errors.currentPassword}
              hint={forced ? 'The temporary password from your administrator.' : undefined}
            />
            <PasswordField
              testID="new-password"
              label="New password"
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="At least 12 characters"
              error={errors.newPassword}
            />
            <PasswordField
              testID="confirm-password"
              label="Confirm new password"
              value={confirm}
              onChangeText={setConfirm}
              placeholder="Repeat the new password"
              error={errors.confirm}
              returnKeyType="go"
              onSubmitEditing={() => void submit()}
            />

            <View style={styles.rules}>
              <Rule ok={newPassword.length >= 12} label="At least 12 characters" />
              <Rule ok={/[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword)} label="Upper and lower case letters" />
              <Rule ok={/[0-9]/.test(newPassword)} label="At least one digit" />
              <Rule ok={matches} label="Both new passwords match" />
            </View>

            <Button
              testID="change-password-submit"
              title="Update password"
              size="lg"
              onPress={() => void submit()}
              loading={isLoading}
              style={styles.submit}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Rule({ ok, label }: { ok: boolean; label: string }) {
  return (
    <View style={styles.rule}>
      {ok ? (
        <CheckCircle2 size={16} color={colors.green[600]} />
      ) : (
        <Circle size={16} color={colors.ink[300]} />
      )}
      <Text style={[styles.ruleText, ok && styles.ruleTextOk]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 32 },
  iconTile: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.brand[50],
    borderWidth: 1,
    borderColor: colors.brand[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 21,
    lineHeight: 27,
    letterSpacing: -0.4,
    color: colors.ink[900],
    marginTop: 14,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.ink[600],
    marginTop: 6,
    marginBottom: 18,
  },
  rules: { gap: 7, marginBottom: 18, marginTop: -2 },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ruleText: { fontFamily: fonts.medium, fontSize: 13, color: colors.ink[500] },
  ruleTextOk: { color: colors.green[700] },
  submit: { ...shadows.card },
});
