import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/**
 * The plant the user is currently working in. Shared by the dashboard, quality
 * register, stock and calculators so switching plant on Home carries through.
 * The API still decides what is in scope; this is only a UI preference.
 */
export interface SelectionState {
  plantId: string | null;
}

const initialState: SelectionState = { plantId: null };

const selectionSlice = createSlice({
  name: 'selection',
  initialState,
  reducers: {
    plantSelected(state, action: PayloadAction<string | null>) {
      state.plantId = action.payload;
    },
  },
});

export const { plantSelected } = selectionSlice.actions;
export const selectionReducer = selectionSlice.reducer;

export interface SelectionRootState {
  selection: SelectionState;
}

export const selectPlantId = (state: SelectionRootState): string | null => state.selection.plantId;
