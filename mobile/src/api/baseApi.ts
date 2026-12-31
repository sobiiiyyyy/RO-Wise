import {
  createApi,
  fetchBaseQuery,
  type BaseQueryApi,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react';
import { API_BASE, CLIENT_HEADER, CLIENT_HEADER_VALUE } from '@/lib/apiBase';
import {
  credentialsReceived,
  selectAccessToken,
  sessionExpired,
  type AuthRootState,
} from '@/features/auth/authSlice';
import { refreshSession } from '@/features/auth/session';

/**
 * The single RTK Query API slice for the mobile app.
 *
 *  - The access token is read from Redux on every request.
 *  - On a 401 the refresh token is exchanged once (single-flight) so concurrent
 *    requests never race the server's replay detection, then the request retries.
 *  - Every request identifies itself as the native client so the backend returns
 *    the refresh token in the body instead of a browser cookie.
 */
const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE,
  // Resolve fetch at call time so tests can replace globalThis.fetch.
  fetchFn: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args),
  prepareHeaders: (headers, api) => {
    const token = selectAccessToken(api.getState() as AuthRootState);
    if (token) headers.set('authorization', `Bearer ${token}`);
    headers.set('accept', 'application/json');
    headers.set(CLIENT_HEADER, CLIENT_HEADER_VALUE);
    return headers;
  },
});

let refreshInFlight: Promise<boolean> | null = null;

function ensureRefreshed(api: BaseQueryApi): Promise<boolean> {
  refreshInFlight ??= (async () => {
    const session = await refreshSession();
    if (!session) return false;
    api.dispatch(
      credentialsReceived({ accessToken: session.accessToken, user: session.user })
    );
    return true;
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
  tagTypes: ['Health', 'Auth', 'User', 'Plant', 'Member', 'Reading', 'Parameter', 'Chemical', 'Stock'],
  endpoints: () => ({}),
});
