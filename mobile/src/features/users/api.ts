import type {
  ApiSuccessBody,
  CreateUserInput,
  EmailChangeChallenge,
  IssuedCredentialsResponse,
  ManagedUser,
  PaginationMeta,
  RequestEmailChangeInput,
  UpdateUserInput,
  UserListQuery,
  VerifyEmailChangeInput,
} from '@ro-wise/shared';
import { api } from '@/api/baseApi';

function toQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

/** Staff-account administration endpoints (super administrator). */
export const usersApi = api.injectEndpoints({
  endpoints: (build) => ({
    createUser: build.mutation<IssuedCredentialsResponse, CreateUserInput>({
      query: body => ({ url: '/users', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<IssuedCredentialsResponse>) => response.data,
      invalidatesTags: [{ type: 'User', id: 'LIST' }],
    }),

    listUsers: build.query<{ items: ManagedUser[]; meta: PaginationMeta }, Partial<UserListQuery>>({
      query: (params) => `/users${toQuery(params)}`,
      transformResponse: (response: ApiSuccessBody<ManagedUser[]>) => ({
        items: response.data,
        meta: (response.meta ?? { page: 1, pageSize: 20, total: 0, totalPages: 0 }) as PaginationMeta,
      }),
      providesTags: [{ type: 'User', id: 'LIST' }],
    }),

    updateUser: build.mutation<ManagedUser, { id: string; changes: UpdateUserInput }>({
      query: ({ id, changes }) => ({ url: `/users/${id}`, method: 'PATCH', body: changes }),
      transformResponse: (response: ApiSuccessBody<ManagedUser>) => response.data,
      invalidatesTags: [{ type: 'User', id: 'LIST' }],
    }),

    requestEmailChange: build.mutation<EmailChangeChallenge, RequestEmailChangeInput>({
      query: (body) => ({ url: '/users/me/email', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<EmailChangeChallenge>) => response.data,
    }),

    confirmEmailChange: build.mutation<{ email: string }, VerifyEmailChangeInput>({
      query: (body) => ({ url: '/users/me/email/verify', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<{ email: string }>) => response.data,
    }),

    resetCredentials: build.mutation<IssuedCredentialsResponse, string>({
      query: (id) => ({ url: `/users/${id}/reset-credentials`, method: 'POST' }),
      transformResponse: (response: ApiSuccessBody<IssuedCredentialsResponse>) => response.data,
      invalidatesTags: [{ type: 'User', id: 'LIST' }],
    }),
  }),
});

export const {
  useCreateUserMutation,
  useListUsersQuery,
  useUpdateUserMutation,
  useResetCredentialsMutation,
  useRequestEmailChangeMutation,
  useConfirmEmailChangeMutation,
} = usersApi;
