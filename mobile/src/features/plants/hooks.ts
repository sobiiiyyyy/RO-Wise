import { useMemo } from 'react';
import type { Plant } from '@ro-wise/shared';
import { plantSelected } from '@/features/selection/selectionSlice';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { useListPlantsQuery } from './api';

export interface PlantContext {
  plants: Plant[];
  /** Selected plant, falling back to the first plant in scope once loaded. */
  selected: Plant | null;
  selectedId: string | null;
  /** Id safe to send to the API: only a plant that exists in scope. */
  effectivePlantId: string | undefined;
  selectPlant: (id: string | null) => void;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
}

/**
 * Loads plants in scope and resolves the shared plant selection. Tabs use this so
 * switching plant on Home applies to the register, stock and calculators too.
 */
export function usePlantContext(): PlantContext {
  const { data, isLoading, isError, refetch } = useListPlantsQuery({ pageSize: 50 });
  const selectedId = useAppSelector((state) => state.selection.plantId);
  const dispatch = useAppDispatch();

  const plants = useMemo(() => data?.items ?? [], [data]);
  const selected = useMemo(
    () => plants.find((plant) => plant.id === selectedId) ?? plants[0] ?? null,
    [plants, selectedId]
  );

  return {
    plants,
    selected,
    selectedId,
    effectivePlantId: selected?.id,
    selectPlant: (id) => dispatch(plantSelected(id)),
    isLoading,
    isError,
    refetch: () => void refetch(),
  };
}
