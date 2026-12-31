import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { loginSchema, type LoginChallenge, type LoginInput } from '@ro-wise/shared';
import { useLoginMutation, useVerifyLoginMutation } from '@/features/auth/api';
import { useAppDispatch } from '@/app/hooks';
import { credentialsReceived } from '@/features/auth/authSlice';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { OtpInput } from '@/components/ui/OtpInput';
import { codeDestination } from '@/lib/demoMail';
import { ApiError } from '@/lib/errors';

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

/**
 * Login form.
 *
 * The Zod schema comes from `@ro-wise/shared` — the same object the API validates
 * with. Client-side validation therefore cannot drift from server-side validation:
 * a rule change lands in one file and both sides update.
 */
export function LoginForm() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [login, { isLoading }] = useLoginMutation();
  const [verify, { isLoading: verifying }] = useVerifyLoginMutation();
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
  const [code, setCode] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const submitting = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    getValues,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const routeState = location.state as
    | { from?: string; notice?: string; noticeTitle?: string; noticeTone?: 'success' | 'info' | 'warning' }
    | null;
  const redirectTo = routeState?.from ?? '/';
  const notice = routeState?.notice;

  const email = getValues('email').trim().toLowerCase();

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  async function requestCode(values: LoginInput) {
    setFormError(null);
    try {
      const next = await login(values).unwrap();
      setCode('');
      setChallenge(next);
      setResendIn(RESEND_SECONDS);
    } catch (error) {
      setFormError(ApiError.from(error).message);
    }
  }

  async function submitCode(value = code) {
    if (!challenge || value.length !== CODE_LENGTH || submitting.current) return;
    submitting.current = true;
    setFormError(null);
    try {
      const session = await verify({ challengeId: challenge.challengeId, code: value }).unwrap();
      dispatch(credentialsReceived({ accessToken: session.accessToken, user: session.user }));
      navigate(session.user.mustChangePassword ? '/change-password' : redirectTo, { replace: true });
    } catch (error) {
      setCode('');
      setFormError(ApiError.from(error).message);
    } finally {
      submitting.current = false;
    }
  }

  if (challenge) {
    return (
      <form
        noValidate
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submitCode();
        }}
      >
        <Heading title="Enter your sign-in code">{codeDestination(challenge.delivery, email)}</Heading>
        {formError ? (
          <Alert tone="danger" title="Sign-in failed">
            {formError}
          </Alert>
        ) : null}
        <OtpInput
          length={CODE_LENGTH}
          label="Verification code"
          value={code}
          onChange={setCode}
          onComplete={(value) => void submitCode(value)}
          invalid={Boolean(formError)}
          disabled={verifying}
        />
        <Button type="submit" className="h-11 w-full" disabled={code.length !== CODE_LENGTH} loading={verifying}>
          Verify code
        </Button>
        <div className="flex items-center justify-between text-xs">
          <button
            type="button"
            className="min-h-10 font-medium text-ink-600 hover:text-ink-900"
            disabled={verifying}
            onClick={() => {
              setChallenge(null);
              setFormError(null);
            }}
          >
            Back to sign in
          </button>
          <button
            type="button"
            className="min-h-10 font-medium text-brand-700 hover:underline disabled:cursor-not-allowed disabled:text-ink-500 disabled:no-underline"
            disabled={resendIn > 0 || isLoading}
            onClick={() => void requestCode(getValues())}
          >
            {resendIn > 0 ? `Send a new code in ${resendIn}s` : 'Send a new code'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit(requestCode)} noValidate className="space-y-4">
      <Heading title="Sign in to your account">Use the credentials issued by your plant administrator.</Heading>
      {notice && !formError ? (
        <Alert tone={routeState?.noticeTone ?? 'success'} title={routeState?.noticeTitle ?? 'Password updated'}>
          {notice}
        </Alert>
      ) : null}
      {formError ? (
        <Alert tone="danger" title="Sign-in failed">
          {formError}
        </Alert>
      ) : null}

      <Field label="E-mail" htmlFor="email" required error={errors.email?.message}>
        <Input
          id="email"
          type="email"
          autoComplete="username"
          autoFocus
          placeholder="you@example.com"
          className="h-11"
          invalid={Boolean(errors.email)}
          {...register('email')}
        />
      </Field>

      <Field label="Password" htmlFor="password" required error={errors.password?.message}>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••••••"
          className="h-11"
          invalid={Boolean(errors.password)}
          {...register('password')}
        />
      </Field>

      <div className="flex justify-end">
        <Link to="/forgot-password" className="text-xs font-medium text-brand-700 hover:text-brand-800 hover:underline">
          Forgot password?
        </Link>
      </div>

      <Button type="submit" className="h-11 w-full" loading={isLoading || isSubmitting}>
        Sign in
      </Button>
    </form>
  );
}

function Heading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="pb-2">
      <h2 className="text-2xl font-semibold tracking-tight text-ink-900">{title}</h2>
      <p className="mt-1.5 break-words text-sm text-ink-600">{children}</p>
    </div>
  );
}
