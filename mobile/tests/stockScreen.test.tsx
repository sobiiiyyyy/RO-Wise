import { afterAll, afterEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { api } from '@/api/baseApi';
import { StockScreen } from '@/features/chemicals/screens/StockScreen';
import { store } from '@/store';

const PLANT = { id: '22222222-2222-4222-8222-222222222222', code: 'RW-1', name: 'Plant One' };
const CHEMICAL_ID = '33333333-3333-4333-8333-333333333333';

jest.mock('expo-router', () => ({ useRouter: () => ({ back() {}, push() {} }) }));
jest.mock('@/components/layout/PlantSwitcher', () => ({ PlantSwitcher: () => null }));
jest.mock('@/features/auth/hooks', () => ({
  ...(jest.requireActual('@/features/auth/hooks') as object),
  usePlantPermission: (_plant: string, permission: string) => permission !== 'inventory:configure',
}));
jest.mock('@/features/plants/hooks', () => ({
  usePlantContext: () => ({ plants: [PLANT], selected: PLANT, selectPlant() {}, isLoading: false, isError: false }),
}));

afterEach(() => {
  store.dispatch(api.util.resetApiState());
});
afterAll(() => new Promise<void>((resolve) => setTimeout(resolve, 200)));

it('sends the same id when a save is retried after no reply', async () => {
  const bodies: { id: string }[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const request = input as Request;
    if (request.method === 'POST') {
      bodies.push(JSON.parse(await request.clone().text()));
      if (bodies.length === 1) throw new TypeError('Network request failed');
    }
    const data = request.url.includes('/transactions')
      ? []
      : [{ chemical: { id: CHEMICAL_ID, code: 'AS', name: 'Antiscalant' }, unit: 'kg', balance: 50, reorderLevel: 10, belowReorder: false, daysOfCover: null }];
    return new Response(JSON.stringify({ data, meta: { page: 1, pageSize: 10, total: 0, totalPages: 0 } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  await render(
    <Provider store={store}>
      <StockScreen />
    </Provider>
  );
  await fireEvent.press(await screen.findByText('Record movement'));
  await fireEvent.changeText(screen.getByLabelText('Quantity (kg)'), '5');
  await fireEvent.press(screen.getByText('Save movement'));
  await waitFor(() => expect(bodies).toHaveLength(1));
  await waitFor(() => expect(screen.getByText('Save movement')).toBeTruthy());
  await fireEvent.press(screen.getByText('Save movement'));
  await waitFor(() => expect(bodies).toHaveLength(2));
  expect(bodies[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
  expect(bodies[1]).toEqual(bodies[0]);
});
