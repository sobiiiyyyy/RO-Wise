import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, KeyRound, Mail, ShieldCheck } from 'lucide-react';
import { passwordPolicy, RESET_CODE_LENGTH, emailSchema } from '@ro-wise/shared';
import { BrandMark } from '@/components/layout/Brand';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { OtpInput } from '@/components/ui/OtpInput';
import { PasswordRules } from '@/components/ui/PasswordRules';
import { useForgotPasswordMutation, useResetPasswordMutation, useVerifyResetCodeMutation } from '@/features/auth/api';
import { ApiError, fieldErrorsFrom } from '@/lib/errors';
import { cn } from '@/lib/cn';
import { useSessionStatus } from '@/features/auth/hooks';

type Step = 'email' | 'code' | 'password';

const STEPS: { key: Step; label: string }[] = [
  { key: 'email', label: 'E-mail' },
  { key: 'code', label: 'Verify' },
  { key: 'password', label: 'New password' },
];

/** Seconds left until `deadline` (epoch ms), re-rendering four times a second. */
function useSecondsUntil(deadline: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (deadline <= Date.now()) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= deadline) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [deadline]);
  return Math.max(0, Math.ceil((deadline - Math.min(now, deadline)) / 1000));
}

const mmss = (total: number) => `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;

/**
 * Self-service password recovery: e-mail → 6-digit code → new password.
 *
 * The screen never says whether an address has an account; the server answers every
 * request the same way and only real accounts receive a code.
 */
export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const status = useSessionStatus();
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [deadlines, setDeadlines] = useState({ resendAt: 0, expiresAt: 0 });

  const [requestCode, requestState] = useForgotPasswordMutation();
  const [verifyCode, verifyState] = useVerifyResetCodeMutation();
  const [resetPassword, resetState] = useResetPasswordMutation();

  const resendIn = useSecondsUntil(deadlines.resendAt);
  const expiresIn = useSecondsUntil(deadlines.expiresAt);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    setError(null);
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return setError('Enter a valid e-mail address.');
    try {
      const response = await requestCode({ email: parsed.data }).unwrap();
      setEmail(parsed.data);
      setInfo(response.message);
      const sentAt = Date.now();
      setDeadlines({
        resendAt: sentAt + response.resendAfterSeconds * 1000,
        expiresAt: sentAt + response.expiresInSeconds * 1000,
      });
      setCode('');
      setStep('code');
    } catch (caught) {
      setError(ApiError.from(caught).message);
    }
  }

  async function submitCode(value = code) {
    setError(null);
    if (value.length !== RESET_CODE_LENGTH) return setError(`Enter all ${RESET_CODE_LENGTH} digits.`);
    try {
      const response = await verifyCode({ email, code: value }).unwrap();
      setResetToken(response.resetToken);
      setInfo(null);
      setStep('password');
    } catch (caught) {
      setCode('');
      setError(ApiError.from(caught).message);
    }
  }

  async function submitPassword(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!passwordPolicy.safeParse(password).success) return setError('The new password does not meet the requirements.');
    if (password !== confirm) return setError('The two passwords do not match.');
    try {
      await resetPassword({ resetToken, newPassword: password }).unwrap();
      navigate('/login', {
        replace: true,
        state: {
          notice: 'Your password was reset and every other session was signed out. Sign in with your new password.',
          noticeTitle: 'Password reset',
        },
      });
    } catch (caught) {
      const apiError = ApiError.from(caught);
      const fields = fieldErrorsFrom(caught);
      setError(fields.newPassword ?? apiError.message);
      if (apiError.code === 'TOKEN_INVALID') {
        setStep('email');
        setResetToken('');
      }
    }
  }

  const stepIndex = STEPS.findIndex((entry) => entry.key === step);

  if (status === 'authenticated') return <Navigate to="/" replace />;

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink-50 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <BrandMark />
        </div>

        <div className="rounded-xl border border-ink-200 bg-white p-7 shadow-lift">
          {/* progress */}
          <ol className="mb-6 flex items-center gap-2" aria-label="Progress">
            {STEPS.map((entry, index) => (
              <li key={entry.key} className="flex flex-1 items-center gap-2">
                <span
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold transition-colors',
                    index < stepIndex
                      ? 'bg-brand-600 text-white'
                      : index === stepIndex
                        ? 'bg-white text-brand-700 ring-2 ring-brand-600'
                        : 'bg-ink-100 text-ink-500'
                  )}
                  aria-current={index === stepIndex ? 'step' : undefined}
                >
                  {index < stepIndex ? <Check className="h-3.5 w-3.5" aria-label="done" /> : index + 1}
                </span>
                <span className={cn('text-xs font-medium', index === stepIndex ? 'text-ink-900' : 'text-ink-500')}>
                  {entry.label}
                </span>
                {index < STEPS.length - 1 ? (
                  <span className={cn('h-px flex-1', index < stepIndex ? 'bg-brand-500' : 'bg-ink-200')} aria-hidden />
                ) : null}
              </li>
            ))}
          </ol>

          {step === 'email' ? (
            <form onSubmit={(event) => void sendCode(event)} noValidate className="space-y-4">
              <StepHeading icon={<Mail className="h-5 w-5" aria-hidden />} title="Forgot your password?">
                Enter your work e-mail. If it belongs to an RO-Wise account, we&apos;ll send a {RESET_CODE_LENGTH}-digit
                verification code.
              </StepHeading>
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <Field label="Work e-mail" htmlFor="reset-email" required>
                <Input
                  id="reset-email"
                  type="email"
                  autoComplete="username"
                  autoFocus
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                />
              </Field>
              <Button type="submit" className="w-full" loading={requestState.isLoading}>
                Send verification code
              </Button>
            </form>
          ) : null}

          {step === 'code' ? (
            <div className="space-y-4">
              <StepHeading icon={<ShieldCheck className="h-5 w-5" aria-hidden />} title="Enter verification code">
                {info} The code was sent to <strong className="text-ink-800">{email}</strong>.
              </StepHeading>
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <OtpInput
                length={RESET_CODE_LENGTH}
                label="Verification code"
                value={code}
                onChange={setCode}
                onComplete={(value) => void submitCode(value)}
                invalid={Boolean(error)}
                disabled={verifyState.isLoading || expiresIn === 0}
              />
              <div className="flex items-center justify-between text-xs">
                <span className={cn('num', expiresIn <= 60 ? 'text-warning' : 'text-ink-500')} aria-live="polite">
                  {expiresIn > 0 ? `Code expires in ${mmss(expiresIn)}` : 'The code has expired — request a new one.'}
                </span>
                <button
                  type="button"
                  onClick={() => void sendCode()}
                  disabled={resendIn > 0 || requestState.isLoading}
                  className="font-medium text-brand-700 hover:underline disabled:cursor-not-allowed disabled:text-ink-400 disabled:no-underline"
                >
                  {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
                </button>
              </div>
              <Button
                className="w-full"
                onClick={() => void submitCode()}
                loading={verifyState.isLoading}
                disabled={code.length !== RESET_CODE_LENGTH || expiresIn === 0}
              >
                Verify code
              </Button>
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setError(null);
                }}
                className="w-full text-center text-xs text-ink-500 hover:text-ink-800"
              >
                Use a different e-mail
              </button>
            </div>
          ) : null}

          {step === 'password' ? (
            <form onSubmit={(event) => void submitPassword(event)} noValidate className="space-y-4">
              <StepHeading icon={<KeyRound className="h-5 w-5" aria-hidden />} title="Choose a new password">
                Verified. Setting a new password signs you out on every device.
              </StepHeading>
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <Field label="New password" htmlFor="reset-new" required>
                <Input
                  id="reset-new"
                  type="password"
                  autoComplete="new-password"
                  autoFocus
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
              <PasswordRules value={password} />
              <Field
                label="Confirm new password"
                htmlFor="reset-confirm"
                required
                error={confirm.length > 0 && confirm !== password ? 'Passwords do not match' : undefined}
              >
                <Input
                  id="reset-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              </Field>
              <Button
                type="submit"
                className="w-full"
                loading={resetState.isLoading}
                disabled={!passwordPolicy.safeParse(password).success || password !== confirm}
              >
                Reset password
              </Button>
            </form>
          ) : null}
        </div>

        <div className="mt-4 flex justify-center">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs text-ink-500 hover:text-ink-800">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
            Back to sign in
          </Link>
        </div>
      </div>
    </div>
  );
}

function StepHeading({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-brand-100">
        {icon}
      </span>
      <h1 className="mt-4 text-xl font-semibold tracking-tight text-ink-900">{title}</h1>
      <p className="mt-1 text-sm text-ink-500">{children}</p>
    </div>
  );
}
