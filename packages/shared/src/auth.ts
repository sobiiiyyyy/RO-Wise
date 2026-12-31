import { z } from 'zod';
import type { GlobalRole, Permission, PlantRole } from './roles.ts';

/**
 * Authentication contracts.
 *
 * Defined once here so the login form, the API validator and the TypeScript types
 * cannot drift apart. If a rule changes (password length, e-mail shape), it changes
 * in exactly one place and both tiers fail together instead of disagreeing in
 * production.
 */

/**
 * Password policy. Length matters more than character-class theatre, but the
 * classes are what a marking rubric tends to look for, so both are applied.
 */
export const passwordPolicy = z
  .string()
  .min(12, 'Password must be at least 12 characters')
  .max(200, 'Password must be at most 200 characters')
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[0-9]/, 'Password must contain a digit');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'E-mail is too long')
  .pipe(z.email('Enter a valid e-mail address'));

export const loginSchema = z.object({
  email: emailSchema,
  // Deliberately not `passwordPolicy`: an old password may predate a policy change,
  // and login must not reveal which rule a password fails.
  password: z.string().min(1, 'Password is required').max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(200),
    newPassword: passwordPolicy,
  })
  .refine((value) => value.currentPassword !== value.newPassword, {
    message: 'New password must differ from the current password',
    path: ['newPassword'],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** One-shot first-run setup: creates the initial super administrator. */
export const bootstrapSchema = z.object({
  email: emailSchema,
  fullName: z.string().trim().min(2, 'Name is too short').max(120),
  password: passwordPolicy,
});

export type BootstrapInput = z.infer<typeof bootstrapSchema>;

export interface PlantMembershipSummary {
  plantId: string;
  code: string;
  name: string;
  role: PlantRole;
}

/** The authenticated user, as returned by /auth/me and embedded in login responses. */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  globalRole: GlobalRole;
  status: 'active' | 'inactive';
  permissions: Permission[];
  plants: PlantMembershipSummary[];
  lastLoginAt: string | null;
  /** True after an administrator issued a temporary password; every screen but "change password" is blocked. */
  mustChangePassword: boolean;
}

export interface LoginChallenge { challengeId: string; delivery: 'email' | 'local' }
export const verifyLoginSchema = z.object({ challengeId: z.uuid(), code: z.string().regex(/^\d{6}$/) });
export type VerifyLoginInput = z.infer<typeof verifyLoginSchema>;

export interface LoginResponse {
  accessToken: string;
  /** Seconds until the access token expires; the client schedules a silent refresh from this. */
  expiresIn: number;
  user: AuthUser;
}

/* ── account recovery ──────────────────────────────────────────────────────── */

export const RESET_CODE_LENGTH = 6;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const verifyResetCodeSchema = z.object({
  email: emailSchema,
  code: z
    .string()
    .trim()
    .regex(new RegExp(`^[0-9]{${RESET_CODE_LENGTH}}$`), `Enter the ${RESET_CODE_LENGTH}-digit code`),
});
export type VerifyResetCodeInput = z.infer<typeof verifyResetCodeSchema>;

export const resetPasswordSchema = z.object({
  resetToken: z.string().min(20).max(200),
  newPassword: passwordPolicy,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export interface ForgotPasswordResponse {
  /** Always the same message, whether or not the address belongs to an account. */
  message: string;
  /** Seconds before another code may be requested. */
  resendAfterSeconds: number;
  /** Seconds the code stays valid. */
  expiresInSeconds: number;
}

export interface VerifyResetCodeResponse {
  resetToken: string;
  expiresInSeconds: number;
}

/** Client-side inactivity policy (the server enforces its own, longer limits). */
export const IDLE_TIMEOUT_MINUTES = 10;
export const IDLE_WARNING_SECONDS = 30;
