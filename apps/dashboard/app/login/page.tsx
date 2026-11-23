'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/lib/store';
import { useBranding } from '@/components/BrandingProvider';
import { BrandLogo } from '@/components/BrandLogo';
import { toast } from '@/hooks/use-toast';
import { Mail, Lock, Eye, EyeOff, ShieldCheck, CheckCircle2 } from 'lucide-react';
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
            <h1 className="font-heading text-2xl font-semibold tracking-tight text-[var(--brand-text)]">
              {branding.loginHeadline || 'Sign in to your workspace'}
            </h1>
            <p className="mt-1.5 text-xs text-[var(--brand-text-muted)] leading-relaxed">
              {branding.loginSubtitle ||
                'Enter your operator credentials to manage live orders, menus, and store settings.'}
            </p>
          </div>

          <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-[var(--brand-text)] mb-1.5">
                Email address
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-[var(--brand-text-muted)]">
                  <Mail className="h-4 w-4" />
                </span>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="block w-full pl-9 pr-3 py-2.5 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-lg text-xs placeholder:text-[var(--brand-text-muted)]/70 text-[var(--brand-text)] transition-colors"
                  placeholder="operator@restaurant.com"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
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
                  <Lock className="h-4 w-4" />
                </span>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full pl-9 pr-10 py-2.5 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-lg text-xs placeholder:text-[var(--brand-text-muted)]/70 text-[var(--brand-text)] transition-colors"
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center">
              <input
                id="remember-me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--brand-border)] accent-[var(--brand-primary)] cursor-pointer"
              />
              <label
                htmlFor="remember-me"
                className="ml-2 block text-xs text-[var(--brand-text-muted)] select-none cursor-pointer"
              >
                Keep workstation session active
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center items-center py-2.5 px-4 rounded-lg text-xs font-semibold text-[var(--brand-on-primary)] bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-dark)] transition-colors disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <span className="h-4 w-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
              ) : (
                'Sign in to dashboard'
              )}
            </button>
          </form>

          <div className="mt-7 flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[var(--brand-bg)] border border-[var(--brand-border)] text-xs text-[var(--brand-text-muted)]">
            <ShieldCheck className="h-4 w-4 text-[var(--status-success)] shrink-0" />
            <span>Authenticated operator session. Authorized staff only.</span>
          </div>
        </div>
      </div>

      {/* Right Column: Brand Showcase Panel */}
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

        {/* Subtle geometric framing */}
        <div
          className="absolute inset-0 pointer-events-none opacity-15"
          style={{
            backgroundImage: 'radial-gradient(var(--brand-secondary) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />

        <div className="relative z-10 flex items-center justify-between">
          <BrandLogo variant="dark" size="md" showWordmark showTagline />
        </div>

        <div className="relative z-10 max-w-md space-y-6 my-auto">
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-[var(--brand-secondary)]">Operations workspace</p>
            <h2 className="font-heading text-2xl font-semibold leading-snug tracking-tight">
              Unified service control for kitchen, counter, and voice ordering.
            </h2>
          </div>

          <div className="rounded-xl border border-white/15 bg-white/5 p-5 space-y-3">
            {[
              {
                title: 'Real-time order pipeline',
                desc: 'Track incoming tickets across grid, Kanban, and register views with thermal docket dispatch.',
              },
              {
                title: 'Centralized menu catalog',
                desc: 'Manage item availability, pricing, modifier groups, and CSV imports in one place.',
              },
              {
                title: 'Isolated tenant branding',
                desc: 'Customize logos, palette, typography, and custom domains per hospitality venue.',
              },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--brand-secondary)] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-white">{item.title}</p>
                  <p className="text-[11px] text-white/75 leading-relaxed mt-0.5">{item.desc}</p>
                </div>
              </div>
            ))}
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
