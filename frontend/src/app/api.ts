import {
  createApi,
  fetchBaseQuery,
  type BaseQueryApi,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import type { AuthUser } from '@ro-wise/shared';
import { API_BASE } from '@/lib/apiBase';
import {
  credentialsReceived,
  selectAccessToken,
  sessionExpired,
  type AuthRootState,
} from '@/features/auth/authSlice';

/**
 * The single API slice for the whole application.
 *
 * Two behaviours matter here beyond plain fetching:
 *
 *  1. **Auth header from memory.** The token is read from the Redux store on every
 *     request, so it never needs to be threaded through components.
 *
 *  2. **Single-flight refresh.** When the access token expires, N requests can fail
 *     with 401 at the same moment. If each one refreshed independently they would
 *     race, and the server's replay detection would (correctly) revoke the whole
 *     session. So exactly one refresh runs and every 401 waits on the same promise.
 */

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE,
  credentials: 'include',
  // Resolve fetch at call time so tests can replace globalThis.fetch.
  fetchFn: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args),
  prepareHeaders: (headers, api) => {
    const token = selectAccessToken(api.getState() as AuthRootState);
    if (token) headers.set('authorization', `Bearer ${token}`);
    headers.set('accept', 'application/json');
    return headers;
  },
});

let refreshInFlight: Promise<boolean> | null = null;

/** Attempts to mint a new access token from the refresh cookie. Concurrent callers share one request. */
function ensureRefreshed(api: BaseQueryApi): Promise<boolean> {
  refreshInFlight ??= (async () => {
    try {
      const response = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { accept: 'application/json' },
      });

      if (!response.ok) return false;

      const body = (await response.json()) as {
        data: { accessToken: string; user: AuthUser };
      };
      api.dispatch(
        credentialsReceived({ accessToken: body.data.accessToken, user: body.data.user })
      );
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

function isAuthEndpoint(args: string | FetchArgs): boolean {
  const url = typeof args === 'string' ? args : args.url;
  return url.startsWith('/auth/');
}

export const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  let result = await rawBaseQuery(args, api, extraOptions);

  const expired = result.error?.status === 401;
  // Never refresh in response to a failed login/refresh: that would loop forever.
  if (expired && !isAuthEndpoint(args)) {
    const refreshed = await ensureRefreshed(api);

    if (refreshed) {
      result = await rawBaseQuery(args, api, extraOptions);
    } else {
      api.dispatch(sessionExpired());
    }
  }

  return result;
};

export const api = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: ['Health', 'Auth', 'User', 'Plant', 'Member', 'Reading', 'Parameter', 'Audit', 'Chemical', 'Stock'],
  endpoints: () => ({}),
});
