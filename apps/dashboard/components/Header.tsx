'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bell, Menu, Settings, LogOut, X } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useStore } from '@/lib/store';
import { useBranding } from './BrandingProvider';
import { BrandLogo } from './BrandLogo';
import { settingsService } from '@/services/settings';
import { cn, DEFAULT_LOCALE, DEFAULT_TIMEZONE } from '@/lib/utils';
import { getPageTitle } from './navigation';

interface HeaderProps {
  onOpenMobileNav?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenMobileNav }) => {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { branding } = useBranding();
  const {
    updateSettings,
    notifications,
    markAllNotificationsRead,
    clearNotification,
    currentUser,
    logout,
  } = useStore();

  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [showProfileDropdown, setShowProfileDropdown] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const { data: serverSettings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => settingsService.getSettings(),
    staleTime: 10000,
  });

  const toggleOpenMutation = useMutation({
    mutationFn: (newVal: boolean) => settingsService.updateSettings({ isOpen: newVal }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      updateSettings({ isOpen: updated.isOpen, currentStatus: updated.currentStatus });
    },
  });

  const [currentTime, setCurrentTime] = useState<Date | null>(null);

  useEffect(() => {
    const initialTick = setTimeout(() => {
      setCurrentTime(new Date());
    }, 0);
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => {
      clearTimeout(initialTick);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setShowNotifDropdown(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setShowProfileDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (pathname === '/login' || pathname === '/customer' || pathname.startsWith('/track') || !currentUser) {
    return null;
  }

  const unreadNotifications = notifications.filter((n) => !n.read);
  const activeTimeZone = serverSettings?.timezone || branding.timezone || DEFAULT_TIMEZONE;

  const getFormattedTimeAndDate = () => {
    if (!currentTime) return { timeStr: '--:-- --', dateStr: '---' };
    try {
      const timeStr = currentTime.toLocaleTimeString(DEFAULT_LOCALE, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
        timeZone: activeTimeZone,
      });
      const dateStr = currentTime.toLocaleDateString(DEFAULT_LOCALE, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone: activeTimeZone,
      });
      return { timeStr, dateStr };
    } catch {
      return {
        timeStr: currentTime.toLocaleTimeString(),
        dateStr: currentTime.toLocaleDateString(),
      };
    }
  };

  const { timeStr, dateStr } = getFormattedTimeAndDate();
  const isOpen = serverSettings?.acceptingOrders ?? serverSettings?.isOpen;
  const statusKnown = typeof isOpen === 'boolean';
  const pageTitle = getPageTitle(pathname);

  const userName = currentUser?.name || 'Operator';
  const parts = userName.trim().split(/\s+/);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : userName.slice(0, 2).toUpperCase();

  return (
    <header className="fixed top-0 left-0 lg:left-64 right-0 z-20 h-16 bg-[var(--brand-surface)] border-b border-[var(--brand-border)] flex items-center justify-between px-4 sm:px-6 select-none">
      {/* Left: Mobile drawer toggle + brand on mobile, Page context on desktop */}
      <div className="flex items-center gap-3 min-w-0">
        {onOpenMobileNav && (
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="p-2 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-surface)] text-[var(--brand-text)] hover:bg-[var(--brand-bg)] lg:hidden cursor-pointer"
          >
            <Menu className="h-4 w-4 stroke-[1.5]" />
          </button>
        )}

        <div className="lg:hidden min-w-0">
          <BrandLogo variant="light" size="sm" showWordmark />
        </div>

        <div className="hidden lg:flex items-center gap-3 min-w-0">
          <h1 className="font-heading text-base font-medium text-[var(--brand-text)] truncate">
            {pageTitle}
          </h1>
        </div>
      </div>

      {/* Right: Store Status + Clock + Notifications + Profile */}
      <div className="flex items-center gap-3 sm:gap-4 shrink-0">
        <button
          type="button"
          onClick={() => toggleOpenMutation.mutate(!isOpen)}
          disabled={!statusKnown || toggleOpenMutation.isPending}
          title={statusKnown ? 'Click to toggle store open or closed' : 'Loading store status'}
          className={cn(
            'inline-flex items-center gap-2 h-8 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
            !statusKnown
              ? 'bg-[var(--brand-bg)] border-[var(--brand-border)] text-[var(--brand-text-muted)]'
              : isOpen
                ? 'bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success)] hover:opacity-90'
                : 'bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)] hover:opacity-90',
          )}
        >
          <span
            className={cn(
              'h-2 w-2 rounded-full shrink-0',
              !statusKnown
                ? 'bg-[var(--brand-text-muted)]'
                : isOpen
                  ? 'bg-[var(--status-success)]'
                  : 'bg-[var(--status-danger)]',
            )}
          />
          <span>{!statusKnown ? 'Checking' : isOpen ? 'Open' : 'Closed'}</span>
        </button>

        {/* Live Store Clock */}
        <div className="hidden sm:flex flex-col text-right">
          <span className="text-xs font-medium text-[var(--brand-text)] leading-tight font-mono tabular-nums">
            {timeStr}
          </span>
          <span className="text-xs text-[var(--brand-text-muted)] leading-tight mt-0.5">{dateStr}</span>
        </div>

        <span className="hidden sm:block h-5 w-px bg-[var(--brand-border)]" aria-hidden="true" />

        {/* Notifications */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setShowNotifDropdown(!showNotifDropdown)}
            aria-label="Notifications"
            className={cn(
              'p-2 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-surface)] text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-bg)] transition-colors relative cursor-pointer',
              showNotifDropdown && 'bg-[var(--brand-bg)] text-[var(--brand-text)]',
            )}
          >
            <Bell className="h-4 w-4 stroke-[1.5]" />
            {unreadNotifications.length > 0 && (
              <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[var(--brand-primary)] ring-2 ring-[var(--brand-surface)]" />
            )}
          </button>

          {showNotifDropdown && (
            <div className="absolute right-0 mt-2 w-80 bg-[var(--brand-surface)] rounded-xl border border-[var(--brand-border)] shadow-[var(--shadow-elevated)] overflow-hidden z-30 animate-fade-in">
              <div className="px-4 py-3 border-b border-[var(--brand-border)] flex items-center justify-between bg-[var(--brand-bg)]/50">
                <span className="text-xs font-medium text-[var(--brand-text)]">Notifications</span>
                {unreadNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => markAllNotificationsRead()}
                    className="text-xs font-medium text-[var(--brand-primary)] hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-[var(--brand-border)]">
                {notifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--brand-text-muted)]">
                    No notifications
                  </div>
                ) : (
                  notifications.map((notif) => (
                    <div
                      key={notif.id}
                      className={cn(
                        'p-3 flex items-start gap-2 hover:bg-[var(--brand-bg)]/45 transition-colors',
                        !notif.read && 'bg-[color-mix(in_srgb,var(--brand-primary)_6%,transparent)]',
                      )}
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-[var(--brand-text)] font-medium leading-relaxed">
                          {notif.message}
                        </p>
                        <span className="text-xs text-[var(--brand-text-muted)] block mt-1 tabular-nums">
                          {timeStr}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => clearNotification(notif.id)}
                        title="Dismiss"
                        aria-label="Dismiss notification"
                        className="p-1 text-[var(--brand-text-muted)] hover:text-[var(--status-danger)] rounded cursor-pointer"
                      >
                        <X className="h-4 w-4 stroke-[1.5]" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Profile Dropdown */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setShowProfileDropdown(!showProfileDropdown)}
            aria-label="Account menu"
            className="h-8 w-8 rounded-lg bg-[var(--brand-primary-dark)] text-[var(--brand-on-dark)] font-medium text-xs flex items-center justify-center border border-[var(--brand-border)] hover:opacity-90 transition-opacity cursor-pointer"
          >
            {initials}
          </button>

          {showProfileDropdown && (
            <div className="absolute right-0 mt-2 w-56 bg-[var(--brand-surface)] rounded-xl border border-[var(--brand-border)] shadow-[var(--shadow-elevated)] py-1 overflow-hidden z-30 animate-fade-in">
              <div className="px-4 py-3 border-b border-[var(--brand-border)] bg-[var(--brand-bg)]/45">
                <p className="text-xs font-medium text-[var(--brand-text)] truncate">{userName}</p>
                {currentUser?.email && (
                  <p className="text-xs text-[var(--brand-text-muted)] truncate mt-0.5">{currentUser.email}</p>
                )}
              </div>
              <Link
                href="/settings"
                onClick={() => setShowProfileDropdown(false)}
                className="w-full text-left px-4 py-2 text-xs text-[var(--brand-text)] hover:bg-[var(--brand-bg)] flex items-center gap-2 transition-colors"
              >
                <Settings className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" />
                Settings
              </Link>
              <button
                type="button"
                onClick={() => logout()}
                className="w-full text-left px-4 py-2 text-xs text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] flex items-center gap-2 border-t border-[var(--brand-border)] cursor-pointer transition-colors"
              >
                <LogOut className="h-4 w-4 stroke-[1.5]" />
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
