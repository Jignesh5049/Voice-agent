'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/lib/store';
import { useBranding } from '@/components/BrandingProvider';
import { BrandLogo } from '@/components/BrandLogo';
import { toast } from '@/hooks/use-toast';
import { Mail, Lock, Eye, EyeOff } from 'lucide-react';
import { apiClient, setAuthToken } from '@/lib/api-client';

export default function LoginPage() {
  const router = useRouter();
  const loginAction = useStore((state) => state.login);
  const { branding } = useBranding();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast('Credentials required', {
        description: 'Enter both your email address and password.',
        type: 'error',
      });
      return;
    }

    setLoading(true);
    try {
      const res = await apiClient.post<{ accessToken: string; expiresIn: number }>('/auth/login', {
        email,
        password,
      });

      setAuthToken(res.accessToken);
      let resolvedName = 'Operator';
      let resolvedRole: string | undefined;
      let resolvedRestaurantId: string | null | undefined;
      try {
        const profile = await apiClient.get<{
          email?: string;
          name?: string;
          role?: string;
          restaurantId?: string | null;
        }>('/auth/me');
        resolvedName = profile.name ?? profile.email ?? 'Operator';
        resolvedRole = profile.role;
        resolvedRestaurantId = profile.restaurantId ?? null;
      } catch {
        // InnerProviders also syncs /auth/me after navigation
      }

      loginAction(email, resolvedName, resolvedRole, resolvedRestaurantId);

      toast('Signed in', {
        description: `Welcome to ${branding.businessName}.`,
        type: 'success',
      });

      router.push('/dashboard');
    } catch (err: unknown) {
      toast('Authentication failed', {
        description: err instanceof Error ? err.message : 'Invalid credentials.',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-[var(--brand-bg)] text-[var(--brand-text)]">
      {/* Left Column: Sign-in Form */}
      <div className="flex-1 flex flex-col justify-center px-6 py-12 lg:px-16 xl:px-24 bg-[var(--brand-surface)]">
        <div className="mx-auto w-full max-w-sm">
          <BrandLogo variant="light" size="lg" showWordmark showTagline />

          <div className="mt-8">
            <h1 className="font-heading text-2xl font-medium text-[var(--brand-text)]">
              {branding.loginHeadline || 'Sign in to your workspace'}
            </h1>
            <p className="mt-2 text-sm text-[var(--brand-text-muted)] leading-relaxed">
              {branding.loginSubtitle ||
                'Enter your operator credentials to manage live orders, menus, and store settings'}
            </p>
          </div>

          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-[var(--brand-text)] mb-2">
                Email address
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-[var(--brand-text-muted)]">
                  <Mail className="h-4 w-4 stroke-[1.5]" />
                </span>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="block w-full h-10 pl-10 pr-3 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-lg text-sm placeholder:text-[var(--brand-text-muted)]/70 text-[var(--brand-text)] transition-colors"
                  placeholder="operator@restaurant.com"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-2">
                <label htmlFor="password" className="block text-xs font-medium text-[var(--brand-text)]">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() =>
                    toast('Password reset', {
                      description: branding.supportEmail
                        ? `Contact your administrator at ${branding.supportEmail} to reset access.`
                        : 'Contact your system administrator to reset credentials.',
                      type: 'info',
                    })
                  }
                  className="text-xs font-medium text-[var(--brand-primary)] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-[var(--brand-text-muted)]">
                  <Lock className="h-4 w-4 stroke-[1.5]" />
                </span>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full h-10 pl-10 pr-10 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-lg text-sm placeholder:text-[var(--brand-text-muted)]/70 text-[var(--brand-text)] transition-colors"
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4 stroke-[1.5]" /> : <Eye className="h-4 w-4 stroke-[1.5]" />}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id="remember-me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--brand-border)] accent-[var(--brand-primary)] cursor-pointer"
              />
              <label
                htmlFor="remember-me"
                className="block text-xs text-[var(--brand-text-muted)] select-none cursor-pointer"
              >
                Keep workstation session active
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 flex justify-center items-center px-4 rounded-lg text-sm font-medium text-[var(--brand-on-primary)] bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-dark)] active:scale-[0.98] transition-[color,background-color,transform] duration-150 disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <span className="h-4 w-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
              ) : (
                'Sign in to dashboard'
              )}
            </button>
          </form>

          <p className="mt-6 text-xs text-[var(--brand-text-muted)]">
            Authorized venue staff only
          </p>
        </div>
      </div>

      {/* Right Column: Live Kitchen Docket Preview */}
      <div className="hidden lg:flex lg:flex-1 bg-[var(--brand-primary-dark)] text-[var(--brand-on-dark)] flex-col justify-between p-12 relative overflow-hidden">
        {branding.loginBannerUrl && (
          <>
            <img
              src={branding.loginBannerUrl}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-20"
            />
            <div className="absolute inset-0 bg-[var(--brand-primary-dark)]/80" />
          </>
        )}

        <div className="relative z-10 flex items-center justify-between">
          <BrandLogo variant="dark" size="md" showWordmark showTagline />
        </div>

        <div className="relative z-10 max-w-md space-y-6 my-auto">
          <div className="space-y-3">
            <p className="text-xs font-medium text-[var(--brand-secondary)]">Operations workspace</p>
            <h2 className="font-heading text-3xl font-medium leading-[1.15]">
              One pass for kitchen, counter, and voice orders
            </h2>
          </div>

          <div className="rounded-xl bg-[var(--brand-surface)] text-[var(--brand-text)] border border-white/10 p-6 shadow-[0_12px_32px_rgba(0,0,0,0.22)] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="font-mono text-sm font-medium tabular-nums text-[var(--brand-primary-dark)]">
                  #1042
                </span>
                <span className="font-mono text-xs text-[var(--brand-text-muted)] tabular-nums">
                  Pickup · 19:14
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium bg-[var(--status-warning-bg)] text-[var(--status-warning)] border border-[var(--status-warning-border)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--brand-accent)] shrink-0" />
                In Kitchen
              </span>
            </div>

            <div className="border-y border-dashed border-[var(--brand-border)] py-3 space-y-2 text-sm">
              <div>
                <div className="flex justify-between gap-3">
                  <span className="text-[var(--brand-text)]">2× Butter Chicken</span>
                  <span className="font-mono text-[var(--brand-text)] tabular-nums">₹760.00</span>
                </div>
                <p className="text-xs text-[var(--brand-text-muted)] mt-0.5">+ Medium Spice, Extra Butter</p>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[var(--brand-text)]">2× Garlic Naan</span>
                <span className="font-mono text-[var(--brand-text)] tabular-nums">₹160.00</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[var(--brand-text)]">1× Mango Lassi</span>
                <span className="font-mono text-[var(--brand-text)] tabular-nums">₹140.00</span>
              </div>
            </div>

            <div className="flex justify-between items-center text-sm font-medium tabular-nums">
              <span className="text-[var(--brand-text)]">Total</span>
              <span className="font-mono text-[var(--brand-primary-dark)]">₹1,060.00</span>
            </div>

            <div className="flex justify-between items-center text-xs text-[var(--brand-text-muted)]">
              <span>Voice order</span>
              <span>Kitchen Pass · Printed</span>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-white/70">
          <span>{branding.footerText || branding.businessName}</span>
          {branding.supportEmail && <span>{branding.supportEmail}</span>}
        </div>
      </div>
    </div>
  );
}
