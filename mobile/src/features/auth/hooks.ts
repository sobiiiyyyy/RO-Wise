import { permissionsFor, type Permission } from '@ro-wise/shared';
import { useAppSelector } from '@/store/hooks';
import {
  selectCurrentUser,
  selectEndedReason,
  selectHasPermission,
  selectIsAuthenticated,
  selectPermissions,
  selectSessionStatus,
} from './authSlice';

export const useCurrentUser = () => useAppSelector(selectCurrentUser);
export const useSessionStatus = () => useAppSelector(selectSessionStatus);
export const useIsAuthenticated = () => useAppSelector(selectIsAuthenticated);
export const usePermissions = () => useAppSelector(selectPermissions);
export const useSessionEndedReason = () => useAppSelector(selectEndedReason);

export function usePlantPermission(plantId: string | undefined, permission: Permission): boolean {
  const user = useCurrentUser();
  if (!plantId || !user) return false;
  const role = user.plants.find(p => p.plantId === plantId)?.role;
  return permissionsFor(user.globalRole, role ? [role] : []).includes(permission);
}

export function useHasPermission(required: Permission | Permission[]): boolean {
  return useAppSelector(selectHasPermission(required));
}
