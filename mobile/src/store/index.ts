import { configureStore, createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import { api } from '@/api/baseApi';
import { authReducer, sessionExpired, signedOut } from '@/features/auth/authSlice';
import { plantSelected, selectionReducer } from '@/features/selection/selectionSlice';

const sessions = createListenerMiddleware();
sessions.startListening({
  matcher: isAnyOf(signedOut, sessionExpired),
  effect: (_action, { dispatch }) => {
    dispatch(api.util.resetApiState());
    dispatch(plantSelected(null));
  },
});

export const store = configureStore({
  reducer: {
    [api.reducerPath]: api.reducer,
    auth: authReducer,
    selection: selectionReducer,
  },
  middleware: (defaults) => defaults().prepend(sessions.middleware).concat(api.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export type AppStore = typeof store;
