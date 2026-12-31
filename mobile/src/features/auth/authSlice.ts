import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthUser, Permission } from '@ro-wise/shared';
import { refreshSession } from './session';

/**
 * Session state — the only client state that is not server data.
 *
 * The access token lives in memory only; the refresh token lives in the platform
 * keystore (see lib/sessionStore.ts). `restoreSession` runs once at boot.
 */
export type SessionStatus = 'restoring' | 'authenticated' | 'anonymous';

/** `expired`: the server refused the session; `everywhere`: signed out on all devices; `email`: own e-mail changed. */
export type SessionEndReason = 'expired' | 'everywhere' | 'email';

export interface AuthState {
  accessToken: string | null;
  user: AuthUser | null;
  status: SessionStatus;
  endedReason: SessionEndReason | null;
}

const initialState: AuthState = {
  accessToken: null,
  user: null,
  status: 'restoring',
  endedReason: null,
};

export const restoreSession = createAsyncThunk('auth/restore', async () => refreshSession());

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    credentialsReceived(state, action: PayloadAction<{ accessToken: string; user: AuthUser }>) {
      state.accessToken = action.payload.accessToken;
      state.user = action.payload.user;
      state.status = 'authenticated';
      state.endedReason = null;
    },
    userUpdated(state, action: PayloadAction<AuthUser>) {
      state.user = action.payload;
    },
    sessionExpired(state) {
      state.accessToken = null;
      state.user = null;
      state.status = 'anonymous';
      state.endedReason = 'expired';
    },
    signedOut(state, action: PayloadAction<SessionEndReason | null | undefined>) {
      state.accessToken = null;
      state.user = null;
      state.status = 'anonymous';
      state.endedReason = action.payload ?? null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(restoreSession.pending, (state) => {
        state.status = 'restoring';
      })
      .addCase(restoreSession.fulfilled, (state, action) => {
        if (action.payload) {
          state.accessToken = action.payload.accessToken;
          state.user = action.payload.user;
          state.status = 'authenticated';
          state.endedReason = null;
        } else {
          state.accessToken = null;
          state.user = null;
          state.status = 'anonymous';
        }
      })
      .addCase(restoreSession.rejected, (state) => {
        state.accessToken = null;
        state.user = null;
        state.status = 'anonymous';
      });
  },
});

export const { credentialsReceived, userUpdated, sessionExpired, signedOut } = authSlice.actions;
export const authReducer = authSlice.reducer;

export interface AuthRootState {
  auth: AuthState;
}

export const selectAuth = (state: AuthRootState): AuthState => state.auth;
export const selectAccessToken = (state: AuthRootState): string | null => state.auth.accessToken;
export const selectCurrentUser = (state: AuthRootState): AuthUser | null => state.auth.user;
export const selectSessionStatus = (state: AuthRootState): SessionStatus => state.auth.status;
export const selectEndedReason = (state: AuthRootState): SessionEndReason | null => state.auth.endedReason;
export const selectIsAuthenticated = (state: AuthRootState): boolean =>
  state.auth.status === 'authenticated';
export const selectPermissions = (state: AuthRootState): Permission[] =>
  state.auth.user?.permissions ?? [];

export const selectHasPermission = (required: Permission | Permission[]) => {
  const needed = Array.isArray(required) ? required : [required];
  return (state: AuthRootState): boolean => {
    const granted = selectPermissions(state);
    return needed.every((permission) => granted.includes(permission));
  };
};
