import type { LucideIcon } from 'lucide-react';
import {
  Calculator,
  Factory,
  FlaskConical,
  LayoutDashboard,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import type { Permission } from '@ro-wise/shared';

/**
 * Navigation is data, not markup: one list drives the sidebar, the mobile drawer
 * and (later) the command palette.
 *
 * Items not yet built are marked `pending`, so the intended information
 * architecture is visible without offering links that 404.
 */
export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  permission?: Permission | Permission[];
  pending?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/plants', label: 'Plants', icon: Factory, permission: 'plant:read', pending: true },
  {
    to: '/readings',
    label: 'Water quality',
    icon: FlaskConical,
    permission: 'reading:read',
    pending: true,
  },
  {
    to: '/converter',
    label: 'Unit converter',
    icon: Calculator,
    permission: 'calculation:run',
    pending: true,
  },
  { to: '/settings', label: 'Administration', icon: Settings, permission: 'user:manage', pending: true },
];

export const BRAND_ICON = ShieldCheck;
