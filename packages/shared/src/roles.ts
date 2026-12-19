/**
 * Role and permission model — the single source of truth for both tiers.
 *
 * Two dimensions:
 *   • globalRole    decides what a user may do *system-wide* (user administration, plant creation)
 *   • plant role    decides what a user may do *inside a plant they belong to*
 *
 * Routes are guarded by permissions, never by role names, so adding a role later
 * does not mean touching every route.
 */

export const GLOBAL_ROLES = ['super_admin', 'user'] as const;
export type GlobalRole = (typeof GLOBAL_ROLES)[number];

export const PLANT_ROLES = ['plant_manager', 'engineer', 'operator', 'viewer'] as const;
export type PlantRole = (typeof PLANT_ROLES)[number];

export const ALL_PERMISSIONS = [
  // system
  'user:manage',
  'plant:create',
  // plant scope
  'plant:read',
  'plant:update',
  'plant:archive',
  'plant:members:manage',
  // operational data
  'reading:read',
  'reading:create',
  'reading:update',
  'reading:void',
  // chemicals & inventory
  'chemical:read',
  'chemical:manage',
  'inventory:read',
  'inventory:transact',
  'inventory:configure',
  // decision support
  'calculation:run',
  // governance
  'audit:read',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

/** Permissions granted by each plant membership role. */
export const PLANT_ROLE_PERMISSIONS: Record<PlantRole, readonly Permission[]> = {
  plant_manager: [
    'plant:read',
    'plant:update',
    'plant:members:manage',
    'reading:read',
    'reading:create',
    'reading:update',
    'reading:void',
    'chemical:read',
    'chemical:manage',
    'inventory:read',
    'inventory:transact',
    'inventory:configure',
    'calculation:run',
    'audit:read',
  ],
  engineer: [
    'plant:read',
    'reading:read',
    'reading:create',
    'reading:update',
    'chemical:read',
    'chemical:manage',
    'inventory:read',
    'inventory:transact',
    'calculation:run',
  ],
  operator: [
    'plant:read',
    'reading:read',
    'reading:create',
    'reading:update',
    'chemical:read',
    'inventory:read',
    'inventory:transact',
    'calculation:run',
  ],
  viewer: ['plant:read', 'reading:read', 'chemical:read', 'inventory:read'],
};

/** Permissions granted by the global role, independent of any plant. */
export const GLOBAL_ROLE_PERMISSIONS: Record<GlobalRole, readonly Permission[]> = {
  super_admin: [...ALL_PERMISSIONS],
  user: [],
};

export const PLANT_ROLE_LABELS: Record<PlantRole, string> = {
  plant_manager: 'Plant Manager',
  engineer: 'Engineer',
  operator: 'Operator',
  viewer: 'Viewer',
};

export const GLOBAL_ROLE_LABELS: Record<GlobalRole, string> = {
  super_admin: 'Super Admin',
  user: 'User',
};

export function permissionsFor(
  globalRole: GlobalRole,
  plantRoles: readonly PlantRole[] = []
): Permission[] {
  const set = new Set<Permission>(GLOBAL_ROLE_PERMISSIONS[globalRole]);
  for (const role of plantRoles) {
    for (const permission of PLANT_ROLE_PERMISSIONS[role]) set.add(permission);
  }
  return [...set];
}

export function hasPermission(
  granted: readonly Permission[],
  required: Permission | readonly Permission[]
): boolean {
  const needed = Array.isArray(required) ? required : [required];
  return needed.every((permission) => granted.includes(permission));
}
