import type {
  ApiSuccessBody,
  CreatePlantInput,
  PaginationMeta,
  Plant,
  PlantListQuery,
  PlantMember,
  PlantRole,
  UpdatePlantInput,
} from '@ro-wise/shared';
import { api } from '@/app/api';

/** Plants endpoints. Cache tags keep lists and details consistent after a write. */
export const plantsApi = api.injectEndpoints({
  endpoints: (build) => ({
    listPlants: build.query<{ items: Plant[]; meta: PaginationMeta }, Partial<PlantListQuery>>({
      query: (params) => {
        const search = new URLSearchParams();
        if (params.search) search.set('search', params.search);
        if (params.status) search.set('status', params.status);
        if (params.page) search.set('page', String(params.page));
        if (params.pageSize) search.set('pageSize', String(params.pageSize));
        const query = search.toString();
        return { url: query ? `/plants?${query}` : '/plants' };
      },
      transformResponse: (response: ApiSuccessBody<Plant[]>) => ({
        items: response.data,
        meta: (response.meta ?? { page: 1, pageSize: 20, total: 0, totalPages: 0 }) as PaginationMeta,
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.items.map((plant) => ({ type: 'Plant' as const, id: plant.id })),
              { type: 'Plant' as const, id: 'LIST' },
            ]
          : [{ type: 'Plant' as const, id: 'LIST' }],
    }),

    getPlant: build.query<Plant, string>({
      query: (id) => `/plants/${id}`,
      transformResponse: (response: ApiSuccessBody<Plant>) => response.data,
      providesTags: (_result, _error, id) => [{ type: 'Plant', id }],
    }),

    createPlant: build.mutation<Plant, CreatePlantInput>({
      query: (body) => ({ url: '/plants', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<Plant>) => response.data,
      invalidatesTags: [{ type: 'Plant', id: 'LIST' }],
    }),

    updatePlant: build.mutation<Plant, { id: string; changes: UpdatePlantInput }>({
      query: ({ id, changes }) => ({ url: `/plants/${id}`, method: 'PATCH', body: changes }),
      transformResponse: (response: ApiSuccessBody<Plant>) => response.data,
      invalidatesTags: (_result, _error, { id }) => [
        { type: 'Plant', id },
        { type: 'Plant', id: 'LIST' },
      ],
    }),

    archivePlant: build.mutation<void, string>({
      query: (id) => ({ url: `/plants/${id}`, method: 'DELETE' }),
      invalidatesTags: (_result, _error, id) => [
        { type: 'Plant', id },
        { type: 'Plant', id: 'LIST' },
      ],
    }),

    listMembers: build.query<PlantMember[], string>({
      query: (plantId) => `/plants/${plantId}/members`,
      transformResponse: (response: ApiSuccessBody<PlantMember[]>) => response.data,
      providesTags: (_result, _error, plantId) => [{ type: 'Member', id: plantId }],
    }),

    addMember: build.mutation<PlantMember[], { plantId: string; userId: string; role: PlantRole }>({
      query: ({ plantId, userId, role }) => ({ url: `/plants/${plantId}/members`, method: 'POST', body: { userId, role } }),
      transformResponse: (response: ApiSuccessBody<PlantMember[]>) => response.data,
      invalidatesTags: (_result, _error, { plantId }) => [
        { type: 'Member', id: plantId },
        { type: 'Plant', id: plantId },
        { type: 'Plant', id: 'LIST' },
        { type: 'User', id: 'LIST' },
      ],
    }),

    updateMemberRole: build.mutation<
      PlantMember[],
      { plantId: string; userId: string; role: PlantRole }
    >({
      query: ({ plantId, userId, role }) => ({
        url: `/plants/${plantId}/members/${userId}`,
        method: 'PATCH',
        body: { role },
      }),
      transformResponse: (response: ApiSuccessBody<PlantMember[]>) => response.data,
      invalidatesTags: (_result, _error, { plantId }) => [
        { type: 'Member', id: plantId },
        { type: 'Plant', id: plantId },
        { type: 'Plant', id: 'LIST' },
        { type: 'User', id: 'LIST' },
      ],
    }),

    removeMember: build.mutation<PlantMember[], { plantId: string; userId: string }>({
      query: ({ plantId, userId }) => ({
        url: `/plants/${plantId}/members/${userId}`,
        method: 'DELETE',
      }),
      transformResponse: (response: ApiSuccessBody<PlantMember[]>) => response.data,
      invalidatesTags: (_result, _error, { plantId }) => [
        { type: 'Member', id: plantId },
        { type: 'Plant', id: plantId },
        { type: 'Plant', id: 'LIST' },
        { type: 'User', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useListPlantsQuery,
  useGetPlantQuery,
  useCreatePlantMutation,
  useUpdatePlantMutation,
  useArchivePlantMutation,
  useListMembersQuery,
  useAddMemberMutation,
  useUpdateMemberRoleMutation,
  useRemoveMemberMutation,
} = plantsApi;
