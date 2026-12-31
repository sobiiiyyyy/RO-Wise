import type {
  ApiSuccessBody,
  ForgotPasswordInput,
  ForgotPasswordResponse,
  LoginChallenge,
  VerifyLoginInput,
  LoginInput,
  LoginResponse,
  ResetPasswordInput,
  VerifyResetCodeInput,
  VerifyResetCodeResponse,
} from '@ro-wise/shared';
import { api } from '@/app/api';
import type { AuthUser } from '@ro-wise/shared';

/**
 * Auth endpoints. Only the mutations live here — reading the current user comes
 * from the auth slice, which is populated by login, refresh and boot restore, so
 * there is exactly one copy of the identity in the client.
 */
export const authApi = api.injectEndpoints({
  endpoints: (build) => ({
    verifyLogin: build.mutation<LoginResponse, VerifyLoginInput>({
      query: body => ({ url: '/auth/login/verify', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<LoginResponse>) => response.data,
    }),
    login: build.mutation<LoginChallenge, LoginInput>({
      query: (credentials) => ({
        url: '/auth/login',
        method: 'POST',
        body: credentials,
      }),
      transformResponse: (response: ApiSuccessBody<LoginChallenge>) => response.data,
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

    logoutAll: build.mutation<{ loggedOut: boolean; revokedSessions: number }, void>({
      query: () => ({ url: '/auth/logout-all', method: 'POST' }),
      transformResponse: (response: ApiSuccessBody<{ loggedOut: boolean; revokedSessions: number }>) => response.data,
      invalidatesTags: ['Auth', 'User', 'Plant', 'Reading'],
    }),

    forgotPassword: build.mutation<ForgotPasswordResponse, ForgotPasswordInput>({
      query: (body) => ({ url: '/auth/forgot-password', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<ForgotPasswordResponse>) => response.data,
    }),

    verifyResetCode: build.mutation<VerifyResetCodeResponse, VerifyResetCodeInput>({
      query: (body) => ({ url: '/auth/forgot-password/verify', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<VerifyResetCodeResponse>) => response.data,
    }),

    resetPassword: build.mutation<{ reset: boolean }, ResetPasswordInput>({
      query: (body) => ({ url: '/auth/reset-password', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<{ reset: boolean }>) => response.data,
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
  useVerifyLoginMutation,
  useLogoutMutation,
  useChangePasswordMutation,
  useLogoutAllMutation,
  useForgotPasswordMutation,
  useVerifyResetCodeMutation,
  useResetPasswordMutation,
  useMeQuery,
} = authApi;
