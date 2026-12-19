import {
  calculateDosing,
  calculateRoPerformance,
  convert,
  findUnit,
  UNIT_CATEGORIES,
  type CalcResult,
  type ConvertInput,
  type ConvertResponse,
  type DosingInput,
  type DosingRequestInput,
  type DosingResult,
  type RoPerformanceInput,
  type RoPerformanceResult,
} from '@ro-wise/shared';
import type { Actor } from '../models/common.model.ts';
import * as chemicalRepository from '../repositories/chemical.repository.ts';
import { assertPermission } from '../utils/authorization.ts';
import { AppError, notFound } from '../utils/errors.ts';

/**
 * Calculation engine service: unit conversion, RO performance and dosing.
 *
 * The formulas are pure functions in @ro-wise/shared (so the UI previews with the
 * exact same maths). This layer adds authorisation, chemical lookups and the mapping
 * of a calculation failure onto a 422.
 */

export interface UnitCategoryView {
  key: string;
  label: string;
  baseUnit: string;
  units: { unit: string; label: string }[];
}

function unwrap<T>(result: CalcResult<T>): T {
  if (result.ok) return result.value;
  throw new AppError({
    status: 422,
    code: 'VALIDATION_FAILED',
    message: result.reason,
    details: [{ path: result.field ?? 'input', message: result.reason }],
  });
}

export function listUnits(): UnitCategoryView[] {
  return UNIT_CATEGORIES.map((category) => ({
    key: category.key,
    label: category.label,
    baseUnit: category.baseUnit,
    units: category.units.map((unit) => ({ unit: unit.unit, label: unit.label })),
  }));
}

export function convertUnits(actor: Actor, input: ConvertInput): ConvertResponse {
  assertPermission(actor, 'calculation:run');
  const outcome = convert(input.value, input.from, input.to);

  if (!outcome.ok) {
    // A unit from another category is a user mistake, not a server error; say which
    // categories were involved so the message is actionable.
    const detail =
      outcome.reason === 'UNKNOWN_UNIT'
        ? `Unknown unit: ${outcome.unit}`
        : `${outcome.from} and ${outcome.to} measure different quantities`;

    throw new AppError({
      status: 422,
      code: 'VALIDATION_FAILED',
      message: detail,
      details:
        outcome.reason === 'UNKNOWN_UNIT'
          ? [{ path: 'unit', message: detail }]
          : [
              { path: 'from', message: `category: ${findUnit(outcome.from)?.category.key ?? 'unknown'}` },
              { path: 'to', message: `category: ${findUnit(outcome.to)?.category.key ?? 'unknown'}` },
            ],
    });
  }

  return {
    value: outcome.value,
    result: outcome.result,
    from: outcome.from,
    to: outcome.to,
    category: outcome.category,
  };
}

export function roPerformance(actor: Actor, input: RoPerformanceInput): RoPerformanceResult {
  assertPermission(actor, 'calculation:run');
  return unwrap(calculateRoPerformance(input));
}

export interface DosingResponse {
  input: DosingInput;
  result: DosingResult;
  chemical: { id: string; code: string; name: string; doseMinMgL: number | null; doseMaxMgL: number | null } | null;
  /** Non-blocking notes, e.g. a dose outside the supplier's stated range. */
  warnings: string[];
}

/**
 * Dosing. If a chemical is named, its strength and density come from master data
 * unless the caller overrides them, and the dose is compared with the supplier range.
 * The engine never proposes a dose — the engineer supplies it.
 */
export async function dosing(actor: Actor, request: DosingRequestInput): Promise<DosingResponse> {
  assertPermission(actor, 'calculation:run');

  const warnings: string[] = [];
  let chemical: DosingResponse['chemical'] = null;
  let strength = request.productStrengthPct;
  let density = request.densityKgL;

  if (request.chemicalId) {
    const found = await chemicalRepository.findChemicalById(request.chemicalId);
    if (!found) throw notFound('Chemical not found');
    chemical = {
      id: found.id,
      code: found.code,
      name: found.name,
      doseMinMgL: found.doseMinMgL,
      doseMaxMgL: found.doseMaxMgL,
    };
    strength ??= found.productStrengthPct;
    density ??= found.densityKgL;

    const range = `${found.doseMinMgL ?? '?'}–${found.doseMaxMgL ?? '?'} mg/L`;
    if (found.doseMinMgL !== null && request.doseMgL < found.doseMinMgL) {
      warnings.push(`Dose is below the supplier range for ${found.name} (${range})`);
    }
    if (found.doseMaxMgL !== null && request.doseMgL > found.doseMaxMgL) {
      warnings.push(`Dose is above the supplier range for ${found.name} (${range})`);
    }
  }

  if (strength === undefined || density === undefined) {
    throw new AppError({
      status: 422,
      code: 'VALIDATION_FAILED',
      message: 'Product strength and density are required',
      details: [{ path: 'productStrengthPct', message: 'Choose a chemical or enter strength and density' }],
    });
  }

  const input: DosingInput = {
    flowM3h: request.flowM3h,
    doseMgL: request.doseMgL,
    doseBasis: request.doseBasis,
    productStrengthPct: strength,
    densityKgL: density,
    solutionStrengthPct: request.solutionStrengthPct,
    operatingHoursPerDay: request.operatingHoursPerDay,
    stockKg: request.stockKg,
    pricePerKg: request.pricePerKg,
  };

  return { input, result: unwrap(calculateDosing(input)), chemical, warnings };
}
