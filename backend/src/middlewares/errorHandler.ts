import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import type { ErrorCode } from '@ro-wise/shared';
import { AppError } from '../utils/errors.ts';
import { logger } from '../utils/logger.ts';

interface NormalizedError {
  status: number;
  code: ErrorCode;
  message: string;
  details?: unknown;
}

interface PostgresError {
  code: string;
  constraint?: string;
  detail?: string;
}

function isPostgresError(error: unknown): error is PostgresError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as PostgresError).code === 'string'
  );
}

const PG_MESSAGES: Record<string, { status: number; code: ErrorCode; message: string }> = {
  '23505': { status: 409, code: 'CONFLICT', message: 'That record already exists' },
  '23503': { status: 422, code: 'VALIDATION_FAILED', message: 'Referenced record does not exist' },
  '23514': { status: 422, code: 'VALIDATION_FAILED', message: 'Value violates a database rule' },
  '22P02': { status: 422, code: 'VALIDATION_FAILED', message: 'Malformed value' },
  '22003': { status: 422, code: 'VALIDATION_FAILED', message: 'Numeric value out of range' },
};

function normalize(error: unknown): NormalizedError {
  if (error instanceof AppError) {
    return { status: error.status, code: error.code, message: error.message, details: error.details };
  }

  if (error instanceof ZodError) {
    return {
      status: 422,
      code: 'VALIDATION_FAILED',
      message: 'Request validation failed',
      details: error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }

  if (isPostgresError(error)) {
    const mapped = PG_MESSAGES[error.code];
    if (mapped) {
      return {
        ...mapped,
        details: error.constraint ? { constraint: error.constraint } : undefined,
      };
    }
  }

  // body-parser raises a SyntaxError carrying the raw body when JSON is malformed.
  if (error instanceof SyntaxError && 'body' in error) {
    return { status: 400, code: 'MALFORMED_JSON', message: 'Request body is not valid JSON' };
  }

  return { status: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong' };
}

/**
 * Single exit point for every failure: consistent envelope, no stack traces or
 * driver internals leaked to the client, full detail in the server log.
 */
export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  const normalized = normalize(error);
  const context = { requestId: req.id, method: req.method, path: req.originalUrl };

  if (normalized.status >= 500) {
    logger.error({ ...context, err: error }, 'request failed');
  } else {
    logger.warn({ ...context, code: normalized.code, status: normalized.status }, 'request rejected');
  }

  if (res.headersSent) {
    next(error);
    return;
  }

  res.status(normalized.status).json({
    error: {
      code: normalized.code,
      message: normalized.message,
      ...(normalized.details === undefined ? {} : { details: normalized.details }),
      requestId: req.id,
    },
  });
};
