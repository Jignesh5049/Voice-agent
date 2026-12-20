'use client';

import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  customerService,
  type CustomerSmsProfile,
  type SmsAudience,
} from '@/services/customers';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  Users,
  MessageSquare,
  Search,
  Phone,
  Mail,
  Award,
  Send,
  ShoppingBag,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  Info,
} from 'lucide-react';

export default function CustomerManagementPage() {
  const [activeTab, setActiveTab] = useState<'lookup' | 'bulk'>('lookup');

  // Individual lookup
  const [phoneInput, setPhoneInput] = useState('');
  const [profile, setProfile] = useState<CustomerSmsProfile | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [singleMessage, setSingleMessage] = useState('');

  const lookupMutation = useMutation({
    mutationFn: (phone: string) => customerService.lookupForSms(phone),
    onSuccess: (data) => {
      setProfile(data);
      setLookupError(null);
    },
    onError: (err: unknown) => {
      setProfile(null);
      setLookupError(err instanceof Error ? err.message : 'No customer found with that number.');
    },
  });

  const sendSingleMutation = useMutation({
    mutationFn: (payload: { recipientIds: string[]; message: string }) =>
      customerService.sendBulkSms(payload),
    onSuccess: (result) => {
      if (result.successful > 0) {
        toast('Message sent', { description: `Delivered to ${profile?.name}.`, type: 'success' });
        setSingleMessage('');
      } else {
        toast('Not sent', {
          description: result.details?.[0]?.error || 'The message could not be delivered.',
          type: 'error',
        });
      }
    },
    onError: (err: unknown) => {
      toast('Not sent', {
        description: err instanceof Error ? err.message : 'The request failed.',
        type: 'error',
      });
    },
  });

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = phoneInput.trim();
    if (!trimmed) return;
    lookupMutation.mutate(trimmed);
  };

  const handleSendSingle = () => {
    if (!profile || !singleMessage.trim()) return;
    if (profile.smsOptOut) return;
    sendSingleMutation.mutate({ recipientIds: [profile.id], message: singleMessage.trim() });
  };

  // Bulk by loyalty points
  const [minPoints, setMinPoints] = useState('');
  const [maxPoints, setMaxPoints] = useState('');
  const [audience, setAudience] = useState<SmsAudience | null>(null);
  const [bulkMessage, setBulkMessage] = useState('');

  const audienceMutation = useMutation({
    mutationFn: (filter: { minPoints?: number; maxPoints?: number }) =>
      customerService.audience(filter),
    onSuccess: setAudience,
    onError: (err: unknown) => {
      setAudience(null);
      toast('Could not load audience', {
        description: err instanceof Error ? err.message : 'Unknown error.',
        type: 'error',
      });
    },
  });

  const sendBulkMutation = useMutation({
    mutationFn: (payload: { recipientIds: string[]; message: string }) =>
      customerService.sendBulkSms(payload),
    onSuccess: (result) => {
      const suppressed = result.suppressed ?? 0;
      toast('Campaign sent', {
        description:
          `Sent to ${result.successful} of ${result.total}.` +
          (suppressed > 0 ? ` ${suppressed} opted out and were skipped.` : '') +
          (result.failed > 0 ? ` ${result.failed} failed.` : ''),
        type: result.failed > 0 ? 'warning' : 'success',
      });
      setBulkMessage('');
    },
    onError: (err: unknown) => {
      toast('Campaign failed', {
        description: err instanceof Error ? err.message : 'Nothing was sent.',
        type: 'error',
      });
    },
  });

  const handleLoadAudience = () => {
    audienceMutation.mutate({
      minPoints: minPoints !== '' ? Number(minPoints) : undefined,
      maxPoints: maxPoints !== '' ? Number(maxPoints) : undefined,
    });
  };

  const handleSendBulk = () => {
    if (!audience || audience.reachable === 0 || !bulkMessage.trim()) return;
    sendBulkMutation.mutate({ recipientIds: audience.recipientIds, message: bulkMessage.trim() });
  };

  const SEGMENTS = [
    { label: 'Any balance', min: '', max: '' },
    { label: 'No points yet', min: '0', max: '0' },
    { label: '1 – 99', min: '1', max: '99' },
    { label: '100 – 499', min: '100', max: '499' },
    { label: '500+', min: '500', max: '' },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-[var(--brand-bg)]">
      <div>
        <h2 className="font-heading text-2xl font-medium text-[var(--brand-text)]">
          Customers &amp; SMS
        </h2>
        <p className="text-xs text-[var(--brand-text-muted)] mt-1">
          Look up an individual guest by full mobile number or send segmented loyalty campaigns
        </p>
      </div>

      {/* Privacy Notice */}
      <div className="flex items-start gap-3 p-4 rounded-xl bg-[var(--brand-surface)] border border-[var(--brand-border)]">
        <Info className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)] shrink-0 mt-0.5" />
        <p className="text-xs text-[var(--brand-text-muted)] leading-relaxed">
          Customer records are privacy-protected and not browsable as a directory. Individual lookup requires an exact
          phone number, and group broadcasts operate on aggregate audience counts.
        </p>
      </div>

      {/* Tab Switcher */}
      <div className="inline-flex border border-[var(--brand-border)] bg-[var(--brand-surface)] rounded-lg p-1 shadow-[var(--shadow-card)] gap-1">
        {[
          { id: 'lookup' as const, label: 'Find a customer', icon: Search },
          { id: 'bulk' as const, label: 'Group message', icon: Users },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex items-center gap-2 px-4 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer',
                activeTab === tab.id
                  ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
                  : 'text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-bg)]',
              )}
            >
              <Icon className="h-4 w-4 stroke-[1.5]" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Individual Lookup */}
      {activeTab === 'lookup' && (
        <div className="grid gap-4 lg:grid-cols-2 items-start">
          <div className="bg-[var(--brand-surface)] rounded-xl border border-[var(--brand-border)] p-6 shadow-[var(--shadow-card)]">
            <h3 className="font-heading text-sm font-medium text-[var(--brand-text)] mb-1">
              Find a customer
            </h3>
            <p className="text-xs text-[var(--brand-text-muted)] mb-4">
              Enter the full mobile number including country code
            </p>

            <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" />
                <input
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="+61412345678"
                  inputMode="tel"
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] text-sm text-[var(--brand-text)]"
                />
              </div>
              <button
                type="submit"
                disabled={lookupMutation.isPending || !phoneInput.trim()}
                className="h-9 px-4 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-dark)] text-[var(--brand-on-primary)] font-medium rounded-lg text-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {lookupMutation.isPending ? (
                  <Loader2 className="h-4 w-4 stroke-[1.5] animate-spin" />
                ) : (
                  <Search className="h-4 w-4 stroke-[1.5]" />
                )}
                Look up
              </button>
            </form>

            {lookupError && (
              <p className="mt-3 text-xs text-[var(--status-danger)] flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 stroke-[1.5]" />
                {lookupError}
              </p>
            )}
          </div>

          {profile && (
            <div className="bg-[var(--brand-surface)] rounded-xl border border-[var(--brand-border)] p-6 shadow-[var(--shadow-card)] space-y-4">
              <div>
                <h3 className="font-heading text-base font-medium text-[var(--brand-text)]">
                  {profile.name}
                </h3>
                <p className="text-xs text-[var(--brand-text-muted)] font-mono mt-1">{profile.phone}</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-lg bg-[var(--brand-bg)]/60 border border-[var(--brand-border)]">
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--brand-text-muted)]">
                    <Award className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" /> Loyalty points
                  </div>
                  <p className="text-lg font-medium text-[var(--brand-text)] mt-1 tabular-nums">
                    {profile.loyaltyPoints === null ? (
                      <span className="text-xs font-medium text-[var(--brand-text-muted)]">No account</span>
                    ) : (
                      profile.loyaltyPoints
                    )}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-[var(--brand-bg)]/60 border border-[var(--brand-border)]">
                  <div className="flex items-center gap-2 text-xs font-medium text-[var(--brand-text-muted)]">
                    <ShoppingBag className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" /> Orders
                  </div>
                  <p className="text-lg font-medium text-[var(--brand-text)] mt-1 tabular-nums">
                    {profile.orderCount}
                  </p>
                </div>
              </div>

              {profile.email && (
                <p className="text-xs text-[var(--brand-text-muted)] flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" /> {profile.email}
                </p>
              )}

              <div
                className={cn(
                  'flex items-start gap-2 p-3 rounded-lg border text-xs',
                  profile.smsOptOut
                    ? 'bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]'
                    : 'bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success)]',
                )}
              >
                {profile.smsOptOut ? (
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-medium">{profile.smsStatus}</p>
                  {profile.smsOptOut && profile.smsOptOutAt && (
                    <p className="mt-0.5 opacity-85">
                      Opted out {new Date(profile.smsOptOutAt).toLocaleDateString('en-IN')}. They can
                      re-subscribe by replying START.
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--brand-text)] mb-1.5">
                  Send direct message
                </label>
                <textarea
                  value={singleMessage}
                  onChange={(e) => setSingleMessage(e.target.value)}
                  rows={3}
                  disabled={profile.smsOptOut}
                  placeholder={
                    profile.smsOptOut ? 'This customer has opted out of SMS.' : 'Write your message…'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] text-xs resize-none disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={handleSendSingle}
                  disabled={profile.smsOptOut || !singleMessage.trim() || sendSingleMutation.isPending}
                  className="mt-2.5 w-full py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-dark)] text-[var(--brand-on-primary)] font-medium rounded-lg text-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {sendSingleMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Send message
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bulk by Loyalty */}
      {activeTab === 'bulk' && (
        <div className="grid gap-4 lg:grid-cols-2 items-start">
          <div className="bg-[var(--brand-surface)] rounded-xl border border-[var(--brand-border)] p-6 shadow-[var(--shadow-card)]">
            <h3 className="font-heading text-sm font-medium text-[var(--brand-text)] mb-1">
              Choose an audience
            </h3>
            <p className="text-xs text-[var(--brand-text-muted)] mb-4">
              Filter by loyalty balance. Only matching counts and delivery eligibility are displayed.
            </p>

            <div className="flex flex-wrap gap-2 mb-4">
              {SEGMENTS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => {
                    setMinPoints(s.min);
                    setMaxPoints(s.max);
                    setAudience(null);
                  }}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer',
                    minPoints === s.min && maxPoints === s.max
                      ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)] border-[var(--brand-primary)]'
                      : 'bg-[var(--brand-surface)] text-[var(--brand-text-muted)] border-[var(--brand-border)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-bg)]',
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--brand-text-muted)] mb-1">
                  Min points
                </label>
                <input
                  value={minPoints}
                  onChange={(e) => {
                    setMinPoints(e.target.value);
                    setAudience(null);
                  }}
                  inputMode="numeric"
                  placeholder="Any"
                  className="w-full h-9 px-3 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--brand-text-muted)] mb-1">
                  Max points
                </label>
                <input
                  value={maxPoints}
                  onChange={(e) => {
                    setMaxPoints(e.target.value);
                    setAudience(null);
                  }}
                  inputMode="numeric"
                  placeholder="Any"
                  className="w-full h-9 px-3 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] text-sm tabular-nums"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleLoadAudience}
              disabled={audienceMutation.isPending}
              className="mt-4 w-full h-9 border border-[var(--brand-border)] bg-[var(--brand-surface)] hover:bg-[var(--brand-bg)] text-[var(--brand-text)] font-medium rounded-lg text-xs disabled:opacity-50 flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {audienceMutation.isPending ? (
                <Loader2 className="h-4 w-4 stroke-[1.5] animate-spin" />
              ) : (
                <Users className="h-4 w-4 stroke-[1.5]" />
              )}
              Count matching customers
            </button>
          </div>

          <div className="bg-[var(--brand-surface)] rounded-xl border border-[var(--brand-border)] p-6 shadow-[var(--shadow-card)]">
            {!audience ? (
              <div className="flex flex-col items-center justify-center text-center py-10">
                <MessageSquare className="h-6 w-6 stroke-[1.5] text-[var(--brand-text-muted)] mb-3" />
                <p className="text-xs text-[var(--brand-text-muted)]">
                  Select a loyalty segment and calculate audience reach to compose a campaign
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3 tabular-nums">
                  <div className="p-3 rounded-lg bg-[var(--brand-bg)]/60 border border-[var(--brand-border)] text-center">
                    <p className="text-lg font-medium text-[var(--brand-text)]">{audience.matched}</p>
                    <p className="text-xs font-medium text-[var(--brand-text-muted)]">Matched</p>
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-center">
                    <p className="text-lg font-medium text-[var(--status-success)]">{audience.reachable}</p>
                    <p className="text-xs font-medium text-[var(--status-success)]">Reachable</p>
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-center">
                    <p className="text-lg font-medium text-[var(--status-danger)]">{audience.optedOut}</p>
                    <p className="text-xs font-medium text-[var(--status-danger)]">Opted out</p>
                  </div>
                </div>

                {audience.matched !== audience.reachable && (
                  <p className="text-xs text-[var(--brand-text-muted)] leading-relaxed">
                    {audience.matched - audience.reachable} of {audience.matched} will be skipped because
                    they opted out or do not have a mobile number.
                  </p>
                )}

                <div>
                  <label className="block text-xs font-medium text-[var(--brand-text)] mb-2">
                    Campaign message
                  </label>
                  <textarea
                    value={bulkMessage}
                    onChange={(e) => setBulkMessage(e.target.value)}
                    rows={4}
                    placeholder="Write your promotional update…"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] text-sm resize-none"
                  />
                  <p className="mt-1 text-xs text-[var(--brand-text-muted)]">
                    &ldquo;Reply STOP to opt out.&rdquo; is appended automatically
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleSendBulk}
                  disabled={audience.reachable === 0 || !bulkMessage.trim() || sendBulkMutation.isPending}
                  className="w-full h-9 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-dark)] text-[var(--brand-on-primary)] font-medium rounded-lg text-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {sendBulkMutation.isPending ? (
                    <Loader2 className="h-4 w-4 stroke-[1.5] animate-spin" />
                  ) : (
                    <Send className="h-4 w-4 stroke-[1.5]" />
                  )}
                  Send to {audience.reachable} customer{audience.reachable === 1 ? '' : 's'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
