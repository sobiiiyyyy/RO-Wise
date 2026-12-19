import type { LucideIcon } from 'lucide-react';
import {
  Beaker,
  Calculator,
  Droplets,
  Factory,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  Repeat,
  Users,
} from 'lucide-react';
import type { Permission } from '@ro-wise/shared';

/**
 * Navigation is data, not markup: one list drives the top navigation on every screen size. Items not yet built are marked `pending`, so the intended information
 * architecture is visible without offering links that 404.
 */
export interface NavItem {
  to: string;
  label: string;
  /** Shorter label for the top navigation bar; falls back to `label`. */
  shortLabel?: string;
  icon: LucideIcon;
  section: 'Overview' | 'Operations' | 'Engineering' | 'System';
  permission?: Permission | Permission[];
  pending?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, section: 'Overview' },
  { to: '/plants', label: 'Plants', icon: Factory, section: 'Operations', permission: 'plant:read' },
  { to: '/readings', label: 'Water quality', icon: FlaskConical, section: 'Operations', permission: 'reading:read' },
  { to: '/chemicals', label: 'Chemicals & stock', shortLabel: 'Chemicals', icon: Beaker, section: 'Operations', permission: 'chemical:read' },
  { to: '/calculators', label: 'RO & dosing', icon: Gauge, section: 'Engineering', permission: 'calculation:run' },
  { to: '/converter', label: 'Unit converter', shortLabel: 'Converter', icon: Repeat, section: 'Engineering', permission: 'calculation:run' },
  { to: '/admin/users', label: 'Staff accounts', shortLabel: 'Staff', icon: Users, section: 'System', permission: 'user:manage' },
];

export const NAV_SECTIONS: NavItem['section'][] = ['Overview', 'Operations', 'Engineering', 'System'];

export const BRAND_ICON = Droplets;
export const CALCULATOR_ICON = Calculator;
