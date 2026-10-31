import type { ApiSuccessBody, LoginInput, LoginResponse } from '@ro-wise/shared';
import { api } from '@/app/api';
import type { AuthUser } from '@ro-wise/shared';

/**
 * Auth endpoints. Only the mutations live here — reading the current user comes
 * from the auth slice, which is populated by login, refresh and boot restore, so
 * there is exactly one copy of the identity in the client.
 */
export const authApi = api.injectEndpoints({
  endpoints: (build) => ({
    login: build.mutation<LoginResponse, LoginInput>({
      query: (credentials) => ({
        url: '/auth/login',
        method: 'POST',
        body: credentials,
      }),
      transformResponse: (response: ApiSuccessBody<LoginResponse>) => response.data,
      invalidatesTags: ['Auth'],
    }),

    logout: build.mutation<{ loggedOut: boolean }, void>({
      query: () => ({ url: '/auth/logout', method: 'POST' }),
      transformResponse: (response: ApiSuccessBody<{ loggedOut: boolean }>) => response.data,
      // Dropping the whole cache prevents the next user seeing the previous user's data.
      invalidatesTags: (_result, _error, _arg) => ['Auth', 'User', 'Plant', 'Reading'],
    }),

    changePassword: build.mutation<
      { updated: boolean; revokedSessions: number },
      { currentPassword: string; newPassword: string }
    >({
      query: (body) => ({ url: '/auth/password', method: 'PATCH', body }),
      transformResponse: (
        response: ApiSuccessBody<{ updated: boolean; revokedSessions: number }>
      ) => response.data,
    }),

    me: build.query<AuthUser, void>({
      query: () => '/auth/me',
      transformResponse: (response: ApiSuccessBody<AuthUser>) => response.data,
      providesTags: ['Auth'],
    }),
  }),
});

export const {
  useLoginMutation,
  useLogoutMutation,
  useChangePasswordMutation,
  useMeQuery,
} = authApi;
