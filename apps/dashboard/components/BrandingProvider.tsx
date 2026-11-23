'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  applyBrandingToDocument,
  BrandingConfig,
  DEFAULT_BRANDING,
  getCachedBranding,
  setCachedBranding,
} from '@/lib/branding';
import { brandingService } from '@/services/branding';
import { useStore } from '@/lib/store';

interface BrandingContextValue {
  branding: BrandingConfig;
  savedBranding: BrandingConfig;
  isLoading: boolean;
  isPreviewActive: boolean;
  setPreviewBranding: (draft: BrandingConfig | null) => void;
  refreshBranding: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue>({
  branding: DEFAULT_BRANDING,
  savedBranding: DEFAULT_BRANDING,
  isLoading: false,
  isPreviewActive: false,
  setPreviewBranding: () => undefined,
  refreshBranding: async () => undefined,
});

function resolveTenantSlugFromLocation(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const params = new URLSearchParams(window.location.search);
  const slug = params.get('tenant')?.trim();
  return slug || undefined;
}

const subscribe = () => () => {};

export const BrandingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useStore();
  const queryClient = useQueryClient();
  const isHydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const [previewBranding, setPreviewBranding] = useState<BrandingConfig | null>(null);

  const scopeKey = useMemo(() => {
    if (!isHydrated) return 'public';
    const slug = resolveTenantSlugFromLocation();
    const host = typeof window !== 'undefined' ? window.location.hostname : 'default';
    return currentUser ? 'tenant' : slug ? `slug:${slug}` : `host:${host}`;
  }, [currentUser, isHydrated]);

  const cachedFallback = useMemo(() => {
    if (!isHydrated) return null;
    return getCachedBranding(scopeKey);
  }, [isHydrated, scopeKey]);

  const { data: fetchedBranding, isLoading } = useQuery({
    queryKey: ['branding', currentUser ? 'tenant' : scopeKey],
    queryFn: async () => {
      try {
        if (currentUser) {
          return await brandingService.getTenantBranding();
        }
        return await brandingService.getPublicBranding(resolveTenantSlugFromLocation());
      } catch {
        return cachedFallback ?? DEFAULT_BRANDING;
      }
    },
    staleTime: 60_000,
    retry: 1,
  });

  const savedBranding = useMemo<BrandingConfig>(() => {
    if (fetchedBranding) return { ...DEFAULT_BRANDING, ...fetchedBranding };
    if (cachedFallback) return { ...DEFAULT_BRANDING, ...cachedFallback };
    return DEFAULT_BRANDING;
  }, [fetchedBranding, cachedFallback]);

  useEffect(() => {
    if (fetchedBranding) {
      setCachedBranding(scopeKey, savedBranding);
    }
  }, [fetchedBranding, savedBranding, scopeKey]);

  const effectiveBranding = previewBranding ?? savedBranding;

  useEffect(() => {
    applyBrandingToDocument(effectiveBranding);
  }, [effectiveBranding]);

  const refreshBranding = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['branding'] });
  }, [queryClient]);

  const value = useMemo<BrandingContextValue>(
    () => ({
      branding: effectiveBranding,
      savedBranding,
      isLoading,
      isPreviewActive: previewBranding !== null,
      setPreviewBranding,
      refreshBranding,
    }),
    [effectiveBranding, savedBranding, isLoading, previewBranding, refreshBranding],
  );

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
};

export function useBranding(): BrandingContextValue {
  return useContext(BrandingContext);
}
