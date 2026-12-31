import { configureStore, createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import { api } from './api';
import { authReducer, signedOut, sessionExpired, type AuthState } from '@/features/auth/authSlice';

/**
 * Store composition.
 *
 * Deliberate rule: slices hold only what the server does not — the session token,
 * the active plant, UI preferences. Everything that arrives over HTTP lives in the
 * RTK Query cache, which already deduplicates, caches, retries and invalidates.
 * Mirroring server data into slices is how Redux apps become unmaintainable.
 */

export interface PreloadedState {
  auth?: AuthState;
}

const sessions = createListenerMiddleware();
sessions.startListening({
  matcher: isAnyOf(signedOut, sessionExpired),
  effect: (_action, { dispatch }) => { dispatch(api.util.resetApiState()); },
});

export const createStore = (preloaded?: PreloadedState) =>
  configureStore({
    reducer: {
      auth: authReducer,
      [api.reducerPath]: api.reducer,
    },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().prepend(sessions.middleware).concat(api.middleware),
    devTools: import.meta.env.DEV,
    // `as never` keeps the store's state type inferred from the reducers instead of
    // being widened by the (partial, test-only) preloaded state.
    ...(preloaded ? { preloadedState: preloaded as never } : {}),
  });

export const store = createStore();

setupListeners(store.dispatch);

export type AppStore = ReturnType<typeof createStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
