import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { loginSchema, type LoginInput } from '@ro-wise/shared';
import { useLoginMutation } from '@/features/auth/api';
import { useAppDispatch } from '@/app/hooks';
import { credentialsReceived } from '@/features/auth/authSlice';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { ApiError } from '@/lib/errors';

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
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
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

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const session = await login(values).unwrap();
      dispatch(
        credentialsReceived({ accessToken: session.accessToken, user: session.user })
      );
      navigate(session.user.mustChangePassword ? '/change-password' : redirectTo, { replace: true });
    } catch (error) {
      setFormError(ApiError.from(error).message);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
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
          invalid={Boolean(errors.password)}
          {...register('password')}
        />
      </Field>

      <div className="-mt-1 flex justify-end">
        <Link to="/forgot-password" className="text-xs font-medium text-brand-700 hover:text-brand-800 hover:underline">
          Forgot password?
        </Link>
      </div>

      <Button type="submit" className="w-full" loading={isLoading || isSubmitting}>
        Sign in
      </Button>
    </form>
  );
}
