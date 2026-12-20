'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut, X } from 'lucide-react';
import { useStore } from '@/lib/store';
import { useBranding } from './BrandingProvider';
import { BrandLogo } from './BrandLogo';
import { cn } from '@/lib/utils';
import { getGroupedNavSections, isActiveRoute } from './navigation';

interface SidebarContentProps {
  onNavigate?: () => void;
  onCloseMobile?: () => void;
}

export const SidebarContent: React.FC<SidebarContentProps> = ({ onNavigate, onCloseMobile }) => {
  const pathname = usePathname();
  const { orders, logout, currentUser } = useStore();
  const { branding } = useBranding();

  const activeOrdersCount = orders.filter(
    (o) => o.status === 'Received' || o.status === 'In Kitchen',
  ).length;

  const sections = getGroupedNavSections(activeOrdersCount);

  const userName = currentUser?.name || 'Operator';
  const userParts = userName.trim().split(/\s+/);
  const initials =
    userParts.length >= 2
      ? `${userParts[0][0]}${userParts[1][0]}`.toUpperCase()
      : userName.slice(0, 2).toUpperCase();

  return (
    <div className="flex h-full flex-col bg-[var(--brand-surface)]">
      {/* Brand Header */}
      <div className="h-16 px-4 border-b border-[var(--brand-border)] flex items-center justify-between gap-2 shrink-0">
        <Link href="/dashboard" onClick={onNavigate} className="min-w-0 flex-1">
          <BrandLogo variant="light" size="md" showWordmark showTagline />
        </Link>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="p-1.5 rounded-lg text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-bg)] lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4 stroke-[1.5]" />
          </button>
        )}
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 px-3 py-4 overflow-y-auto space-y-6" aria-label="Primary navigation">
        {sections.map((section) => (
          <div key={section.title} className="space-y-1">
            <p className="px-3 text-xs font-normal text-[var(--brand-text-muted)] mb-2">
              {section.title}
            </p>
            <div className="space-y-1">
              {section.items.map((item) => {
                const isActive = isActiveRoute(pathname, item.href);
                const Icon = item.icon;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      'group relative flex items-center gap-2 h-9 px-3 rounded-lg text-sm transition-colors border',
                      isActive
                        ? 'bg-[var(--brand-bg)] text-[var(--brand-text)] border-[var(--brand-border)]/80 font-medium'
                        : 'text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-bg)]/60 border-transparent font-normal',
                    )}
                  >
                    {isActive && (
                      <span
                        className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-[var(--brand-primary)]"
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
                    <span className="truncate flex-1">{item.label}</span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={cn(
                          'text-xs font-mono tabular-nums shrink-0 leading-none',
                          isActive
                            ? 'text-[var(--brand-primary)] font-medium'
                            : 'text-[var(--brand-text-muted)]',
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Operator Footer & White-Label Attribution */}
      <div className="border-t border-[var(--brand-border)] bg-[var(--brand-bg)]/45 p-4 space-y-2 shrink-0">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-[var(--brand-secondary)]/45 border border-[var(--brand-border)] flex items-center justify-center text-[var(--brand-primary-dark)] font-medium text-xs shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-[var(--brand-text)] truncate">{userName}</p>
            {currentUser?.email && (
              <p className="text-xs text-[var(--brand-text-muted)] truncate">{currentUser.email}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => logout()}
            title="Sign out"
            aria-label="Sign out"
            className="p-2 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-surface)] text-[var(--brand-text-muted)] hover:text-[var(--status-danger)] hover:border-[var(--status-danger-border)] transition-colors shrink-0 cursor-pointer"
          >
            <LogOut className="h-4 w-4 stroke-[1.5]" />
          </button>
        </div>

        {branding.footerText && (
          <p className="text-xs text-[var(--brand-text-muted)] truncate">
            {branding.footerText}
          </p>
        )}
      </div>
    </div>
  );
};

export const Sidebar: React.FC = () => {
  const pathname = usePathname();
  const { currentUser } = useStore();

  if (pathname === '/login' || pathname === '/customer' || pathname.startsWith('/track') || !currentUser) {
    return null;
  }

  return (
    <aside className="fixed top-0 bottom-0 left-0 z-30 hidden w-64 flex-col border-r border-[var(--brand-border)] bg-[var(--brand-surface)] lg:flex">
      <SidebarContent />
    </aside>
  );
};

export default Sidebar;
