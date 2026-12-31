import type {
  ApiSuccessBody,
  CreateReadingInput,
  PaginationMeta,
  ReadingDetail,
  ReadingListQuery,
  ReadingSummary,
  UpdateReadingInput,
  VoidReadingInput,
  WaterQualityParameter,
} from '@ro-wise/shared';
import { api } from '@/api/baseApi';

/** Water-quality endpoints — same paths and shapes as the web client. */
export const waterQualityApi = api.injectEndpoints({
  endpoints: (build) => ({
    listParameters: build.query<WaterQualityParameter[], void>({
      query: () => '/water-quality/parameters',
      transformResponse: (response: ApiSuccessBody<WaterQualityParameter[]>) => response.data,
      keepUnusedDataFor: 3600,
    }),

    listReadings: build.query<
      { items: ReadingSummary[]; meta: PaginationMeta },
      Partial<ReadingListQuery>
    >({
      query: (params) => {
        const search = new URLSearchParams();
        if (params.plantId) search.set('plantId', params.plantId);
        if (params.samplePoint) search.set('samplePoint', params.samplePoint);
        if (params.status) search.set('status', params.status);
        if (params.page) search.set('page', String(params.page));
        if (params.pageSize) search.set('pageSize', String(params.pageSize));
        const query = search.toString();
        return { url: query ? `/water-quality/readings?${query}` : '/water-quality/readings' };
      },
      transformResponse: (response: ApiSuccessBody<ReadingSummary[]>) => ({
        items: response.data,
        meta: (response.meta ?? { page: 1, pageSize: 20, total: 0, totalPages: 0 }) as PaginationMeta,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.items.map((reading) => ({ type: 'Reading' as const, id: reading.id })),
              { type: 'Reading' as const, id: 'LIST' },
            ]
          : [{ type: 'Reading' as const, id: 'LIST' }],
    }),

    getReading: build.query<ReadingDetail, string>({
      query: (id) => `/water-quality/readings/${id}`,
      transformResponse: (response: ApiSuccessBody<ReadingDetail>) => response.data,
      providesTags: (_result, _error, id) => [{ type: 'Reading', id }],
    }),

    createReading: build.mutation<ReadingDetail, CreateReadingInput>({
      query: (body) => ({ url: '/water-quality/readings', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<ReadingDetail>) => response.data,
      invalidatesTags: [
        { type: 'Reading', id: 'LIST' },
        { type: 'Plant', id: 'LIST' },
      ],
    }),

    updateReading: build.mutation<ReadingDetail, { id: string; changes: UpdateReadingInput }>({
      query: ({ id, changes }) => ({
        url: `/water-quality/readings/${id}`,
        method: 'PATCH',
        body: changes,
      }),
      transformResponse: (response: ApiSuccessBody<ReadingDetail>) => response.data,
      invalidatesTags: (_result, _error, { id }) => [
        { type: 'Reading', id },
        { type: 'Reading', id: 'LIST' },
      ],
    }),

    voidReading: build.mutation<ReadingDetail, { id: string; body: VoidReadingInput }>({
      query: ({ id, body }) => ({
        url: `/water-quality/readings/${id}/void`,
        method: 'POST',
        body,
      }),
      transformResponse: (response: ApiSuccessBody<ReadingDetail>) => response.data,
      invalidatesTags: (_result, _error, { id }) => [
        { type: 'Reading', id },
        { type: 'Reading', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useListParametersQuery,
  useListReadingsQuery,
  useGetReadingQuery,
  useCreateReadingMutation,
  useUpdateReadingMutation,
  useVoidReadingMutation,
} = waterQualityApi;
