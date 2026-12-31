import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowRight, Lock, Mail, ShieldCheck } from 'lucide-react-native';
import { loginSchema, type LoginChallenge } from '@ro-wise/shared';
import { BrandMark } from '@/components/layout/BrandMark';
import { Alert } from '@/components/ui/Feedback';
import { Button } from '@/components/ui/Button';
import { StatusPill } from '@/components/ui/StatusPill';
import { CodeField, PasswordField, TextField } from '@/components/ui/TextField';
import { useLoginMutation, useVerifyLoginMutation } from '@/features/auth/api';
import { credentialsReceived, selectEndedReason, type SessionEndReason } from '@/features/auth/authSlice';
import { ApiError, fieldErrorsFrom, messageForCode, zodFieldErrors } from '@/lib/errors';
import { codeDestination } from '@/lib/demoMail';
import { saveRefreshToken } from '@/lib/sessionStore';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { colors, fonts, shadows } from '@/theme';

const RESEND_SECONDS = 30;

const ENDED: Record<SessionEndReason, { tone: 'warning' | 'info'; title: string; text: string }> = {
  expired: { tone: 'warning', title: 'Session ended', text: 'Your session timed out. Sign in again to continue.' },
  everywhere: {
    tone: 'info',
    title: 'Signed out everywhere',
    text: 'Every session on your account was signed out. Sign in again to continue.',
  },
  email: {
    tone: 'info',
    title: 'E-mail changed',
    text: 'Sign in with your new address. The code will be sent there.',
  },
};

