'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Save,
  Printer,
  Clock,
  Sliders,
  User,
  Key,
  Bell,
  RefreshCw,
  Check,
  Store,
} from 'lucide-react';
import { settingsService, type UpdateSettingsPayload } from '@/services/settings';
import { printingService } from '@/services/printing';
import { authService } from '@/services/auth';
import { brandingService } from '@/services/branding';
import { useBranding } from '@/components/BrandingProvider';
import { TimePicker } from '@/components/TimePicker';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useStore } from '@/lib/store';
import { cn, DEFAULT_TIMEZONE, formatTime } from '@/lib/utils';
import { toast } from '@/hooks/use-toast';
import type { OpeningHour } from '@/types';

type SettingsTab = 'restaurant' | 'profile' | 'printer';

const DEFAULT_WEEK_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

function createDefaultHours(): OpeningHour[] {
  return DEFAULT_WEEK_DAYS.map((day) => ({
    day,
    open: '09:00',
    close: '21:00',
    isClosed: false,
  }));
}

const TIMEZONE_OPTIONS = [
  'Asia/Kolkata',
  'Australia/Adelaide',
  'Australia/Sydney',
  'Australia/Melbourne',
  'Australia/Brisbane',
  'Australia/Perth',
  'Pacific/Auckland',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Asia/Singapore',
  'UTC',
];

const PRINTER_TYPES: Array<{ value: string; label: string }> = [
  { value: 'epson', label: 'Epson ESC/POS (Network)' },
  { value: 'star', label: 'Star Micronics (Network)' },
  { value: 'tanca', label: 'Tanca Thermal' },
  { value: 'daruma', label: 'Daruma Thermal' },
  { value: 'brother', label: 'Brother Label / Receipt' },
];

const INPUT_CLASS =
  'w-full px-3 py-2 text-xs bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-lg text-[var(--brand-text)] placeholder:text-[var(--brand-text-muted)]/70 focus:border-[var(--brand-primary)] outline-none transition-colors';

interface RestaurantFormEdits {
  restaurantName?: string;
  timezone?: string;
  currentStatus?: 'OPEN' | 'CLOSED' | 'BUSY' | 'TEMPORARILY_CLOSED';
  statusMessage?: string;
  isAutoAccept?: boolean;
  supportPhone?: string;
  supportEmail?: string;
  address?: string;
}

interface PrinterFormEdits {
  printerEnabled?: boolean;
  printerIp?: string;
  printerPort?: number;
  printerType?: string;
  printerWidth?: 48 | 32;
}

