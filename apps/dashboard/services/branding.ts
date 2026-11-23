import { apiClient } from '@/lib/api-client';
import type { BrandingConfig } from '@/lib/branding';

type NullableBrandingFields =
  | 'tagline'
  | 'logoUrl'
  | 'logoLightUrl'
  | 'logoDarkUrl'
  | 'faviconUrl'
  | 'loginHeadline'
  | 'loginSubtitle'
  | 'loginBannerUrl'
  | 'dashboardWelcome'
  | 'footerText'
  | 'supportEmail'
  | 'supportPhone'
  | 'address'
  | 'customDomain';

export type UpdateBrandingPayload = Partial<
  Omit<BrandingConfig, 'restaurantId' | 'timezone' | NullableBrandingFields> & {
    [K in NullableBrandingFields]: string | null;
  }
>;

export const brandingService = {
  async getPublicBranding(tenantSlug?: string): Promise<BrandingConfig> {
    const query = tenantSlug ? `?tenant=${encodeURIComponent(tenantSlug)}` : '';
    const headers: Record<string, string> = {};
    if (typeof window !== 'undefined') {
      headers['X-Tenant-Domain'] = window.location.hostname;
      if (tenantSlug) {
        headers['X-Tenant-Slug'] = tenantSlug;
      }
    }
    return apiClient.get<BrandingConfig>(`/branding${query}`, {
      headers,
      cache: 'no-store',
    });
  },

  async getTenantBranding(): Promise<BrandingConfig> {
    return apiClient.get<BrandingConfig>('/branding/tenant', { cache: 'no-store' });
  },

  async updateBranding(payload: UpdateBrandingPayload): Promise<BrandingConfig> {
    return apiClient.patch<BrandingConfig>('/branding', payload);
  },

  async resetBranding(): Promise<BrandingConfig> {
    return apiClient.post<BrandingConfig>('/branding/reset', {});
  },
};
