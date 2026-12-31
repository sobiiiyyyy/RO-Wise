import type {
  AddStockItemInput,
  ApiSuccessBody,
  Chemical,
  ChemicalListQuery,
  CreateChemicalInput,
  UpdateChemicalInput,
  CreateInventoryTransactionInput,
  InventoryTransaction,
  InventoryTransactionQuery,
  PaginationMeta,
  StockItem,
} from '@ro-wise/shared';
import { api } from '@/api/baseApi';

const EMPTY_META: PaginationMeta = { page: 1, pageSize: 20, total: 0, totalPages: 0 };

function toQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '' && value !== null && value !== false) {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

/** Chemical master data and per-plant inventory endpoints. */
export const chemicalsApi = api.injectEndpoints({
  endpoints: (build) => ({
    createChemical: build.mutation<Chemical, CreateChemicalInput>({
      query: body => ({ url: '/chemicals', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<Chemical>) => response.data,
      invalidatesTags: ['Chemical'],
    }),
    updateChemical: build.mutation<Chemical, { id: string; changes: UpdateChemicalInput }>({
      query: ({ id, changes }) => ({ url: `/chemicals/${id}`, method: 'PATCH', body: changes }),
      transformResponse: (response: ApiSuccessBody<Chemical>) => response.data,
      invalidatesTags: ['Chemical', 'Stock'],
    }),
    listChemicals: build.query<{ items: Chemical[]; meta: PaginationMeta }, Partial<ChemicalListQuery>>({
      query: (params) => `/chemicals${toQuery(params)}`,
      transformResponse: (response: ApiSuccessBody<Chemical[]>) => ({
        items: response.data,
        meta: (response.meta ?? EMPTY_META) as PaginationMeta,
      }),
      providesTags: [{ type: 'Chemical', id: 'LIST' }],
    }),

    listStock: build.query<StockItem[], string>({
      query: (plantId) => `/plants/${plantId}/inventory`,
      transformResponse: (response: ApiSuccessBody<StockItem[]>) => response.data,
      providesTags: (_result, _error, plantId) => [{ type: 'Stock', id: plantId }],
    }),

    addStockItem: build.mutation<StockItem, { plantId: string; body: AddStockItemInput }>({
      query: ({ plantId, body }) => ({ url: `/plants/${plantId}/inventory`, method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<StockItem>) => response.data,
      invalidatesTags: (_result, _error, { plantId }) => [
        { type: 'Stock', id: plantId },
        { type: 'Plant', id: plantId },
      ],
    }),

    updateReorderLevel: build.mutation<StockItem, { plantId: string; chemicalId: string; reorderLevel: number }>({
      query: ({ plantId, chemicalId, reorderLevel }) => ({
        url: `/plants/${plantId}/inventory/${chemicalId}`,
        method: 'PATCH',
        body: { reorderLevel },
      }),
      transformResponse: (response: ApiSuccessBody<StockItem>) => response.data,
      invalidatesTags: (_result, _error, { plantId }) => [
        { type: 'Stock', id: plantId },
        { type: 'Plant', id: plantId },
      ],
    }),

    listTransactions: build.query<
      { items: InventoryTransaction[]; meta: PaginationMeta },
      { plantId: string } & Partial<InventoryTransactionQuery>
    >({
      query: ({ plantId, ...params }) => `/plants/${plantId}/inventory/transactions${toQuery(params)}`,
      transformResponse: (response: ApiSuccessBody<InventoryTransaction[]>) => ({
        items: response.data,
        meta: (response.meta ?? EMPTY_META) as PaginationMeta,
      }),
      providesTags: (_result, _error, { plantId }) => [{ type: 'Stock', id: plantId }],
    }),

    recordTransaction: build.mutation<
      InventoryTransaction,
      { plantId: string; body: CreateInventoryTransactionInput }
    >({
      query: ({ plantId, body }) => ({
        url: `/plants/${plantId}/inventory/transactions`,
        method: 'POST',
        body,
      }),
      transformResponse: (response: ApiSuccessBody<InventoryTransaction>) => response.data,
      invalidatesTags: (_result, _error, { plantId }) => [
        { type: 'Stock', id: plantId },
        { type: 'Plant', id: plantId },
      ],
    }),
  }),
});

export const {
  useCreateChemicalMutation,
  useUpdateChemicalMutation,
  useListChemicalsQuery,
  useListStockQuery,
  useAddStockItemMutation,
  useUpdateReorderLevelMutation,
  useListTransactionsQuery,
  useRecordTransactionMutation,
} = chemicalsApi;
