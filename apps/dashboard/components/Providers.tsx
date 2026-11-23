'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useStore } from '@/lib/store';
import { Sidebar, SidebarContent } from './Sidebar';
import { BottomNav } from './BottomNav';
import { Header } from './Header';
import { ToastContainer } from './ui/Toast';
import { BrandingProvider } from './BrandingProvider';
import { ReactQueryProvider } from '@/lib/query-provider';
import { useWebSocketEvents } from '@/lib/socket';
import { AUTH_LOGOUT_EVENT, apiClient, getAuthToken, refreshSession } from '@/lib/api-client';

const subscribe = () => () => {};

function InnerProviders({ children }: { children: React.ReactNode }) {
  const { currentUser, login, clearCurrentUser } = useStore();
  const pathname = usePathname();
  const router = useRouter();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const [mobileNavPath, setMobileNavPath] = useState<string | null>(null);
  const mobileNavOpen = mobileNavPath === pathname;

  useWebSocketEvents();

  useEffect(() => {
    const onLogout = () => {
      clearCurrentUser();
      router.replace('/login');
    };
    window.addEventListener(AUTH_LOGOUT_EVENT, onLogout);
    return () => window.removeEventListener(AUTH_LOGOUT_EVENT, onLogout);
  }, [clearCurrentUser, router]);

  useEffect(() => {
    if (!mounted) return;
    if (!getAuthToken()) return;
    let cancelled = false;
    apiClient
      .get<{ email?: string; name?: string; role?: string; restaurantId?: string | null }>('/auth/me')
      .then((profile) => {
        if (cancelled) return;
        login(
          profile.email ?? '',
          profile.name ?? profile.email ?? 'Operator',
          profile.role,
          profile.restaurantId ?? null,
        );
      })
      .catch(() => {
        // 401 handler clears session via AUTH_LOGOUT_EVENT
      });
    return () => {
      cancelled = true;
    };
  }, [mounted, login]);

  useEffect(() => {
    if (!mounted || !currentUser) return;
    const REFRESH_INTERVAL_MS = 13 * 60 * 1000;
    const id = window.setInterval(() => {
      if (getAuthToken()) void refreshSession();
    }, REFRESH_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [mounted, currentUser]);

  const isPublicPage = pathname === '/login' || pathname.startsWith('/track');

  useEffect(() => {
    if (mounted && !currentUser && !isPublicPage) {
      router.push('/login');
    }
  }, [currentUser, isPublicPage, mounted, router]);

  if (!mounted) {
    return <div className="min-h-screen bg-[var(--brand-bg)]" />;
  }

  if (!currentUser || isPublicPage) {
    return (
      <div className="min-h-screen bg-[var(--brand-bg)] flex flex-col">
        {children}
        <ToastContainer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--brand-bg)] flex flex-col overflow-hidden">
      <Sidebar />
      <Header onOpenMobileNav={() => setMobileNavPath(pathname)} />

      {/* Mobile slide-over navigation drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-[var(--brand-text)]/45"
            onClick={() => setMobileNavPath(null)}
          />
          <div className="fixed inset-y-0 left-0 w-72 max-w-[85vw] border-r border-[var(--brand-border)] shadow-[var(--shadow-elevated)]">
            <SidebarContent
              onNavigate={() => setMobileNavPath(null)}
              onCloseMobile={() => setMobileNavPath(null)}
            />
          </div>
        </div>
      )}

      <div className="flex flex-col flex-1 min-w-0 lg:pl-64 pt-16">
        <main className="flex-1 overflow-hidden relative flex flex-col h-[calc(100vh-4rem)] bg-[var(--brand-bg)] min-w-0 pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0">
          {children}
        </main>
      </div>

      <BottomNav />
      <ToastContainer />
    </div>
  );
}

export const Providers: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <ReactQueryProvider>
      <BrandingProvider>
        <InnerProviders>{children}</InnerProviders>
      </BrandingProvider>
    </ReactQueryProvider>
  );
};

export default Providers;
