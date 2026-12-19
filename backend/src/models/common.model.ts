import type { GlobalRole, Permission } from '@ro-wise/shared';

/**
 * Cross-cutting domain types shared by every layer.
 *
 * `Actor` is who is performing an operation (built by the controller from the
 * authenticated principal); `Scope` is the narrower view a repository needs to
 * express plant visibility in SQL.
 */
export interface Actor {
  userId: string;
  globalRole: GlobalRole;
  permissions: Permission[];
}

export interface Scope {
  /** super_admin sees every plant. */
  isSuperAdmin: boolean;
  userId: string;
}

/** Network context captured for audit rows and session records. */
export interface RequestContext {
  ip?: string | undefined;
  userAgent?: string | undefined;
}

export const isSuperAdmin = (actor: Pick<Actor, 'globalRole'>): boolean =>
  actor.globalRole === 'super_admin';

export const scopeOf = (actor: Actor): Scope => ({
  isSuperAdmin: isSuperAdmin(actor),
  userId: actor.userId,
});
