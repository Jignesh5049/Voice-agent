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
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 px-3 py-4 overflow-y-auto space-y-5" aria-label="Primary navigation">
        {sections.map((section) => (
          <div key={section.title} className="space-y-1">
            <p className="px-3 text-[11px] font-medium text-[var(--brand-text-muted)] mb-1.5">
              {section.title}
            </p>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const isActive = isActiveRoute(pathname, item.href);
                const Icon = item.icon;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      'group relative flex items-center gap-2.5 h-9 px-3 rounded-lg text-[13px] font-medium transition-colors',
                      isActive
                        ? 'bg-[color-mix(in_srgb,var(--brand-primary)_10%,transparent)] text-[var(--brand-primary-dark)]'
                        : 'text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-bg)]/70',
                    )}
                  >
                    {isActive && (
                      <span
                        className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[var(--brand-primary)]"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0 stroke-[1.65] transition-colors',
                        isActive
                          ? 'text-[var(--brand-primary)]'
                          : 'text-[var(--brand-text-muted)] group-hover:text-[var(--brand-text)]',
                      )}
                    />
                    <span className="truncate flex-1">{item.label}</span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={cn(
                          'text-[11px] font-medium px-1.5 py-0.5 rounded-full tabular-nums shrink-0 leading-none',
                          isActive
                            ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
                            : 'bg-[var(--brand-bg)] text-[var(--brand-text)] border border-[var(--brand-border)]',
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
      <div className="border-t border-[var(--brand-border)] bg-[var(--brand-bg)]/45 p-3.5 space-y-2.5 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-full bg-[var(--brand-secondary)]/45 border border-[var(--brand-border)] flex items-center justify-center text-[var(--brand-primary-dark)] font-semibold text-xs shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[var(--brand-text)] truncate">{userName}</p>
            {currentUser?.email && (
              <p className="text-[11px] text-[var(--brand-text-muted)] truncate">{currentUser.email}</p>
            )}
          </div>
          <button
            type="button"
            onClick={() => logout()}
            title="Sign out"
            aria-label="Sign out"
            className="p-1.5 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-surface)] text-[var(--brand-text-muted)] hover:text-[var(--status-danger)] hover:border-[var(--status-danger-border)] transition-colors shrink-0 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>

        {branding.footerText && (
          <p className="text-[10px] text-[var(--brand-text-muted)] truncate px-0.5">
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
