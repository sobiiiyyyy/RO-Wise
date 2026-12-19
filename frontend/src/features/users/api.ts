import type {
  ApiSuccessBody,
  CreateUserInput,
  IssuedCredentialsResponse,
  ManagedUser,
  PaginationMeta,
  UpdateUserInput,
  UserListQuery,
} from '@ro-wise/shared';
import { api } from '@/app/api';

/** Staff-account administration endpoints (super administrator). */
export const usersApi = api.injectEndpoints({
  endpoints: (build) => ({
    listUsers: build.query<{ items: ManagedUser[]; meta: PaginationMeta }, Partial<UserListQuery>>({
      query: (params) => {
        const search = new URLSearchParams();
        for (const [key, value] of Object.entries(params)) {
          if (value !== undefined && value !== '') search.set(key, String(value));
        }
        const query = search.toString();
        return query ? `/users?${query}` : '/users';
      },
      transformResponse: (response: ApiSuccessBody<ManagedUser[]>) => ({
        items: response.data,
        meta: (response.meta ?? { page: 1, pageSize: 20, total: 0, totalPages: 0 }) as PaginationMeta,
      }),
      providesTags: [{ type: 'User', id: 'LIST' }],
    }),

    createUser: build.mutation<IssuedCredentialsResponse, CreateUserInput>({
      query: (body) => ({ url: '/users', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<IssuedCredentialsResponse>) => response.data,
      invalidatesTags: [{ type: 'User', id: 'LIST' }, { type: 'Plant', id: 'LIST' }],
    }),

    updateUser: build.mutation<ManagedUser, { id: string; changes: UpdateUserInput }>({
      query: ({ id, changes }) => ({ url: `/users/${id}`, method: 'PATCH', body: changes }),
      transformResponse: (response: ApiSuccessBody<ManagedUser>) => response.data,
      invalidatesTags: [{ type: 'User', id: 'LIST' }],
    }),

    resetCredentials: build.mutation<IssuedCredentialsResponse, string>({
      query: (id) => ({ url: `/users/${id}/reset-credentials`, method: 'POST' }),
      transformResponse: (response: ApiSuccessBody<IssuedCredentialsResponse>) => response.data,
      invalidatesTags: [{ type: 'User', id: 'LIST' }],
    }),
  }),
});

export const { useListUsersQuery, useCreateUserMutation, useUpdateUserMutation, useResetCredentialsMutation } =
  usersApi;
