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
import { Mail, MessageSquareText, ShieldCheck } from 'lucide-react-native';
import { forgotPasswordSchema, resetPasswordSchema, verifyResetCodeSchema } from '@ro-wise/shared';
import { Alert } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { ScreenHeader } from '@/components/ui/Header';
import { PasswordField, TextField } from '@/components/ui/TextField';
import {
  useForgotPasswordMutation,
  useResetPasswordMutation,
  useVerifyResetCodeMutation,
} from '@/features/auth/api';
import { ApiError, fieldErrorsFrom, zodFieldErrors } from '@/lib/errors';
import { colors, fonts, radius, shadows } from '@/theme';

type Step = 'request' | 'verify' | 'reset';

const STEP_COPY: Record<Step, { title: string; description: string }> = {
  request: {
    title: 'Forgot your password?',
    description:
      "Enter the e-mail address on your account. If it matches a staff account we'll send a 6-digit reset code.",
  },
  verify: {
    title: 'Enter the reset code',
    description: 'The code is valid for a short time. Check your inbox for the message from RO-Wise.',
  },
  reset: {
    title: 'Choose a new password',
    description: 'Use at least 12 characters with upper and lower case letters and a digit.',
  },
};

/** Account recovery in three steps, backed by the same endpoints as the web app. */
export function ForgotPasswordScreen() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  const [requestCode, { isLoading: requesting }] = useForgotPasswordMutation();
  const [verifyCode, { isLoading: verifying }] = useVerifyResetCodeMutation();
  const [resetPassword, { isLoading: resetting }] = useResetPasswordMutation();

  function goTo(next: Step) {
    setStep(next);
    setFormError(null);
    setErrors({});
  }

  async function submitRequest() {
    setFormError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      const fields = zodFieldErrors(parsed.error.issues);
      setErrors({ email: fields.email });
      return;
    }
    setErrors({});
    try {
      const response = await requestCode(parsed.data).unwrap();
      setEmail(parsed.data.email);
      setNotice(
        `${response.message} The code expires in ${Math.max(1, Math.round(response.expiresInSeconds / 60))} minutes.`
      );
      goTo('verify');
    } catch (caught) {
      const fields = fieldErrorsFrom(caught);
      setErrors({ email: fields.email });
      setFormError(ApiError.from(caught).message);
    }
  }

  async function submitVerify() {
    setFormError(null);
    const parsed = verifyResetCodeSchema.safeParse({ email, code });
    if (!parsed.success) {
      const fields = zodFieldErrors(parsed.error.issues);
      setErrors({ code: fields.code, email: fields.email });
      return;
    }
    setErrors({});
    try {
      const response = await verifyCode(parsed.data).unwrap();
      setResetToken(response.resetToken);
      setCode('');
      goTo('reset');
    } catch (caught) {
      setFormError(ApiError.from(caught).message);
    }
  }

  async function submitReset() {
    setFormError(null);
    const parsed = resetPasswordSchema.safeParse({ resetToken, newPassword });
    const nextErrors: Record<string, string | undefined> = parsed.success
      ? {}
      : zodFieldErrors(parsed.error.issues);
    if (newPassword !== confirm) nextErrors.confirm = 'The two passwords do not match';
    if (!parsed.success || nextErrors.confirm) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    try {
      await resetPassword(parsed.data).unwrap();
      router.replace({
        pathname: '/login',
        params: { notice: 'Password reset. Sign in with your new password.' },
      });
    } catch (caught) {
      const fields = fieldErrorsFrom(caught);
      setErrors({ newPassword: fields.newPassword });
      setFormError(ApiError.from(caught).message);
    }
  }

  const copy = STEP_COPY[step];
  const stepIndex = step === 'request' ? 0 : step === 'verify' ? 1 : 2;

  return (
    <Screen edges={['top', 'bottom']}>
      <ScreenHeader title="Reset password" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.progress} accessibilityLabel={`Step ${stepIndex + 1} of 3`}>
            {[0, 1, 2].map((index) => (
              <View
                key={index}
                style={[styles.progressBar, index <= stepIndex && styles.progressBarActive]}
              />
            ))}
          </View>

          <View style={styles.iconTile}>
            {step === 'request' ? (
              <Mail size={24} color={colors.brand[700]} />
            ) : step === 'verify' ? (
              <MessageSquareText size={24} color={colors.brand[700]} />
            ) : (
              <ShieldCheck size={24} color={colors.brand[700]} />
            )}
          </View>
          <Text style={styles.title}>{copy.title}</Text>
          <Text style={styles.description}>{copy.description}</Text>

          <View style={styles.card}>
            {notice && step !== 'request' ? <Alert tone="info">{notice}</Alert> : null}
            {formError ? (
              <Alert tone="danger" testID="forgot-error">
                {formError}
              </Alert>
            ) : null}

            {step === 'request' ? (
              <>
                <TextField
                  testID="forgot-email"
                  label="Work e-mail"
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@company.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  error={errors.email}
                  left={<Mail size={18} color={colors.ink[400]} />}
                  returnKeyType="go"
                  onSubmitEditing={() => void submitRequest()}
                />
                <Button
                  testID="forgot-send"
                  title="Send reset code"
                  size="lg"
                  onPress={() => void submitRequest()}
                  loading={requesting}
                />
              </>
            ) : null}

            {step === 'verify' ? (
              <>
                <TextField
                  testID="forgot-code"
                  label="6-digit code"
                  value={code}
                  onChangeText={(value) => setCode(value.replace(/[^0-9]/g, '').slice(0, 6))}
                  placeholder="000000"
                  keyboardType="number-pad"
                  maxLength={6}
                  error={errors.code}
                  hint={`Sent to ${email}`}
                  inputStyle={styles.codeInput}
                  returnKeyType="go"
                  onSubmitEditing={() => void submitVerify()}
                />
                <Button
                  testID="forgot-verify"
                  title="Verify code"
                  size="lg"
                  onPress={() => void submitVerify()}
                  loading={verifying}
                />
                <Button
                  title="Use a different e-mail"
                  variant="ghost"
                  onPress={() => {
                    setNotice(null);
                    goTo('request');
                  }}
                  style={styles.secondaryButton}
                />
              </>
            ) : null}

            {step === 'reset' ? (
              <>
                <PasswordField
                  testID="forgot-new-password"
                  label="New password"
                  value={newPassword}
                  onChangeText={setNewPassword}
                  placeholder="At least 12 characters"
                  error={errors.newPassword}
                  hint="Upper and lower case letters, plus a digit."
                />
                <PasswordField
                  testID="forgot-confirm-password"
                  label="Confirm new password"
                  value={confirm}
                  onChangeText={setConfirm}
                  placeholder="Repeat the new password"
                  error={errors.confirm}
                  returnKeyType="go"
                  onSubmitEditing={() => void submitReset()}
                />
                <Button
                  testID="forgot-reset"
                  title="Set new password"
                  size="lg"
                  onPress={() => void submitReset()}
                  loading={resetting}
                />
              </>
            ) : null}
          </View>

          <Button
            title="Back to sign in"
            variant="ghost"
            onPress={() => router.replace('/login')}
            style={styles.backButton}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32 },
  progress: { flexDirection: 'row', gap: 6, marginBottom: 22 },
  progressBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.ink[200] },
  progressBarActive: { backgroundColor: colors.brand[500] },
  iconTile: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: colors.brand[50],
    borderWidth: 1,
    borderColor: colors.brand[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.extrabold,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.6,
    color: colors.ink[900],
    marginTop: 16,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.ink[600],
    marginTop: 8,
    marginBottom: 20,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.ink[200],
    padding: 18,
    ...shadows.card,
  },
  codeInput: { letterSpacing: 6, fontFamily: fonts.bold, fontSize: 20 },
  secondaryButton: { marginTop: 8 },
  backButton: { marginTop: 14 },
});
