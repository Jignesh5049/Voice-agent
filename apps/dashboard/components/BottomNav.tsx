'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { getPrimaryNavItems, isActiveRoute } from './navigation';

export const BottomNav: React.FC = () => {
  const pathname = usePathname();
  const { currentUser, orders } = useStore();

  if (pathname === '/login' || pathname === '/customer' || pathname.startsWith('/track') || !currentUser) {
    return null;
  }

  const activeOrdersCount = orders.filter(
    (order) => order.status === 'Received' || order.status === 'In Kitchen',
  ).length;

  const navItems = getPrimaryNavItems(activeOrdersCount);

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--brand-border)] bg-[var(--brand-surface)] lg:hidden">
      <nav
        className="grid grid-cols-6 gap-0.5 px-1 sm:gap-1 sm:px-2 pt-1.5 pb-[calc(0.6rem+env(safe-area-inset-bottom))]"
        aria-label="Mobile navigation"
      >
        {navItems.map((item) => {
          const isActive = isActiveRoute(pathname, item.href);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'group relative flex flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-[11px] font-medium transition-colors',
                isActive
                  ? 'bg-[color-mix(in_srgb,var(--brand-primary)_10%,transparent)] text-[var(--brand-primary-dark)]'
                  : 'text-[var(--brand-text-muted)] hover:bg-[var(--brand-bg)] hover:text-[var(--brand-text)]',
              )}
            >
              {isActive && (
                <span
                  className="absolute top-0 left-3 right-3 h-0.5 rounded-b bg-[var(--brand-primary)]"
                  aria-hidden="true"
                />
              )}
              <Icon
                className={cn(
                  'h-4 w-4 shrink-0 stroke-[1.5] transition-colors',
                  isActive
                    ? 'text-[var(--brand-primary)]'
                    : 'text-[var(--brand-text-muted)] group-hover:text-[var(--brand-text)]',
                )}
              />
              <span className="w-full truncate text-center leading-none">{item.label}</span>

              {item.badge !== undefined && item.badge > 0 && (
                <span className="absolute right-1.5 top-1 min-w-4 rounded-full bg-[var(--brand-primary)] px-1 py-0.5 text-[10px] font-mono font-medium leading-none text-[var(--brand-on-primary)] tabular-nums text-center">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
};

export default BottomNav;
