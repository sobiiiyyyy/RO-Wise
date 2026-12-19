import type { ErrorCode } from '@ro-wise/shared';

export interface AppErrorOptions {
  status: number;
  code: ErrorCode;
  message: string;
  details?: unknown;
  cause?: unknown;
}

/**
 * The only error type services should throw. The HTTP layer maps it to a
 * response envelope; anything else becomes a 500 with no internal detail leaked.
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: unknown;

  constructor({ status, code, message, details, cause }: AppErrorOptions) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  toJSON(): { code: ErrorCode; message: string; details?: unknown } {
    return this.details === undefined
      ? { code: this.code, message: this.message }
      : { code: this.code, message: this.message, details: this.details };
  }
}

const create =
  (status: number, code: ErrorCode) =>
  (message: string, details?: unknown, cause?: unknown): AppError =>
    new AppError({ status, code, message, details, cause });

export const badRequest = create(400, 'VALIDATION_FAILED');
export const unauthenticated = create(401, 'UNAUTHENTICATED');
export const invalidCredentials = create(401, 'INVALID_CREDENTIALS');
export const forbidden = create(403, 'FORBIDDEN');
export const notFound = create(404, 'NOT_FOUND');
export const conflict = create(409, 'CONFLICT');
export const rateLimited = create(429, 'RATE_LIMITED');
export const dependencyUnavailable = create(503, 'DEPENDENCY_UNAVAILABLE');
export const internalError = create(500, 'INTERNAL_ERROR');
