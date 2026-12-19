import type { Plant, PlantMember, PlantRole } from '@ro-wise/shared';

/** Row shape of `plants` joined with the caller's membership. */
export interface PlantRow {
  id: string;
  code: string;
  name: string;
  location: string | null;
  feed_source: Plant['feedSource'];
  design_capacity_m3h: number | null;
  design_recovery_pct: number | null;
  design_pressure_bar: number | null;
  design_temperature_c: number | null;
  stages: number | null;
  vessels_total: number | null;
  membranes_per_vessel: number | null;
  membrane_model: string | null;
  status: Plant['status'];
  notes: string | null;
  created_at: Date;
  updated_at: Date;
  my_role: PlantRole | null;
  member_count: number;
}

export function toPlant(row: PlantRow): Plant {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    location: row.location,
    feedSource: row.feed_source,
    designCapacityM3h: row.design_capacity_m3h,
    designRecoveryPct: row.design_recovery_pct,
    designPressureBar: row.design_pressure_bar,
    designTemperatureC: row.design_temperature_c,
    stages: row.stages,
    vesselsTotal: row.vessels_total,
    membranesPerVessel: row.membranes_per_vessel,
    membraneModel: row.membrane_model,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    myRole: row.my_role,
    memberCount: row.member_count,
  };
}

/** API field → column map for partial updates. Only these columns are writable. */
export const PLANT_UPDATABLE_COLUMNS: Readonly<Record<string, string>> = {
  code: 'code',
  name: 'name',
  location: 'location',
  feedSource: 'feed_source',
  designCapacityM3h: 'design_capacity_m3h',
  designRecoveryPct: 'design_recovery_pct',
  designPressureBar: 'design_pressure_bar',
  designTemperatureC: 'design_temperature_c',
  stages: 'stages',
  vesselsTotal: 'vessels_total',
  membranesPerVessel: 'membranes_per_vessel',
  membraneModel: 'membrane_model',
  notes: 'notes',
  status: 'status',
};

export interface PlantMemberRow {
  user_id: string;
  email: string;
  full_name: string;
  role: PlantRole;
  created_at: Date;
}

export function toPlantMember(row: PlantMemberRow): PlantMember {
  return {
    userId: row.user_id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    addedAt: row.created_at.toISOString(),
  };
}
