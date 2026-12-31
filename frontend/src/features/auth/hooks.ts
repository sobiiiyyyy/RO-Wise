import { permissionsFor, type Permission } from '@ro-wise/shared';
import { useAppSelector } from '@/app/hooks';
import {
  selectHasPermission,
  selectIsAuthenticated,
  selectSessionStatus,
} from './authSlice';

/**
 * Permission checks for components.
 *
 * Every check goes through here so the *rule* lives in one place. Hiding a button is
 * only a courtesy, not a security control — the API enforces the same permission,
 * and a hidden button that still works when called directly is not a vulnerability,
 * just a confusing UI. Both layers check; this is the polite one.
 */
export function useHasPermission(required: Permission | Permission[]): boolean {
  return useAppSelector(selectHasPermission(required));
}

export function useIsAuthenticated(): boolean {
  return useAppSelector(selectIsAuthenticated);
}

export function useSessionStatus() {
  return useAppSelector(selectSessionStatus);
}

export function usePlantAccess() {
  const user = useAppSelector(state => state.auth.user);
  return (id: string | undefined, permission: Permission) => {
    if (!id || !user?.permissions.includes(permission)) return false;
    const role = user.plants.find(plant => plant.plantId === id)?.role;
    return permissionsFor(user.globalRole, role ? [role] : []).includes(permission);
  };
}
