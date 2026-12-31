import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { api } from '@/api/baseApi';
import { chemicalsApi } from '@/features/chemicals/api';
import { store } from '@/store';

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  store.dispatch(api.util.resetApiState());
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

it('posts a consumption to the selected plant and surfaces an insufficient-stock conflict', async () => {
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'CONFLICT', message: 'Insufficient stock' } }), {
        status: 409,
        headers: { 'content-type': 'application/json' },
      })
    );
  const body = { chemicalId: 'chemical-1', type: 'consumption' as const, quantity: 2 };
  const request = store.dispatch(
    chemicalsApi.endpoints.recordTransaction.initiate({ plantId: 'plant-2', body })
  );

  await expect(request.unwrap()).rejects.toMatchObject({ status: 409 });
  const sent = fetch.mock.calls[0]?.[0] as Request;
  expect(new URL(sent.url).pathname).toBe('/api/v1/plants/plant-2/inventory/transactions');
  expect(sent.method).toBe('POST');
  expect(sent.headers.get('x-ro-client')).toBe('mobile');
  expect(await sent.json()).toEqual(body);
});
