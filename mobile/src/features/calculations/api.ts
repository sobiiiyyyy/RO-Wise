import type {
  ApiSuccessBody,
  ConvertInput,
  ConvertResponse,
  DosingInput,
  DosingRequestInput,
  DosingResult,
  RoPerformanceInput,
  RoPerformanceResult,
} from '@ro-wise/shared';
import { api } from '@/api/baseApi';

export interface UnitCategoryDto {
  key: string;
  label: string;
  baseUnit: string;
  units: { unit: string; label: string }[];
}

export interface DosingResponseDto {
  input: DosingInput;
  result: DosingResult;
  chemical: {
    id: string;
    code: string;
    name: string;
    doseMinMgL: number | null;
    doseMaxMgL: number | null;
  } | null;
  warnings: string[];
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

    roPerformance: build.mutation<RoPerformanceResult, RoPerformanceInput>({
      query: (body) => ({ url: '/calculations/ro-performance', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<RoPerformanceResult>) => response.data,
    }),

    dosing: build.mutation<DosingResponseDto, DosingRequestInput>({
      query: (body) => ({ url: '/calculations/dosing', method: 'POST', body }),
      transformResponse: (response: ApiSuccessBody<DosingResponseDto>) => response.data,
    }),
  }),
});

export const {
  useListUnitCategoriesQuery,
  useConvertMutation,
  useRoPerformanceMutation,
  useDosingMutation,
} = calculationsApi;
