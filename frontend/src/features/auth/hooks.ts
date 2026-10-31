import type { Permission } from '@ro-wise/shared';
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
