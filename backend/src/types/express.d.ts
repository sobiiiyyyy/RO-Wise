import type { GlobalRole, Permission } from '@ro-wise/shared';

/**
 * Express request augmentation.
 *
 * `id` is required (set by the requestId middleware before anything else runs);
 * `principal` is populated by the authentication middleware.
 */
declare module 'express-serve-static-core' {
  interface Request {
    id: string;
    principal?: AuthenticatedPrincipal;
  }
}

export interface AuthenticatedPrincipal {
  userId: string;
  email: string;
  fullName: string;
  globalRole: GlobalRole;
  permissions: Permission[];
  plantIds: string[];
}
