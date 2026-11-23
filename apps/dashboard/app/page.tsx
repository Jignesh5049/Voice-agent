'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/lib/store';
import { BrandLogo } from '@/components/BrandLogo';

export default function Home() {
  const { currentUser } = useStore();
  const router = useRouter();

  useEffect(() => {
    if (currentUser) {
      router.push('/dashboard');
    } else {
      router.push('/login');
    }
  }, [currentUser, router]);

  return (
    <div className="min-h-screen bg-[var(--brand-bg)] flex items-center justify-center p-6">
      <div className="flex flex-col items-center gap-4">
        <BrandLogo variant="light" size="lg" showWordmark={false} />
        <div className="h-5 w-5 border-2 border-[var(--brand-border)] border-t-[var(--brand-primary)] rounded-full animate-spin" />
        <span className="text-xs text-[var(--brand-text-muted)] font-medium">Loading workspace…</span>
      </div>
    </div>
  );
}
