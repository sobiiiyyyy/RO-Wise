import { z } from 'zod';

/** Request contract for the unit-conversion endpoint. */
export const convertSchema = z.object({
  value: z.coerce.number().finite('Value must be a number'),
  from: z.string().trim().min(1, 'Source unit is required').max(20),
  to: z.string().trim().min(1, 'Target unit is required').max(20),
});

export type ConvertInput = z.infer<typeof convertSchema>;

export interface ConvertResponse {
  value: number;
  result: number;
  from: string;
  to: string;
  category: string;
}
