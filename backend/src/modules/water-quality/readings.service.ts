import {
  hasPermission,
  MAX_FUTURE_MINUTES,
  type CreateReadingInput,
  type GlobalRole,
  type Permission,
  type ReadingDetail,
  type ReadingListQuery,
  type ReadingSummary,
  type UpdateReadingInput,
  type VoidReadingInput,
  type WaterQualityParameter,
} from '@ro-wise/shared';
import type { PaginationMeta } from '@ro-wise/shared';
import { AppError, conflict, forbidden, notFound } from '../../config/errors.ts';
import { writeAudit } from '../../lib/audit.ts';
import * as repository from './readings.repository.ts';

/**
 * Water-quality records.
 *
 * The validation matrix is the point of this module. A reading is a legal record of
 * what a plant measured, so the rules are enforced server-side regardless of what the
 * form allowed:
 *
 *   • the plant must be one the caller can reach
 *   • the sample point must be a real point (schema)
 *   • the timestamp must not be in the future
 *   • every parameter must exist, use its canonical unit, and sit inside its
 *     plausibility bounds
 *   • a plant cannot hold two live readings for the same point and instant
 *   • a final reading is immutable — corrections are a void plus a new reading
 */

export interface Actor {
  userId: string;
  globalRole: GlobalRole;
  permissions: Permission[];
}

const isSuperAdmin = (actor: Actor) => actor.globalRole === 'super_admin';

function requirePermission(actor: Actor, permission: Permission): void {
  if (!hasPermission(actor.permissions, permission)) {
    throw forbidden(`This action requires: ${permission}`);
  }
}

export async function listParameters(): Promise<WaterQualityParameter[]> {
  return repository.listParameters();
}

export async function listReadings(
  actor: Actor,
  query: ReadingListQuery
): Promise<{ items: ReadingSummary[]; meta: PaginationMeta }> {
  return repository.listReadings(
    { isSuperAdmin: isSuperAdmin(actor), userId: actor.userId },
    query
  );
}

export async function getReading(actor: Actor, readingId: string): Promise<ReadingDetail> {
  const reading = await repository.findReading(
    { isSuperAdmin: isSuperAdmin(actor), userId: actor.userId },
    readingId
  );
  if (!reading) throw notFound('Reading not found');
  return reading;
}

/* ── validation ───────────────────────────────────────────────────────────── */

interface ValidationIssue {
  path: string;
  message: string;
}

/**
 * Validates measurements against the parameter master.
 *
 * Returns every problem at once rather than throwing on the first: an operator who
 * mistyped three values should see three corrections, not three round trips.
 */
function validateItems(
  items: readonly { parameterId: string; value: number; unit: string }[],
  parameters: Map<string, WaterQualityParameter>
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const seen = new Set<string>();

  for (const [index, item] of items.entries()) {
    const parameter = parameters.get(item.parameterId);

    if (!parameter) {
      issues.push({ path: `items.${index}.parameterId`, message: 'Unknown parameter' });
      continue;
    }

    if (seen.has(item.parameterId)) {
      issues.push({
        path: `items.${index}.parameterId`,
        message: `${parameter.name} is recorded twice`,
      });
      continue;
    }
    seen.add(item.parameterId);

    if (item.unit !== parameter.canonicalUnit) {
      issues.push({
        path: `items.${index}.unit`,
        message: `${parameter.name} is recorded in ${parameter.canonicalUnit}, not ${item.unit}`,
      });
    }

    if (parameter.minAllowed !== null && item.value < parameter.minAllowed) {
      issues.push({
        path: `items.${index}.value`,
        message: `${parameter.name} of ${item.value} is below the plausible minimum (${parameter.minAllowed})`,
      });
    }

    if (parameter.maxAllowed !== null && item.value > parameter.maxAllowed) {
      issues.push({
        path: `items.${index}.value`,
        message: `${parameter.name} of ${item.value} is above the plausible maximum (${parameter.maxAllowed})`,
      });
    }
  }

  return issues;
}

function assertNotFuture(sampledAt: string): void {
  const limit = Date.now() + MAX_FUTURE_MINUTES * 60_000;
  if (new Date(sampledAt).getTime() > limit) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_FAILED',
      message: 'Sample time is in the future',
      details: [{ path: 'sampledAt', message: `Cannot be more than ${MAX_FUTURE_MINUTES} minutes ahead` }],
    });
  }
}

