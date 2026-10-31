import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import { api } from './api.ts';

/**
 * Store composition.
 *
 * Deliberate rule: slices hold only what the server does not — the session
 * token, the active plant, UI preferences. Everything that arrives over HTTP
 * lives in the RTK Query cache, which already deduplicates, caches, retries and
 * invalidates. Mirroring server data into slices is how Redux apps become
 * unmaintainable.
 */
export const createStore = () =>
  configureStore({
    reducer: {
      [api.reducerPath]: api.reducer,
    },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
    devTools: import.meta.env.DEV,
  });

export const store = createStore();

setupListeners(store.dispatch);

export type AppStore = ReturnType<typeof createStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
