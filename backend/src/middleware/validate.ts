import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

/**
 * Validates `req.body` against a Zod schema and replaces it with the parsed value.
 *
 * Two reasons to replace rather than just check:
 *  - unknown keys are stripped, so a client cannot smuggle extra fields into a
 *    service that spreads the object into SQL
 *  - coercions and defaults are applied once, at the boundary
 *
 * Failures are passed to the central error handler, which renders a 422 with the
 * field-level issues.
 */
export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(result.error);
      return;
    }
    req.body = result.data;
    next();
  };
}

/** Same contract for query strings (Express parses those into objects too). */
export function validateQuery<T>(schema: ZodType<T>): RequestHandler {
  return (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(result.error);
      return;
    }
    // Express 5 exposes req.query as a getter; hand the parsed copy to handlers.
    res.locals.query = result.data;
    next();
  };
}
