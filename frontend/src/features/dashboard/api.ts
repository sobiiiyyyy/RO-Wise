import type { ApiSuccessBody, DashboardQuery, DashboardSummary } from '@ro-wise/shared';
import { api } from '@/app/api';

export const dashboardApi = api.injectEndpoints({
  endpoints: (build) => ({
    getSummary: build.query<DashboardSummary, Partial<DashboardQuery>>({
      query: (params) => {
        const search = new URLSearchParams();
        if (params.plantId) search.set('plantId', params.plantId);
        if (params.days) search.set('days', String(params.days));
        const query = search.toString();
        return { url: query ? `/dashboard/summary?${query}` : '/dashboard/summary' };
      },
      transformResponse: (response: ApiSuccessBody<DashboardSummary>) => response.data,
      // A new reading must move the numbers; listing readings is the trigger.
      providesTags: (_result, _error, arg) => [
        { type: 'Reading', id: 'LIST' },
        { type: 'Plant', id: arg.plantId ?? 'LIST' },
        { type: 'Stock', id: arg.plantId ?? 'LIST' },
      ],
    }),
  }),
});

export const { useGetSummaryQuery } = dashboardApi;
