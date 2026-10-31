import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

/**
 * One API slice for the whole application.
 *
 * Feature modules extend it with `api.injectEndpoints`, so adding a module never
 * touches this file and never creates a second cache. Tag types are declared up
 * front to keep cache invalidation consistent as modules land.
 */
export const api = createApi({
  reducerPath: 'api',
  baseQuery: fetchBaseQuery({
    baseUrl: import.meta.env.VITE_API_URL ?? '/api/v1',
    credentials: 'include',
    // Resolve fetch at call time rather than at module load: tests replace
    // globalThis.fetch, and a captured reference would silently ignore the stub.
    fetchFn: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args),
    prepareHeaders: (headers) => {
      headers.set('accept', 'application/json');
      return headers;
    },
  }),
  tagTypes: ['Health', 'Auth', 'User', 'Plant', 'Member', 'Reading', 'Parameter', 'Audit'],
  endpoints: () => ({}),
});
