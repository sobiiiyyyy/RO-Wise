import type { AuthUser, GlobalRole, ManagedUser, Permission, PlantMembershipSummary } from '@ro-wise/shared';

/** Row shape of `users` as selected by the user repository. */
export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  global_role: GlobalRole;
  status: 'active' | 'inactive';
  failed_attempts: number;
  locked_until: Date | null;
  last_login_at: Date | null;
  must_change_password: boolean;
  temp_password_expires_at: Date | null;
  password_changed_at: Date;
}

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  fullName: string;
  globalRole: GlobalRole;
}

/** Row shape of `refresh_tokens`. */
export interface RefreshTokenRow {
  id: string;
  user_id: string;
  family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
  replaced_by_token_id: string | null;
  created_at: Date;
}

export interface CreateRefreshTokenInput {
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  ip?: string | null;
  userAgent?: string | null;
}

/** The effective identity attached to an authenticated request. */
export interface Principal {
  userId: string;
  email: string;
  fullName: string;
  globalRole: AuthUser['globalRole'];
  permissions: Permission[];
  plantIds: string[];
  mustChangePassword: boolean;
  passwordChangedAt: Date;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

/* ── administration ───────────────────────────────────────────────────────── */

export interface ManagedUserRow {
  id: string;
  email: string;
  full_name: string;
  global_role: GlobalRole;
  status: 'active' | 'inactive';
  must_change_password: boolean;
  temp_password_expires_at: Date | null;
  last_login_at: Date | null;
  created_at: Date;
}

export function toManagedUser(row: ManagedUserRow, plants: PlantMembershipSummary[]): ManagedUser {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    globalRole: row.global_role,
    status: row.status,
    mustChangePassword: row.must_change_password,
    tempPasswordExpiresAt: row.temp_password_expires_at ? row.temp_password_expires_at.toISOString() : null,
    lastLoginAt: row.last_login_at ? row.last_login_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    plants,
  };
}

/** API field → column map for administrator edits. */
export const USER_UPDATABLE_COLUMNS: Readonly<Record<string, string>> = {
  fullName: 'full_name',
  globalRole: 'global_role',
  status: 'status',
};
