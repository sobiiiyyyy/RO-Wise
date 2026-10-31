import type { Request, Response } from 'express';
import {
  convert,
  findUnit,
  UNIT_CATEGORIES,
  type ConvertInput,
  type ConvertResponse,
} from '@ro-wise/shared';
import { AppError } from '../../config/errors.ts';
import { sendOk } from '../../lib/http.ts';

/** The conversion registry, grouped for the UI's cascading selects. */
export function unitsHandler(_req: Request, res: Response): void {
  sendOk(
    res,
    UNIT_CATEGORIES.map((category) => ({
      key: category.key,
      label: category.label,
      baseUnit: category.baseUnit,
      units: category.units.map((unit) => ({ unit: unit.unit, label: unit.label })),
    }))
  );
}

export function convertHandler(req: Request, res: Response): void {
  const input = req.body as ConvertInput;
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
              // The unit's own category, not the symbol treated as a category key.
              { path: 'from', message: `category: ${findUnit(outcome.from)?.category.key ?? 'unknown'}` },
              { path: 'to', message: `category: ${findUnit(outcome.to)?.category.key ?? 'unknown'}` },
            ],
    });
  }

  const response: ConvertResponse = {
    value: outcome.value,
    result: outcome.result,
    from: outcome.from,
    to: outcome.to,
    category: outcome.category,
  };

  sendOk(res, response);
}
