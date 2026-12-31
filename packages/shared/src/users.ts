import { z } from 'zod';
import { emailSchema, verifyLoginSchema, type PlantMembershipSummary } from './auth.ts';
import { paginationSchema } from './pagination.ts';
import { GLOBAL_ROLES, PLANT_ROLES, type GlobalRole } from './roles.ts';

/**
 * Staff account administration (super admin only).
 *
 * An administrator never chooses a password for someone else: the server generates a
 * temporary one, e-mails it, and the account must change it at first sign-in.
 */

export const USER_STATUSES = ['active', 'inactive'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const plantAssignmentSchema = z.object({
  plantId: z.uuid('Choose a plant'),
  role: z.enum(PLANT_ROLES),
});

export const createUserSchema = z.object({
  email: emailSchema,
  fullName: z.string().trim().min(2, 'Name is too short').max(120),
  globalRole: z.enum(GLOBAL_ROLES).default('user'),
  plants: z
    .array(plantAssignmentSchema)
    .max(50)
    .default([])
    .refine((list) => new Set(list.map((entry) => entry.plantId)).size === list.length, {
      message: 'Each plant can be assigned once',
    }),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    /** Another person's sign-in address. Your own goes through the e-mail change with a code. */
    email: emailSchema.optional(),
    fullName: z.string().trim().min(2, 'Name is too short').max(120).optional(),
    globalRole: z.enum(GLOBAL_ROLES).optional(),
    status: z.enum(USER_STATUSES).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

/** Changing your own sign-in e-mail: the current password, then the code sent to the new address. */
export const requestEmailChangeSchema = z.object({
  newEmail: emailSchema,
  currentPassword: z.string().min(1, 'Enter your current password').max(200),
});
export type RequestEmailChangeInput = z.infer<typeof requestEmailChangeSchema>;

export const verifyEmailChangeSchema = verifyLoginSchema;
export type VerifyEmailChangeInput = z.infer<typeof verifyEmailChangeSchema>;

export interface EmailChangeChallenge {
  challengeId: string;
  newEmail: string;
  delivery: 'email' | 'local';
}

export const userListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(USER_STATUSES).optional(),
  globalRole: z.enum(GLOBAL_ROLES).optional(),
});
export type UserListQuery = z.infer<typeof userListQuerySchema>;

export interface ManagedUser {
  id: string;
  email: string;
  fullName: string;
  globalRole: GlobalRole;
  status: UserStatus;
  mustChangePassword: boolean;
  tempPasswordExpiresAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  plants: PlantMembershipSummary[];
}

/** How the credentials reached (or failed to reach) the new user. */
export interface CredentialDelivery {
  status: 'sent' | 'failed' | 'disabled';
  message: string;
}

export interface IssuedCredentialsResponse {
  user: ManagedUser;
  delivery: CredentialDelivery;
  /**
   * Present ONLY when the e-mail could not be sent, so the administrator can hand the
   * password over another way. It is never stored and never shown again.
   */
  temporaryPassword?: string;
}
