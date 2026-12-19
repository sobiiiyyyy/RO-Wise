import type {
  CreateUserInput,
  CredentialDelivery,
  IssuedCredentialsResponse,
  ManagedUser,
  PaginationMeta,
  UpdateUserInput,
  UserListQuery,
} from '@ro-wise/shared';
import { env } from '../config/env.ts';
import { withTransaction } from '../config/database.ts';
import type { Actor } from '../models/common.model.ts';
import { toManagedUser } from '../models/user.model.ts';
import * as adminUserRepository from '../repositories/admin-user.repository.ts';
import * as tokenRepository from '../repositories/token.repository.ts';
import { assertPermission } from '../utils/authorization.ts';
import { AppError, conflict, notFound } from '../utils/errors.ts';
import { generateTemporaryPassword, hashPassword } from '../utils/password.ts';
import { writeAudit } from './audit.service.ts';
import { credentialsEmail, sendMail } from './mail.service.ts';

/**
 * Staff account administration — super administrator only (`user:manage`).
 *
 * Rules:
 *   • the server generates the temporary password; an administrator never picks one
 *   • the password is e-mailed and never stored in plain text or logged
 *   • the account must change it at first sign-in, before it can reach any data
 *   • a temporary password expires after TEMP_PASSWORD_TTL_HOURS
 *   • an administrator cannot deactivate or demote themselves, and the last active
 *     super administrator cannot be removed — the system must stay administrable
 */

async function load(id: string): Promise<ManagedUser> {
  const row = await adminUserRepository.findUser(id);
  if (!row) throw notFound('User not found');
  const plants = await adminUserRepository.membershipsFor([id]);
  return toManagedUser(row, plants.get(id) ?? []);
}

export async function listUsers(
  actor: Actor,
  options: UserListQuery
): Promise<{ items: ManagedUser[]; meta: PaginationMeta }> {
  assertPermission(actor, 'user:manage');
  const { rows, meta } = await adminUserRepository.listUsers(options);
  const plants = await adminUserRepository.membershipsFor(rows.map((row) => row.id));
  return { items: rows.map((row) => toManagedUser(row, plants.get(row.id) ?? [])), meta };
}

export async function getUser(actor: Actor, id: string): Promise<ManagedUser> {
  assertPermission(actor, 'user:manage');
  return load(id);
}

const expiry = () => new Date(Date.now() + env.TEMP_PASSWORD_TTL_HOURS * 3_600_000);

async function deliver(
  user: ManagedUser,
  temporaryPassword: string,
  expiresAt: Date,
  reason: 'created' | 'reset'
): Promise<{ delivery: CredentialDelivery; temporaryPassword?: string }> {
  const outcome = await sendMail(
    credentialsEmail({ fullName: user.fullName, email: user.email, temporaryPassword, expiresAt, reason })
  );

  if (outcome.status === 'sent') {
    return { delivery: { status: 'sent', message: `Credentials e-mailed to ${user.email}` } };
  }

  // Not delivered: hand the password to the administrator exactly once so the account
  // is still usable. It is in this response only — never persisted, never logged.
  return {
    delivery:
      outcome.status === 'disabled'
        ? { status: 'disabled', message: 'E-mail is not configured on this server (SMTP_HOST is empty).' }
        : { status: 'failed', message: `The e-mail could not be sent: ${outcome.error}` },
    temporaryPassword,
  };
}

export async function createUser(actor: Actor, input: CreateUserInput): Promise<IssuedCredentialsResponse> {
  assertPermission(actor, 'user:manage');

  if (await adminUserRepository.emailExists(input.email)) {
    throw conflict(`An account with ${input.email} already exists`);
  }

  const plantIds = input.plants.map((entry) => entry.plantId);
  const existing = await adminUserRepository.existingPlantIds(plantIds);
  const missing = plantIds.filter((id) => !existing.has(id));
  if (missing.length > 0) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_FAILED',
      message: 'One or more plants do not exist',
      details: missing.map((id) => ({ path: 'plants', message: `Unknown plant ${id}` })),
    });
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const expiresAt = expiry();

  const created = await withTransaction(async (client) => {
    const row = await adminUserRepository.insertUser(client, {
      email: input.email,
      fullName: input.fullName,
      globalRole: input.globalRole,
      passwordHash,
      tempPasswordExpiresAt: expiresAt,
      createdBy: actor.userId,
    });
    for (const assignment of input.plants) {
      await adminUserRepository.assignPlant(client, row.id, assignment.plantId, assignment.role);
    }
    return row;
  });

  const user = await load(created.id);
  const result = await deliver(user, temporaryPassword, expiresAt, 'created');

  await writeAudit({
    userId: actor.userId,
    action: 'user.created',
    entityType: 'user',
    entityId: user.id,
    metadata: {
      email: user.email,
      globalRole: user.globalRole,
      plants: input.plants.length,
      credentialDelivery: result.delivery.status,
    },
  });

  return { user, ...result };
}

export async function updateUser(actor: Actor, id: string, input: UpdateUserInput): Promise<ManagedUser> {
  assertPermission(actor, 'user:manage');
  const current = await load(id);

  const demoting = input.globalRole !== undefined && input.globalRole !== 'super_admin' && current.globalRole === 'super_admin';
  const deactivating = input.status === 'inactive' && current.status === 'active';

  if (id === actor.userId && (demoting || deactivating)) {
    throw conflict('You cannot deactivate or demote your own account');
  }
  if ((demoting || deactivating) && current.globalRole === 'super_admin') {
    if ((await adminUserRepository.countActiveSuperAdmins()) <= 1) {
      throw conflict('The system must keep at least one active super administrator');
    }
  }

  await adminUserRepository.updateUser(id, input);

  // Deactivation must take effect now, not when a refresh token happens to expire.
  if (deactivating) await tokenRepository.revokeAllUserTokens(id);

  await writeAudit({
    userId: actor.userId,
    action: deactivating ? 'user.deactivated' : input.status === 'active' ? 'user.reactivated' : 'user.updated',
    entityType: 'user',
    entityId: id,
    metadata: { fields: Object.keys(input) },
  });

  return load(id);
}

/** Issues a fresh temporary password (forgotten password, expired invitation). */
export async function resetCredentials(actor: Actor, id: string): Promise<IssuedCredentialsResponse> {
  assertPermission(actor, 'user:manage');
  const current = await load(id);
  if (current.status !== 'active') throw conflict('Reactivate the account before issuing new credentials');
  if (id === actor.userId) throw conflict('Use "Change password" for your own account');

  const temporaryPassword = generateTemporaryPassword();
  const expiresAt = expiry();
  await adminUserRepository.setTemporaryPassword(id, await hashPassword(temporaryPassword), expiresAt);
  const revoked = await tokenRepository.revokeAllUserTokens(id);

  const user = await load(id);
  const result = await deliver(user, temporaryPassword, expiresAt, 'reset');

  await writeAudit({
    userId: actor.userId,
    action: 'user.credentials_reset',
    entityType: 'user',
    entityId: id,
    metadata: { revokedSessions: revoked, credentialDelivery: result.delivery.status },
  });

  return { user, ...result };
}
