import type { ApiSuccessBody } from '@ro-wise/shared';
import { api } from '@/app/api';
import type { DatabaseHealthPayload, HealthPayload } from './types';

/**
 * `/health` and `/health/db` are the only endpoints in Phase 0. They exist to
 * prove the whole chain — browser → Vite proxy → Express → PostgreSQL — before
 * any feature is built on top of it.
 */
export const healthApi = api.injectEndpoints({
  endpoints: (build) => ({
    getHealth: build.query<HealthPayload, void>({
      query: () => ({ url: '/health' }),
      transformResponse: (response: ApiSuccessBody<HealthPayload>) => response.data,
      providesTags: ['Health'],
    }),
    getDatabaseHealth: build.query<DatabaseHealthPayload, void>({
      query: () => ({ url: '/health/db' }),
      transformResponse: (response: ApiSuccessBody<DatabaseHealthPayload>) => response.data,
      providesTags: ['Health'],
    }),
  }),
});

export const { useGetHealthQuery, useGetDatabaseHealthQuery } = healthApi;