export default function SettingsPage() {
  const { settings, updateSettings, currentUser, login } = useStore();
  const { savedBranding, refreshBranding } = useBranding();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<SettingsTab>('restaurant');

  // Queries
  const { data: profile } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => authService.getProfile(),
  });

  const { data: serverSettings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => settingsService.getSettings(),
  });

  const { data: failedPrintJobs = [], refetch: refetchFailedJobs } = useQuery({
    queryKey: ['printing', 'failed'],
    queryFn: () => printingService.failed(),
    enabled: activeTab === 'printer',
  });

  const effectiveRole = (profile?.role ?? currentUser?.role ?? '').toLowerCase();
  const canEditBranding =
    effectiveRole === 'admin' || effectiveRole === 'owner' || effectiveRole === '';

  // Operator Profile & Password
  const [profileNameDraft, setProfileNameDraft] = useState<string | null>(null);
  const profileName = profileNameDraft ?? profile?.name ?? currentUser?.name ?? '';
  const profileEmail = profile?.email ?? currentUser?.email ?? '';

  const [emailAlerts, setEmailAlerts] = useState(true);
  const [profileSoundAlerts, setProfileSoundAlerts] = useState(true);
  const [currPassword, setCurrPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Restaurant & Hours overlay
  const [restaurantEdits, setRestaurantEdits] = useState<RestaurantFormEdits>({});
  const [hoursDraft, setHoursDraft] = useState<OpeningHour[] | null>(null);

  const restaurantName =
    restaurantEdits.restaurantName ?? serverSettings?.name ?? savedBranding.businessName;
  const timezone = restaurantEdits.timezone ?? serverSettings?.timezone ?? DEFAULT_TIMEZONE;
  const currentStatus =
    restaurantEdits.currentStatus ?? serverSettings?.currentStatus ?? 'OPEN';
  const statusMessage = restaurantEdits.statusMessage ?? serverSettings?.message ?? '';
  const isAutoAccept =
    restaurantEdits.isAutoAccept ?? serverSettings?.isAutoAccept ?? settings.isAutoAccept;
  const supportPhone = restaurantEdits.supportPhone ?? savedBranding.supportPhone ?? '';
  const supportEmail = restaurantEdits.supportEmail ?? savedBranding.supportEmail ?? '';
  const address = restaurantEdits.address ?? savedBranding.address ?? '';
  const hours: OpeningHour[] =
    hoursDraft ??
    (Array.isArray(serverSettings?.openingHours) ? serverSettings.openingHours : []);

  // Printer overlay
  const [printerEdits, setPrinterEdits] = useState<PrinterFormEdits>({});
  const [isTestingPrinter, setIsTestingPrinter] = useState(false);

  const serverPrinterType = (serverSettings?.printerType || 'epson').toLowerCase();
  const normalizedServerPrinterType = PRINTER_TYPES.some((p) => p.value === serverPrinterType)
    ? serverPrinterType
    : 'epson';

  const printerEnabled =
    printerEdits.printerEnabled ?? serverSettings?.printerEnabled ?? settings.printerEnabled;
  const printerIp =
    printerEdits.printerIp ?? serverSettings?.printerIp ?? settings.printerIp ?? '';
  const printerPort = printerEdits.printerPort ?? serverSettings?.printerPort ?? 9100;
  const printerType = printerEdits.printerType ?? normalizedServerPrinterType;
  const printerWidth: 48 | 32 =
    printerEdits.printerWidth ?? (serverSettings?.printerWidth === 32 ? 32 : 48);

  // Mutations
  const updateSettingsMutation = useMutation({
    mutationFn: (payload: UpdateSettingsPayload) => settingsService.updateSettings(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['settings'], updated);
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['branding'] });
      setRestaurantEdits({});
      setHoursDraft(null);
      setPrinterEdits({});
      updateSettings({
        name: updated.name,
        isAutoAccept: updated.isAutoAccept,
        isOpen: updated.isOpen,
        currentStatus: updated.currentStatus,
        openingHours: updated.openingHours,
        printerEnabled: updated.printerEnabled,
        printerIp: updated.printerIp ?? '',
      });
      toast('Store settings saved', {
        description: 'Changes were persisted and published to active clients.',
        type: 'success',
      });
    },
    onError: (err: unknown) => {
      toast('Could not save store settings', {
        description: err instanceof Error ? err.message : 'The server rejected the update.',
        type: 'error',
      });
    },
  });

  const reprintMutation = useMutation({
    mutationFn: (orderId: string) => printingService.reprint(orderId),
    onSuccess: () => {
      refetchFailedJobs();
      toast('Reprint queued', {
        description: 'Ticket job re-dispatched to the kitchen printer.',
        type: 'success',
      });
    },
    onError: (err: unknown) => {
      toast('Reprint failed', {
        description: err instanceof Error ? err.message : 'Could not queue reprint.',
        type: 'error',
      });
    },
  });

  const handleSaveRestaurant = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettingsMutation.mutateAsync({
      name: restaurantName.trim() || undefined,
      timezone: timezone.trim(),
      isAutoAccept,
      currentStatus,
      isOpen: currentStatus === 'OPEN' || currentStatus === 'BUSY',
      message: statusMessage.trim(),
    });

    if (canEditBranding) {
      try {
        await brandingService.updateBranding({
          supportPhone: supportPhone.trim() || null,
          supportEmail: supportEmail.trim() || null,
          address: address.trim() || null,
        });
        await refreshBranding();
      } catch {
        // Store settings already saved
      }
    }
  };

  const handleSaveHours = () => {
    updateSettingsMutation.mutate({ openingHours: hours });
  };

  const handleClearHours = () => {
    setHoursDraft([]);
    updateSettingsMutation.mutate({ openingHours: [] });
  };

  const handleToggleDayClosed = (dayName: string) => {
    setHoursDraft(hours.map((h) => (h.day === dayName ? { ...h, isClosed: !h.isClosed } : h)));
  };

  const handleHourChange = (dayName: string, field: 'open' | 'close', value: string) => {
    setHoursDraft(hours.map((h) => (h.day === dayName ? { ...h, [field]: value } : h)));
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) {
      toast('Name required', { description: 'Enter a display name.', type: 'error' });
      return;
    }
    try {
      const updated = await authService.updateProfile({ name: profileName.trim() });
      setProfileNameDraft(null);
      login(
        updated.email,
        updated.name || updated.email,
        updated.role,
        currentUser?.restaurantId ?? null,
      );
      toast('Profile saved', { description: 'Your display name was updated.', type: 'success' });
    } catch (err: unknown) {
      toast('Could not save profile', {
        description: err instanceof Error ? err.message : 'The server rejected the change.',
        type: 'error',
      });
    }
  };

  const handleSaveNotificationPreferences = () => {
    toast('Browser preview only', {
      description:
        'Order sound and email notifications are not wired to a server notification service yet.',
      type: 'warning',
    });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast('Passwords do not match', {
        description: 'New password and confirmation do not match.',
        type: 'error',
      });
      return;
    }
    if (newPassword.length < 12) {
      toast('Password too short', {
        description: 'Use at least 12 characters for operator accounts.',
        type: 'error',
      });
      return;
    }
    setIsChangingPassword(true);
    try {
      const result = await authService.changePassword({
        currentPassword: currPassword,
        newPassword,
      });
      toast('Password changed', {
        description: `Signed out of ${result.sessionsRevoked} other session(s).`,
        type: 'success',
      });
      setCurrPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      toast('Could not change password', {
        description: err instanceof Error ? err.message : 'The current password was rejected.',
        type: 'error',
      });
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleSavePrinter = () => {
    updateSettingsMutation.mutate({
      printerEnabled,
      printerIp: printerIp.trim() || null,
      printerPort: Number(printerPort) || 9100,
      printerType,
      printerWidth,
    });
  };

  const handleTestPrint = async () => {
    if (!printerEnabled) {
      toast('Printer disabled', {
        description: 'Enable printer routing and save configuration before testing.',
        type: 'error',
      });
      return;
    }
    setIsTestingPrinter(true);
    try {
      const result = await printingService.test();
      if (result.ok) {
        toast('Test ticket printed', {
          description: `Printer at ${printerIp || 'configured host'} accepted the diagnostic ticket.`,
          type: 'success',
        });
      } else {
        toast('Test print failed', {
          description: result.error || 'The printer did not respond.',
          type: 'error',
        });
      }
    } catch (err: unknown) {
      toast('Test print failed', {
        description: err instanceof Error ? err.message : 'Could not reach the printing service.',
        type: 'error',
      });
    } finally {
      setIsTestingPrinter(false);
    }
  };

  const tabs: Array<{
    id: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'restaurant', label: 'Restaurant & hours', icon: Store },
    { id: 'profile', label: 'Operator & security', icon: User },
    { id: 'printer', label: 'Kitchen & printer', icon: Printer },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-medium text-[var(--brand-text)]">
            Workspace settings
          </h2>
          <p className="text-xs text-[var(--brand-text-muted)] mt-1">
            Configure restaurant operations, trading hours, operator security, and kitchen printing
          </p>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex overflow-x-auto no-scrollbar gap-1 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-1 shadow-[var(--shadow-card)]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                isActive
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

      {/* TAB 1: RESTAURANT OPERATIONS & OPENING HOURS */}
      {activeTab === 'restaurant' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSaveRestaurant} className="lg:col-span-6 space-y-5">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Restaurant operations &amp; contact</CardTitle>
                  <CardDescription>
                    Controls trading state, store timezone, order routing, and public contact information
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Store display name
                    </label>
                    <input
                      type="text"
                      value={restaurantName}
                      onChange={(e) =>
                        setRestaurantEdits((prev) => ({ ...prev, restaurantName: e.target.value }))
                      }
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Store timezone (IANA)
                    </label>
                    <select
                      value={TIMEZONE_OPTIONS.includes(timezone) ? timezone : 'custom'}
                      onChange={(e) => {
                        if (e.target.value !== 'custom') {
                          setRestaurantEdits((prev) => ({ ...prev, timezone: e.target.value }));
                        }
                      }}
                      className={INPUT_CLASS}
                    >
                      {TIMEZONE_OPTIONS.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                      {!TIMEZONE_OPTIONS.includes(timezone) && (
                        <option value="custom">{timezone}</option>
                      )}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Availability status
                    </label>
                    <select
                      value={currentStatus}
                      onChange={(e) =>
                        setRestaurantEdits((prev) => ({
                          ...prev,
                          currentStatus: e.target.value as
                            | 'OPEN'
                            | 'CLOSED'
                            | 'BUSY'
                            | 'TEMPORARILY_CLOSED',
                        }))
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="OPEN">Open — Accepting orders</option>
                      <option value="BUSY">Busy — Longer prep times</option>
                      <option value="TEMPORARILY_CLOSED">Temporarily paused</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Status message (optional)
                    </label>
                    <input
                      type="text"
                      value={statusMessage}
                      onChange={(e) =>
                        setRestaurantEdits((prev) => ({ ...prev, statusMessage: e.target.value }))
                      }
                      placeholder="e.g. Expect 25 min prep during dinner"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-bg)]/45 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-[var(--brand-text)]">
                      Automatic order acceptance
                    </p>
                    <p className="text-xs text-[var(--brand-text-muted)] mt-1">
                      When enabled, incoming phone and portal orders automatically enter the kitchen queue
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAutoAccept}
                    onClick={() =>
                      setRestaurantEdits((prev) => ({ ...prev, isAutoAccept: !isAutoAccept }))
                    }
                    className={cn(
                      'relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer',
                      isAutoAccept ? 'bg-[var(--brand-primary)]' : 'bg-[var(--brand-border)]',
                    )}
                  >
                    <span
                      className={cn(
                        'pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform',
                        isAutoAccept ? 'translate-x-5' : 'translate-x-0',
                      )}
                    />
                  </button>
                </div>

                <div className="pt-2 border-t border-[var(--brand-border)] space-y-3">
                  <p className="text-xs font-medium text-[var(--brand-text)]">
                    Support &amp; location details
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                        Support Phone
                      </label>
                      <input
                        type="tel"
                        disabled={!canEditBranding}
                        value={supportPhone}
                        onChange={(e) =>
                          setRestaurantEdits((prev) => ({ ...prev, supportPhone: e.target.value }))
                        }
                        placeholder="+61 8 0000 0000"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                        Support Email
                      </label>
                      <input
                        type="email"
                        disabled={!canEditBranding}
                        value={supportEmail}
                        onChange={(e) =>
                          setRestaurantEdits((prev) => ({ ...prev, supportEmail: e.target.value }))
                        }
                        placeholder="support@restaurant.com"
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Street Address
                    </label>
                    <input
                      type="text"
                      disabled={!canEditBranding}
                      value={address}
                      onChange={(e) =>
                        setRestaurantEdits((prev) => ({ ...prev, address: e.target.value }))
                      }
                      placeholder="123 Main Street, City"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" loading={updateSettingsMutation.isPending}>
                    <Save className="h-3.5 w-3.5" />
                    Save Restaurant Settings
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>

          {/* Opening Hours */}
          <div className="lg:col-span-6">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Clock className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" />
                    Weekly trading hours
                  </CardTitle>
                  <CardDescription>
                    {hours.length > 0
                      ? 'Scheduled hours evaluate automatically against your store timezone'
                      : 'No weekly schedule stored — store availability follows your manual status toggle'}
                  </CardDescription>
                </div>
                {hours.length > 0 && (
                  <Button type="button" variant="ghost" size="sm" onClick={handleClearHours}>
                    Use manual toggle only
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                {hours.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-[var(--brand-border)] bg-[var(--brand-bg)]/40 text-center space-y-3">
                    <Sliders className="h-5 w-5 stroke-[1.5] text-[var(--brand-text-muted)] mx-auto" />
                    <div>
                      <p className="text-xs font-medium text-[var(--brand-text)]">
                        Manual open / close mode active
                      </p>
                      <p className="text-xs text-[var(--brand-text-muted)] mt-1 max-w-sm mx-auto">
                        Enable a weekly trading schedule if you want the store and voice agent to
                        open and close automatically by time of day.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setHoursDraft(createDefaultHours())}
                    >
                      Configure weekly schedule
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="divide-y divide-[var(--brand-border)] border border-[var(--brand-border)] rounded-xl overflow-hidden">
                      {hours.map((row) => (
                        <div
                          key={row.day}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-[var(--brand-surface)]"
                        >
                          <div className="flex items-center gap-3 min-w-[140px]">
                            <button
                              type="button"
                              onClick={() => handleToggleDayClosed(row.day)}
                              className={cn(
                                'px-2 py-0.5 rounded-md text-xs font-medium border cursor-pointer transition-colors',
                                row.isClosed
                                  ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]'
                                  : 'bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]',
                              )}
                            >
                              {row.isClosed ? 'Closed' : 'Open'}
                            </button>
                            <span className="text-xs font-medium text-[var(--brand-text)]">
                              {row.day}
                            </span>
                          </div>

                          {!row.isClosed ? (
                            <div className="flex items-center gap-2">
                              <TimePicker
                                value={row.open}
                                onChange={(val) => handleHourChange(row.day, 'open', val)}
                              />
                              <span className="text-xs text-[var(--brand-text-muted)]">to</span>
                              <TimePicker
                                value={row.close}
                                onChange={(val) => handleHourChange(row.day, 'close', val)}
                              />
                            </div>
                          ) : (
                            <span className="text-xs text-[var(--brand-text-muted)]">
                              Not accepting orders
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-end pt-2">
                      <Button
                        type="button"
                        loading={updateSettingsMutation.isPending}
                        onClick={handleSaveHours}
                      >
                        <Save className="h-4 w-4 stroke-[1.5]" />
                        Save trading hours
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: OPERATOR PROFILE & SECURITY */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <User className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" />
                    Operator identity
                  </CardTitle>
                  <CardDescription>
                    Display name and login identifier used for register actions and audit trails
                  </CardDescription>
                </div>
                {profile?.role && (
                  <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-[var(--brand-bg)] border border-[var(--brand-border)] text-[var(--brand-text)] capitalize">
                    {profile.role}
                  </span>
                )}
              </CardHeader>
              <CardContent>
                <form onSubmit={handleUpdateProfile} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                        Display Name
                      </label>
                      <input
                        type="text"
                        value={profileName}
                        onChange={(e) => setProfileNameDraft(e.target.value)}
                        placeholder="Operator name"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                        Login Email
                      </label>
                      <input
                        type="email"
                        value={profileEmail}
                        readOnly
                        disabled
                        className={cn(
                          INPUT_CLASS,
                          'opacity-75 bg-[var(--brand-bg)] cursor-not-allowed',
                        )}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit">
                      <Save className="h-3.5 w-3.5" />
                      Save Profile
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Key className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" />
                    Change password
                  </CardTitle>
                  <CardDescription>
                    Minimum 12 characters. Rotating your password revokes other active sessions.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleChangePassword} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Current Password
                    </label>
                    <input
                      type="password"
                      required
                      value={currPassword}
                      onChange={(e) => setCurrPassword(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                        New Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={12}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="12+ characters"
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                        Confirm New Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={12}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat new password"
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" loading={isChangingPassword}>
                      <Check className="h-3.5 w-3.5" />
                      Update Password
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-5">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Bell className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" />
                    Workstation alerts
                  </CardTitle>
                  <CardDescription>
                    Local alert controls — not yet connected to server notification subscriptions
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-3 rounded-lg bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] text-xs">
                  Alert preferences below apply to this view only until server-side alerts are
                  enabled.
                </div>
                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <span className="text-[var(--brand-text)] font-medium">Order sound chime</span>
                  <input
                    type="checkbox"
                    checked={profileSoundAlerts}
                    onChange={(e) => setProfileSoundAlerts(e.target.checked)}
                    className="h-4 w-4 accent-[var(--brand-primary)]"
                  />
                </label>
                <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                  <span className="text-[var(--brand-text)] font-medium">Daily summary digest</span>
                  <input
                    type="checkbox"
                    checked={emailAlerts}
                    onChange={(e) => setEmailAlerts(e.target.checked)}
                    className="h-4 w-4 accent-[var(--brand-primary)]"
                  />
                </label>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSaveNotificationPreferences}
                  className="w-full"
                >
                  Save Alert Preferences
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 3: KITCHEN & THERMAL PRINTER */}
      {activeTab === 'printer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Printer className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)]" />
                    Kitchen thermal printer
                  </CardTitle>
                  <CardDescription>
                    Direct TCP/IP ESC/POS routing with real printer handshake diagnostics
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-4 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-bg)]/45 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-[var(--brand-text)]">
                      Enable kitchen ticket printing
                    </p>
                    <p className="text-xs text-[var(--brand-text-muted)] mt-1">
                      Automatically dispatch kitchen dockets when accepted orders enter preparation
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={cn(
                        'text-xs font-medium px-2 py-0.5 rounded-md border',
                        printerEnabled
                          ? 'bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]'
                          : 'bg-[var(--brand-surface)] text-[var(--brand-text-muted)] border-[var(--brand-border)]',
                      )}
                    >
                      {printerEnabled ? 'Enabled' : 'Disabled'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={printerEnabled}
                      onClick={() =>
                        setPrinterEdits((prev) => ({ ...prev, printerEnabled: !printerEnabled }))
                      }
                      className={cn(
                        'relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer',
                        printerEnabled ? 'bg-[var(--brand-primary)]' : 'bg-[var(--brand-border)]',
                      )}
                    >
                      <span
                        className={cn(
                          'pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform',
                          printerEnabled ? 'translate-x-5' : 'translate-x-0',
                        )}
                      />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Printer IP Address
                    </label>
                    <input
                      type="text"
                      value={printerIp}
                      onChange={(e) =>
                        setPrinterEdits((prev) => ({ ...prev, printerIp: e.target.value }))
                      }
                      placeholder="192.168.1.200"
                      className={cn(INPUT_CLASS, 'font-mono')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      TCP Port
                    </label>
                    <input
                      type="number"
                      value={printerPort}
                      onChange={(e) =>
                        setPrinterEdits((prev) => ({
                          ...prev,
                          printerPort: Number(e.target.value) || 9100,
                        }))
                      }
                      className={cn(INPUT_CLASS, 'font-mono')}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Printer Protocol
                    </label>
                    <select
                      value={printerType}
                      onChange={(e) =>
                        setPrinterEdits((prev) => ({ ...prev, printerType: e.target.value }))
                      }
                      className={INPUT_CLASS}
                    >
                      {PRINTER_TYPES.map((type) => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Roll Paper Width
                    </label>
                    <select
                      value={printerWidth}
                      onChange={(e) =>
                        setPrinterEdits((prev) => ({
                          ...prev,
                          printerWidth: Number(e.target.value) === 32 ? 32 : 48,
                        }))
                      }
                      className={INPUT_CLASS}
                    >
                      <option value={48}>80mm Roll (48 characters)</option>
                      <option value={32}>58mm Roll (32 characters)</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    loading={isTestingPrinter}
                    onClick={handleTestPrint}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Send Test Ticket
                  </Button>
                  <Button
                    type="button"
                    loading={updateSettingsMutation.isPending}
                    onClick={handleSavePrinter}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Printer Config
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-5">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Failed print queue</CardTitle>
                  <CardDescription>
                    Tickets that exhausted retries can be reprinted manually
                  </CardDescription>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => refetchFailedJobs()}>
                  <RefreshCw className="h-4 w-4 stroke-[1.5]" />
                </Button>
              </CardHeader>
              <CardContent>
                {failedPrintJobs.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--brand-text-muted)]">
                    No failed print jobs in the queue
                  </div>
                ) : (
                  <div className="space-y-3">
                    {failedPrintJobs.map((job) => (
                      <div
                        key={job.id}
                        className="p-3 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[var(--brand-text)] truncate">
                            Order {job.order?.orderNumber || job.orderId}
                            {job.order?.customerName ? ` · ${job.order.customerName}` : ''}
                          </p>
                          <p className="text-xs text-[var(--status-danger)] truncate mt-1">
                            {job.lastError || `Failed after ${job.attempts} attempts`}
                          </p>
                          <p className="text-xs text-[var(--brand-text-muted)] mt-1 tabular-nums">
                            {formatTime(job.createdAt, timezone)}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          loading={reprintMutation.isPending}
                          onClick={() => reprintMutation.mutate(job.orderId)}
                        >
                          Reprint
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

    </div>
  );
}
