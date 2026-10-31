import type { ApiSuccessBody, ConvertInput, ConvertResponse } from '@ro-wise/shared';
import { api } from '@/app/api';

export interface UnitCategoryDto {
  key: string;
  label: string;
  baseUnit: string;
  units: { unit: string; label: string }[];
}

export const calculationsApi = api.injectEndpoints({
  endpoints: (build) => ({
    listUnitCategories: build.query<UnitCategoryDto[], void>({
      query: () => '/calculations/units',
      transformResponse: (response: ApiSuccessBody<UnitCategoryDto[]>) => response.data,
      keepUnusedDataFor: 3600,
    }),

    convert: build.mutation<ConvertResponse, ConvertInput>({
      query: (body) => ({ url: '/calculations/convert', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<ConvertResponse>) => response.data,
    }),
  }),
});

export const { useListUnitCategoriesQuery, useConvertMutation } = calculationsApi;
