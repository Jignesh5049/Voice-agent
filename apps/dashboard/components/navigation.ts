import type { LucideIcon } from 'lucide-react';
import {
  LayoutDashboard,
  ShoppingBag,
  UtensilsCrossed,
  Users,
  BarChart3,
  Settings,
} from 'lucide-react';

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  badge?: number;
};

export type NavSection = {
  title: string;
  items: NavItem[];
};

export const isActiveRoute = (pathname: string, href: string) => {
  return pathname === href || pathname.startsWith(`${href}/`);
};

export const getPrimaryNavItems = (activeOrdersCount: number): NavItem[] => [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Orders', href: '/orders', icon: ShoppingBag, badge: activeOrdersCount },
  { label: 'Menu', href: '/menu', icon: UtensilsCrossed },
  { label: 'Customers & SMS', href: '/customers', icon: Users },
  { label: 'Analytics', href: '/analytics', icon: BarChart3 },
  { label: 'Settings', href: '/settings', icon: Settings },
];

export const getGroupedNavSections = (activeOrdersCount: number): NavSection[] => [
  {
    title: 'Operations',
    items: [
      { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
      { label: 'Orders', href: '/orders', icon: ShoppingBag, badge: activeOrdersCount },
      { label: 'Menu', href: '/menu', icon: UtensilsCrossed },
    ],
  },
  {
    title: 'Engagement',
    items: [
      { label: 'Customers & SMS', href: '/customers', icon: Users },
      { label: 'Analytics', href: '/analytics', icon: BarChart3 },
    ],
  },
  {
    title: 'Configuration',
    items: [{ label: 'Settings', href: '/settings', icon: Settings }],
  },
];

export function getPageTitle(pathname: string): string {
  if (pathname.startsWith('/orders')) return 'Orders';
  if (pathname.startsWith('/menu')) return 'Menu catalog';
  if (pathname.startsWith('/customers')) return 'Customers & SMS';
  if (pathname.startsWith('/analytics')) return 'Analytics';
  if (pathname.startsWith('/settings')) return 'Settings';
  return 'Overview';
}