/** Unauthenticated entry point — deep-water hero above the sign-in card. */
export function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ notice?: string }>();
  const insets = useSafeAreaInsets();
  const dispatch = useAppDispatch();
  const endedReason = useAppSelector(selectEndedReason);
  const [login, { isLoading }] = useLoginMutation();
  const [verify, { isLoading: verifying }] = useVerifyLoginMutation();
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
  const [code, setCode] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const submitting = useRef(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);

  const address = email.trim().toLowerCase();

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  function fail(caught: unknown) {
    const fields = fieldErrorsFrom(caught);
    setErrors({ email: fields.email, password: fields.password });
    const apiError = ApiError.from(caught);
    setFormError(
      apiError.message === 'The request failed' ? messageForCode(apiError.code) : apiError.message
    );
  }

  async function requestCode() {
    setFormError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const fields = zodFieldErrors(parsed.error.issues);
      setErrors({ email: fields.email, password: fields.password });
      return;
    }
    setErrors({});
    try {
      const next = await login(parsed.data).unwrap();
      setCode('');
      setChallenge(next);
      setResendIn(RESEND_SECONDS);
    } catch (caught) {
      fail(caught);
    }
  }

  async function submitCode(value = code) {
    if (!challenge || value.length !== 6 || submitting.current) return;
    submitting.current = true;
    setFormError(null);
    try {
      const session = await verify({ challengeId: challenge.challengeId, code: value }).unwrap();
      await saveRefreshToken(session.refreshToken);
      dispatch(credentialsReceived({ accessToken: session.accessToken, user: session.user }));
      // The root navigator selects the dashboard or mandatory password change.
    } catch (caught) {
      setCode('');
      fail(caught);
    } finally {
      submitting.current = false;
    }
  }

  return (
    <LinearGradient colors={[colors.rail, '#0b2a31', colors.rail]} style={styles.root}>
      <View style={styles.ringA} pointerEvents="none" />
      <View style={styles.ringB} pointerEvents="none" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: insets.top + 22, paddingBottom: insets.bottom + 18 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <BrandMark inverted />

          <Text style={styles.eyebrow}>REVERSE OSMOSIS, CONNECTED</Text>
          <Text style={styles.headline}>
            Your RO plant,{'\n'}
            <Text style={styles.headlineAccent}>in your pocket.</Text>
          </Text>
          {challenge ? null : (
            <Text style={styles.lede}>
              Monitor water quality, dosing and chemical stock — wherever the shift takes you.
            </Text>
          )}

          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>{challenge ? 'Enter your code' : 'Sign in'}</Text>
                <Text style={styles.cardSubtitle}>
                  {challenge ? codeDestination(challenge.delivery, address) : 'Use your plant credentials'}
                </Text>
              </View>
              {challenge ? null : <StatusPill label="Secure" tone="success" />}
            </View>

            {params.notice ? (
              <Alert tone="success" testID="login-notice">
                {params.notice}
              </Alert>
            ) : null}
            {endedReason && !params.notice && !challenge ? (
              <Alert tone={ENDED[endedReason].tone} title={ENDED[endedReason].title}>
                {ENDED[endedReason].text}
              </Alert>
            ) : null}
            {formError ? (
              <Alert tone="danger" testID="login-error">
                {formError}
              </Alert>
            ) : null}

            {challenge ? (
              <CodeField
                testID="login-code"
                label="Verification code"
                value={code}
                onChange={setCode}
                onComplete={(value) => void submitCode(value)}
                editable={!verifying}
              />
            ) : (
              <>
            <TextField
              testID="login-email"
              label="Work e-mail"
              value={email}
              onChangeText={(value) => {
                setEmail(value);
                if (errors.email) setErrors((current) => ({ ...current, email: undefined }));
              }}
              placeholder="you@company.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              error={errors.email}
              left={<Mail size={18} color={colors.ink[400]} />}
              returnKeyType="next"
            />

            <PasswordField
              testID="login-password"
              label="Password"
              value={password}
              onChangeText={(value) => {
                setPassword(value);
                if (errors.password) setErrors((current) => ({ ...current, password: undefined }));
              }}
              placeholder="Enter your password"
              error={errors.password}
              left={<Lock size={18} color={colors.ink[400]} />}
              rightLabel="Forgot?"
              onRightLabelPress={() => router.push('/forgot-password')}
              returnKeyType="go"
              onSubmitEditing={() => void requestCode()}
            />
              </>
            )}
            <Button
              testID="login-submit"
              title={challenge ? 'Verify code' : 'Sign in'}
              disabled={!!challenge && code.length !== 6}
              size="lg"
              onPress={() => void (challenge ? submitCode() : requestCode())}
              loading={isLoading || verifying}
              iconRight={<ArrowRight size={18} color={colors.white} />}
              style={styles.submit}
            />
            {challenge ? (
              <View style={styles.codeActions}>
                <Button
                  title="Back"
                  size="sm"
                  variant="ghost"
                  disabled={verifying}
                  onPress={() => {
                    setChallenge(null);
                    setFormError(null);
                  }}
                />
                <Button
                  title={resendIn > 0 ? `New code in ${resendIn}s` : 'Send a new code'}
                  size="sm"
                  variant="ghost"
                  disabled={resendIn > 0 || isLoading}
                  onPress={() => void requestCode()}
                />
              </View>
            ) : null}

            <View style={styles.divider} />
            <View style={styles.note}>
              <ShieldCheck size={16} color={colors.ink[400]} style={styles.noteIcon} />
              <Text style={styles.noteText}>
                Access is limited to authorised plant personnel. Every sign-in attempt is recorded.
              </Text>
            </View>
          </View>

          <Text style={styles.footer}>
            Chemie Water Technologies · RO-Wise mobile companion
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  ringA: {
    position: 'absolute',
    top: -120,
    right: -140,
    width: 360,
    height: 360,
    borderRadius: 180,
    borderWidth: 1.5,
    borderColor: 'rgba(107,216,215,0.12)',
  },
  ringB: {
    position: 'absolute',
    top: 40,
    right: -220,
    width: 460,
    height: 460,
    borderRadius: 230,
    borderWidth: 1.5,
    borderColor: 'rgba(107,216,215,0.08)',
  },
  scroll: { flexGrow: 1, paddingHorizontal: 20 },
  eyebrow: {
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: 1.8,
    color: colors.brand[300],
    marginTop: 34,
  },
  headline: {
    fontFamily: fonts.extrabold,
    fontSize: 40,
    lineHeight: 43,
    letterSpacing: -1.2,
    color: colors.white,
    marginTop: 14,
  },
  headlineAccent: { color: colors.brand[300] },
  lede: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink[300],
    marginTop: 14,
    maxWidth: 330,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 28,
    padding: 20,
    marginTop: 26,
    ...shadows.raised,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 18 },
  cardTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.5,
    color: colors.ink[900],
  },
  cardSubtitle: { fontFamily: fonts.regular, fontSize: 14, color: colors.ink[500], marginTop: 2 },
  submit: { marginTop: 4 },
  codeActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, marginHorizontal: -8 },
  divider: { height: 1, backgroundColor: colors.ink[100], marginVertical: 16 },
  note: { flexDirection: 'row', alignItems: 'flex-start' },
  noteIcon: { marginRight: 8, marginTop: 1 },
  noteText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: colors.ink[500] },
  footer: {
    fontFamily: fonts.regular,
    fontSize: 11.5,
    color: colors.ink[500],
    textAlign: 'center',
    marginTop: 26,
  },
});
