'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, ArrowRight } from 'lucide-react';
import { useBranding } from '@/components/BrandingProvider';
import { BrandLogo } from '@/components/BrandLogo';
import { Button } from '@/components/ui/Button';

function TrackLookupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { branding } = useBranding();
  const [orderNumber, setOrderNumber] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = orderNumber.trim();
    if (!trimmed) return;
    const tenant = searchParams.get('tenant');
    const query = tenant ? `?tenant=${encodeURIComponent(tenant)}` : '';
    router.push(`/track/${encodeURIComponent(trimmed)}${query}`);
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[var(--brand-bg)] text-[var(--brand-text)] p-6">
      <div className="w-full max-w-sm bg-[var(--brand-surface)] rounded-2xl border border-[var(--brand-border)] shadow-[var(--shadow-elevated)] p-6">
        <div className="flex flex-col items-center text-center mb-6">
          <BrandLogo variant="light" size="lg" showWordmark showTagline className="justify-center" />
          <h1 className="font-heading text-lg font-medium text-[var(--brand-text)] mt-5">
            Track your order
          </h1>
          <p className="text-xs text-[var(--brand-text-muted)] mt-1">
            Enter your order reference to view live kitchen status and your receipt
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="order-number"
              className="block text-xs font-medium text-[var(--brand-text)] mb-2"
            >
              Order number
            </label>
            <div className="relative">
              <Search className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)] absolute left-3 top-3" />
              <input
                id="order-number"
                type="text"
                autoFocus
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value)}
                placeholder="ORD-000123"
                className="w-full h-10 pl-9 pr-3 bg-[var(--brand-bg)]/50 border border-[var(--brand-border)] rounded-lg text-sm text-[var(--brand-text)] placeholder:text-[var(--brand-text-muted)]/70 focus:bg-[var(--brand-surface)] focus:border-[var(--brand-primary)] outline-none transition-colors"
              />
            </div>
          </div>

          <Button type="submit" size="lg" disabled={!orderNumber.trim()} className="w-full">
            Find my order
            <ArrowRight className="h-4 w-4 stroke-[1.5]" />
          </Button>
        </form>
      </div>

      {branding.footerText && (
        <p className="text-xs text-[var(--brand-text-muted)] mt-6 text-center">
          {branding.footerText}
        </p>
      )}
    </div>
  );
}

export default function TrackIndexPage() {
  return (
    <Suspense fallback={<div className="min-h-screen w-full bg-[var(--brand-bg)]" />}>
      <TrackLookupForm />
    </Suspense>
  );
}
