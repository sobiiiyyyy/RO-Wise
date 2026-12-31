import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { api } from '@/api/baseApi';
import { sessionExpired, signedOut } from '@/features/auth/authSlice';
import { plantsApi } from '@/features/plants/api';
import { plantSelected } from '@/features/selection/selectionSlice';
import { store } from '@/store';

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

it.each([signedOut(), sessionExpired()])(
  'clears the previous user’s data on $type',
  async (action) => {
    const args = { page: 1 };
    store.dispatch(plantSelected('previous-plant'));
    await store.dispatch(
      plantsApi.util.upsertQueryData('listPlants', args, {
        items: [],
        meta: { page: 1, pageSize: 20, totalPages: 0, total: 0 },
      })
    );
    expect(plantsApi.endpoints.listPlants.select(args)(store.getState()).isSuccess).toBe(true);
    store.dispatch(action);
    expect(store.getState().selection.plantId).toBeNull();
    expect(store.getState()[api.reducerPath].queries).toEqual({});
  }
);
