'use client';

import React, { useState } from 'react';
import { useBranding } from './BrandingProvider';
import { getInitials } from '@/lib/branding';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  showTagline?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'light',
  size = 'md',
  showWordmark = true,
  showTagline = false,
  className,
}) => {
  const { branding } = useBranding();
  const [imgError, setImgError] = useState(false);

  const resolvedLogoUrl =
    variant === 'dark'
      ? branding.logoDarkUrl || branding.logoUrl
      : branding.logoLightUrl || branding.logoUrl;

  const boxSize =
    size === 'sm' ? 'h-8 w-8 rounded-lg text-xs' : size === 'lg' ? 'h-11 w-11 rounded-xl text-sm' : 'h-9 w-9 rounded-lg text-xs';

  const initials = getInitials(branding.businessName);

  return (
    <div className={cn('flex items-center gap-2.5 min-w-0', className)}>
      {resolvedLogoUrl && !imgError ? (
        <div
          className={cn(
            'shrink-0 overflow-hidden border flex items-center justify-center',
            boxSize,
            variant === 'dark'
              ? 'bg-white/10 border-white/15'
              : 'bg-[var(--brand-surface)] border-[var(--brand-border)]',
          )}
        >
          <img
            src={resolvedLogoUrl}
            alt={branding.businessName}
            onError={() => setImgError(true)}
            className="h-full w-full object-contain p-0.5"
          />
        </div>
      ) : (
        <div
          className={cn(
            'shrink-0 flex items-center justify-center font-semibold tracking-tight border select-none',
            boxSize,
            variant === 'dark'
              ? 'bg-[var(--brand-secondary)] text-[var(--brand-primary-dark)] border-[var(--brand-secondary)]/60'
              : 'bg-[var(--brand-primary-dark)] text-white border-[var(--brand-primary-dark)]',
          )}
          aria-hidden="true"
        >
          {initials}
        </div>
      )}

      {showWordmark && (
        <div className="flex flex-col min-w-0">
          <span
            className={cn(
              'font-heading font-semibold tracking-tight truncate leading-tight',
              size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-base' : 'text-sm',
              variant === 'dark' ? 'text-[var(--brand-on-dark)]' : 'text-[var(--brand-text)]',
            )}
          >
            {branding.businessName}
          </span>
          {showTagline && branding.tagline && (
            <span
              className={cn(
                'text-[11px] truncate leading-tight mt-0.5',
                variant === 'dark' ? 'text-[var(--brand-secondary)]' : 'text-[var(--brand-text-muted)]',
              )}
            >
              {branding.tagline}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
