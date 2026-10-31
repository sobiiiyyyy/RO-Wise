import type { ErrorCode } from '@ro-wise/shared';

/**
 * Normalises the several shapes an error can arrive in — an RTK Query
 * FetchBaseQueryError, an Error, or something unknown — into one readable object.
 *
 * The API always answers with `{ error: { code, message, requestId } }`. Components
 * should branch on `code`, never on the prose.
 */
export class ApiError extends Error {
  readonly code: ErrorCode | 'UNKNOWN';
  readonly status: number | undefined;
  readonly requestId: string | undefined;

  constructor(
    message: string,
    options: { code?: ErrorCode | 'UNKNOWN'; status?: number; requestId?: string } = {}
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = options.code ?? 'UNKNOWN';
    this.status = options.status;
    this.requestId = options.requestId;
  }

  static from(error: unknown): ApiError {
    if (error instanceof ApiError) return error;

    // RTK Query: { status, data }
    if (typeof error === 'object' && error !== null && 'data' in error) {
      const data = (error as { data?: unknown }).data;
      const status = (error as { status?: number }).status;

      if (data && typeof data === 'object' && 'error' in data) {
        const body = (data as { error?: { code?: ErrorCode; message?: string; requestId?: string } })
          .error;

        return new ApiError(body?.message ?? 'The request failed', {
          code: body?.code ?? 'UNKNOWN',
          status,
          requestId: body?.requestId,
        });
      }

      if (status === 500) {
        return new ApiError('The server could not process the request', { status });
      }
    }

    // RTK Query network error: { status: 'FETCH_ERROR' }
    if (typeof error === 'object' && error !== null && 'status' in error) {
      const status = (error as { status?: unknown }).status;
      if (status === 'FETCH_ERROR') {
        return new ApiError('Cannot reach the server. Is the API running?');
      }
    }

    if (error instanceof Error) return new ApiError(error.message);

    return new ApiError('Something went wrong');
  }
}

/** Human copy for the codes a user can actually reach. */
export function messageForCode(code: ErrorCode | 'UNKNOWN'): string {
  switch (code) {
    case 'INVALID_CREDENTIALS':
      return 'E-mail or password is incorrect.';
    case 'ACCOUNT_LOCKED':
      return 'Too many failed attempts. The account is temporarily locked.';
    case 'ACCOUNT_INACTIVE':
      return 'This account has been deactivated. Contact an administrator.';
    case 'RATE_LIMITED':
      return 'Too many attempts. Please wait a minute and try again.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