function throwIssues(issues: ValidationIssue[]): void {
  if (issues.length === 0) return;
  throw new AppError({
    status: 422,
    code: 'VALIDATION_FAILED',
    message: 'Some measurements are invalid',
    details: issues,
  });
}

/* ── create ───────────────────────────────────────────────────────────────── */

export async function createReading(
  actor: Actor,
  input: CreateReadingInput
): Promise<ReadingDetail> {
  requirePermission(actor, 'reading:create');

  const visible = await repository.canAccessPlant(
    actor.userId,
    input.plantId,
    isSuperAdmin(actor)
  );
  // 404 rather than 403: the caller must not learn that a plant they cannot reach exists.
  if (!visible) throw notFound('Plant not found');

  assertNotFuture(input.sampledAt);

  const parameters = new Map(
    (await repository.listParameters()).map((parameter) => [parameter.id, parameter])
  );
  throwIssues(validateItems(input.items, parameters));

  const duplicate = await repository.findDuplicate(input.plantId, input.samplePoint, input.sampledAt);
  if (duplicate) {
    throw conflict(
      'A reading already exists for this plant, sample point and time. Use a different time or void the existing one.'
    );
  }

  const created = await repository.createReading(
    {
      plantId: input.plantId,
      samplePoint: input.samplePoint,
      sampledAt: input.sampledAt,
      status: input.status,
      notes: input.notes ?? null,
      recordedBy: actor.userId,
    },
    input.items
  );

  await writeAudit({
    userId: actor.userId,
    action: 'reading.created',
    entityType: 'water_quality_reading',
    entityId: created.id,
    plantId: input.plantId,
    metadata: {
      samplePoint: input.samplePoint,
      sampledAt: input.sampledAt,
      status: input.status,
      parameters: input.items.length,
    },
  });

  return getReading(actor, created.id);
}

/* ── update ───────────────────────────────────────────────────────────────── */

export async function updateReading(
  actor: Actor,
  readingId: string,
  input: UpdateReadingInput
): Promise<ReadingDetail> {
  requirePermission(actor, 'reading:update');

  const current = await repository.findReading(
    { isSuperAdmin: isSuperAdmin(actor), userId: actor.userId },
    readingId
  );
  if (!current) throw notFound('Reading not found');

  if (current.status !== 'draft') {
    throw conflict(
      'A final reading cannot be edited. Void it and record a corrected reading instead.'
    );
  }

  // An operator may correct their own draft; changing someone else's needs the
  // authority that comes with the void permission (manager and above).
  if (current.recordedBy.id !== actor.userId && !hasPermission(actor.permissions, 'reading:void')) {
    throw forbidden('You can only edit your own draft readings');
  }

  if (input.sampledAt !== undefined) assertNotFuture(input.sampledAt);

  if (input.items !== undefined) {
    const parameters = new Map(
      (await repository.listParameters()).map((parameter) => [parameter.id, parameter])
    );
    throwIssues(validateItems(input.items, parameters));

    if (input.sampledAt !== undefined) {
      const duplicate = await repository.findDuplicate(
        current.plantId,
        current.samplePoint,
        input.sampledAt,
        readingId
      );
      if (duplicate) throw conflict('Another reading already exists at that time');
    }
  }

  await repository.updateReading(readingId, input, input.items);

  await writeAudit({
    userId: actor.userId,
    action: 'reading.updated',
    entityType: 'water_quality_reading',
    entityId: readingId,
    plantId: current.plantId,
    metadata: { fields: Object.keys(input) },
  });

  return getReading(actor, readingId);
}

/* ── void ─────────────────────────────────────────────────────────────────── */

export async function voidReading(
  actor: Actor,
  readingId: string,
  input: VoidReadingInput
): Promise<ReadingDetail> {
  requirePermission(actor, 'reading:void');

  const current = await repository.findReading(
    { isSuperAdmin: isSuperAdmin(actor), userId: actor.userId },
    readingId
  );
  if (!current) throw notFound('Reading not found');

  if (current.status === 'void') throw conflict('This reading is already voided');

  await repository.voidReading(readingId, input.reason);

  await writeAudit({
    userId: actor.userId,
    action: 'reading.voided',
    entityType: 'water_quality_reading',
    entityId: readingId,
    plantId: current.plantId,
    metadata: { reason: input.reason, previousStatus: current.status },
  });

  return getReading(actor, readingId);
}
