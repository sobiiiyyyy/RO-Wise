import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthUser, Permission } from '@ro-wise/shared';
import { fetchSession } from './session';

/**
 * Session state.
 *
 * This is one of the few things that legitimately belongs in Redux: it is not
 * server data (RTK Query caches that), it must be readable synchronously by the
 * request layer on every call, and it must survive navigation.
 *
 * The access token is held in memory only. Never localStorage: an XSS payload can
 * read localStorage, and a 15-minute token in localStorage is a 15-minute window
 * for an attacker to exfiltrate it.
 */

export type SessionStatus = 'restoring' | 'authenticated' | 'anonymous';

/** `expired`: the server refused the session; `idle`: inactivity timeout; `everywhere`: signed out on all devices; `email`: own e-mail changed. */
export type SessionEndReason = 'expired' | 'idle' | 'everywhere' | 'email';

export interface AuthState {
  accessToken: string | null;
  user: AuthUser | null;
  status: SessionStatus;
  /** Why the last session ended, so the sign-in page can explain it. */
  endedReason?: SessionEndReason | null;
}

const initialState: AuthState = {
  accessToken: null,
  user: null,
  status: 'restoring',
};

/** Called once at boot: the refresh cookie is the only durable part of the session. */
export const restoreSession = createAsyncThunk('auth/restore', async () => fetchSession());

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
    signedOut(state, action: PayloadAction<SessionEndReason | undefined>) {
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

/* ── selectors ────────────────────────────────────────────────────────────────
 * Minimal root shape so the API layer can read the token without importing the
 * store (which would create a circular import).
 */
export interface AuthRootState {
  auth: AuthState;
}

export const selectAuth = (state: AuthRootState): AuthState => state.auth;
export const selectAccessToken = (state: AuthRootState): string | null => state.auth.accessToken;
export const selectCurrentUser = (state: AuthRootState): AuthUser | null => state.auth.user;
export const selectSessionStatus = (state: AuthRootState): SessionStatus => state.auth.status;
export const selectIsAuthenticated = (state: AuthRootState): boolean =>
  state.auth.status === 'authenticated';

export const selectPermissions = (state: AuthRootState): Permission[] =>
  state.auth.user?.permissions ?? [];

/** True only when the user's effective permission set contains every listed permission. */
export const selectHasPermission = (required: Permission | Permission[]) => {
  const needed = Array.isArray(required) ? required : [required];
  return (state: AuthRootState): boolean => {
    const granted = selectPermissions(state);
    return needed.every((permission) => granted.includes(permission));
  };
};
