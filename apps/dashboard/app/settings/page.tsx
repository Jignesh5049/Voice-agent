'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Save,
  Printer,
  Clock,
  Sliders,
  User,
  Key,
  Bell,
  Palette,
  RotateCcw,
  Eye,
  Upload,
  Trash2,
  RefreshCw,
  AlertTriangle,
  Globe,
  Check,
  Store,
} from 'lucide-react';
import { settingsService, type UpdateSettingsPayload } from '@/services/settings';
import { printingService } from '@/services/printing';
import { authService } from '@/services/auth';
import { brandingService } from '@/services/branding';
import { useBranding } from '@/components/BrandingProvider';
import { BrandLogo } from '@/components/BrandLogo';
import { TimePicker } from '@/components/TimePicker';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useStore } from '@/lib/store';
import {
  ALLOWED_FONTS,
  BrandingConfig,
  DEFAULT_BRANDING,
  FONT_OPTIONS,
  getContrastText,
  isValidHex,
  slugifyBrand,
} from '@/lib/branding';
import { cn, DEFAULT_TIMEZONE, formatTime } from '@/lib/utils';
import { toast } from '@/hooks/use-toast';
import type { OpeningHour } from '@/types';

type SettingsTab = 'branding' | 'restaurant' | 'profile' | 'printer';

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

type ColorFieldKey =
  | 'primaryDarkColor'
  | 'primaryColor'
  | 'secondaryColor'
  | 'accentColor'
  | 'backgroundColor'
  | 'surfaceColor'
  | 'textPrimaryColor'
  | 'textSecondaryColor'
  | 'borderColor';

const COLOR_FIELDS: Array<{ key: ColorFieldKey; label: string; role: string }> = [
  { key: 'primaryDarkColor', label: 'Deep Primary', role: 'Sidebar & selected emphasis' },
  { key: 'primaryColor', label: 'Primary Brand', role: 'Primary buttons & active items' },
  { key: 'secondaryColor', label: 'Secondary', role: 'Supporting highlights & badges' },
  { key: 'accentColor', label: 'Accent', role: 'Metrics & selective callouts' },
  { key: 'backgroundColor', label: 'Canvas Background', role: 'Main workspace backdrop' },
  { key: 'surfaceColor', label: 'Elevated Surface', role: 'Cards, drawers, and modals' },
  { key: 'textPrimaryColor', label: 'Primary Typography', role: 'Headings and body copy' },
  { key: 'textSecondaryColor', label: 'Secondary Typography', role: 'Descriptions & metadata' },
  { key: 'borderColor', label: 'Soft Border', role: 'Card outlines and dividers' },
];

const INPUT_CLASS =
  'w-full px-3 py-2 text-xs bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-lg text-[var(--brand-text)] placeholder:text-[var(--brand-text-muted)]/70 focus:border-[var(--brand-primary)] outline-none transition-colors';

interface ImageAssetFieldProps {
  label: string;
  helper: string;
  value: string | null;
  disabled?: boolean;
  onChange: (next: string | null) => void;
  previewDark?: boolean;
}

function ImageAssetField({
  label,
  helper,
  value,
  disabled,
  onChange,
  previewDark = false,
}: ImageAssetFieldProps) {
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 450 * 1024) {
      toast('Image too large', {
        description: 'Choose an image smaller than 450 KB or paste a hosted URL instead.',
        type: 'error',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="p-3.5 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-bg)]/45 space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[var(--brand-text)]">{label}</p>
          <p className="text-[11px] text-[var(--brand-text-muted)] mt-0.5">{helper}</p>
        </div>
        {value && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(null)}
            className="text-[11px] font-medium text-[var(--status-danger)] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="h-3 w-3" />
            Clear
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        <div
          className={cn(
            'h-12 w-12 rounded-lg border flex items-center justify-center shrink-0 overflow-hidden',
            previewDark
              ? 'bg-[var(--brand-primary-dark)] border-[var(--brand-primary-dark)]'
              : 'bg-[var(--brand-surface)] border-[var(--brand-border)]',
          )}
        >
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt={label} className="h-full w-full object-contain p-1" />
          ) : (
            <span className="text-[10px] font-medium text-[var(--brand-text-muted)]">None</span>
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            disabled={disabled}
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value.trim() ? e.target.value : null)}
            placeholder="https://... or upload an image"
            className={cn(INPUT_CLASS, 'flex-1')}
          />
          <label
            className={cn(
              'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-surface)] text-xs font-medium text-[var(--brand-text)] hover:bg-[var(--brand-bg)] transition-colors shrink-0',
              disabled ? 'opacity-50 pointer-events-none' : 'cursor-pointer',
            )}
          >
            <Upload className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
            Upload
            <input
              type="file"
              accept="image/png,image/jpeg,image/svg+xml,image/webp,image/x-icon"
              disabled={disabled}
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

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
  const { savedBranding, isPreviewActive, setPreviewBranding, refreshBranding } = useBranding();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<SettingsTab>('branding');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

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

  useEffect(() => {
    return () => {
      setPreviewBranding(null);
    };
  }, [setPreviewBranding]);

  // White-label branding edit overlay over savedBranding
  const [brandingEdits, setBrandingEdits] = useState<Partial<BrandingConfig> | null>(null);
  const brandingDirty = brandingEdits !== null;
  const draft = useMemo<BrandingConfig>(
    () => ({ ...savedBranding, ...brandingEdits }),
    [savedBranding, brandingEdits],
  );

  const applyDraftPatch = (patch: Partial<BrandingConfig>) => {
    setBrandingEdits((prev) => {
      const mergedEdits = { ...prev, ...patch };
      if (isPreviewActive) {
        setPreviewBranding({ ...savedBranding, ...mergedEdits });
      }
      return mergedEdits;
    });
  };

  const updateDraft = <K extends keyof BrandingConfig>(key: K, val: BrandingConfig[K]) => {
    applyDraftPatch({ [key]: val } as Partial<BrandingConfig>);
  };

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

  const saveBrandingMutation = useMutation({
    mutationFn: (config: BrandingConfig) =>
      brandingService.updateBranding({
        slug: config.slug,
        businessName: config.businessName.trim(),
        tagline: config.tagline?.trim() || null,
        appTitle: config.appTitle.trim() || config.businessName.trim(),
        logoUrl: config.logoUrl || null,
        logoLightUrl: config.logoLightUrl || null,
        logoDarkUrl: config.logoDarkUrl || null,
        faviconUrl: config.faviconUrl || null,
        primaryColor: config.primaryColor,
        primaryDarkColor: config.primaryDarkColor,
        secondaryColor: config.secondaryColor,
        accentColor: config.accentColor,
        backgroundColor: config.backgroundColor,
        surfaceColor: config.surfaceColor,
        textPrimaryColor: config.textPrimaryColor,
        textSecondaryColor: config.textSecondaryColor,
        borderColor: config.borderColor,
        fontHeading: config.fontHeading,
        fontBody: config.fontBody,
        loginHeadline: config.loginHeadline?.trim() || null,
        loginSubtitle: config.loginSubtitle?.trim() || null,
        loginBannerUrl: config.loginBannerUrl || null,
        dashboardWelcome: config.dashboardWelcome?.trim() || null,
        footerText: config.footerText?.trim() || null,
        supportEmail: config.supportEmail?.trim() || null,
        supportPhone: config.supportPhone?.trim() || null,
        address: config.address?.trim() || null,
        customDomain: config.customDomain?.trim() || null,
      }),
    onSuccess: async () => {
      setBrandingEdits(null);
      setPreviewBranding(null);
      await refreshBranding();
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      toast('Branding published', {
        description: 'Your white-label visual identity is live across the platform.',
        type: 'success',
      });
    },
    onError: (err: unknown) => {
      toast('Could not save branding', {
        description: err instanceof Error ? err.message : 'Check hex colors and field values.',
        type: 'error',
      });
    },
  });

  const resetBrandingMutation = useMutation({
    mutationFn: () => brandingService.resetBranding(),
    onSuccess: async () => {
      setConfirmResetOpen(false);
      setBrandingEdits(null);
      setPreviewBranding(null);
      await refreshBranding();
      toast('Branding reset to defaults', {
        description: 'Burgundy & Champagne theme defaults have been restored.',
        type: 'success',
      });
    },
    onError: (err: unknown) => {
      setConfirmResetOpen(false);
      toast('Reset failed', {
        description: err instanceof Error ? err.message : 'Unable to reset tenant branding.',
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

  const invalidColors = useMemo(
    () => COLOR_FIELDS.filter((f) => !isValidHex(draft[f.key])),
    [draft],
  );

  const handleSaveBranding = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditBranding) {
      toast('Administrator required', {
        description: 'Only admin or owner accounts can update tenant branding.',
        type: 'error',
      });
      return;
    }
    if (!draft.businessName.trim()) {
      toast('Business name required', {
        description: 'Enter your restaurant or organization name.',
        type: 'error',
      });
      return;
    }
    if (invalidColors.length > 0) {
      toast('Invalid hex color', {
        description: `Fix ${invalidColors.map((c) => c.label).join(', ')} using 6-digit #RRGGBB format.`,
        type: 'error',
      });
      return;
    }
    saveBrandingMutation.mutate(draft);
  };

  const handleLoadDefaultPalette = () => {
    applyDraftPatch({
      primaryColor: DEFAULT_BRANDING.primaryColor,
      primaryDarkColor: DEFAULT_BRANDING.primaryDarkColor,
      secondaryColor: DEFAULT_BRANDING.secondaryColor,
      accentColor: DEFAULT_BRANDING.accentColor,
      backgroundColor: DEFAULT_BRANDING.backgroundColor,
      surfaceColor: DEFAULT_BRANDING.surfaceColor,
      textPrimaryColor: DEFAULT_BRANDING.textPrimaryColor,
      textSecondaryColor: DEFAULT_BRANDING.textSecondaryColor,
      borderColor: DEFAULT_BRANDING.borderColor,
    });
  };

  const handleToggleLivePreview = () => {
    if (isPreviewActive) {
      setPreviewBranding(null);
    } else {
      setPreviewBranding(draft);
      toast('Live preview enabled', {
        description: 'Theme changes apply across the sidebar and workspace until discarded or saved.',
        type: 'info',
      });
    }
  };

  const handleDiscardPreview = () => {
    setPreviewBranding(null);
    setBrandingEdits(null);
  };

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
    { id: 'branding', label: 'White-Label & Brand', icon: Palette },
    { id: 'restaurant', label: 'Restaurant & Hours', icon: Store },
    { id: 'profile', label: 'Operator & Security', icon: User },
    { id: 'printer', label: 'Kitchen & Printer', icon: Printer },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-semibold tracking-tight text-[var(--brand-text)]">
            Workspace Settings
          </h2>
          <p className="text-xs text-[var(--brand-text-muted)] mt-0.5">
            Configure tenant white-label identity, trading hours, operator security, and kitchen printing.
          </p>
        </div>

        {isPreviewActive && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] text-xs font-medium">
            <Eye className="h-3.5 w-3.5" />
            Live theme preview active
            <button
              type="button"
              onClick={handleDiscardPreview}
              className="underline font-semibold ml-1 cursor-pointer"
            >
              Discard
            </button>
          </div>
        )}
      </div>

      {/* Tab Navigation */}
      <div className="flex overflow-x-auto no-scrollbar gap-1.5 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-1 shadow-[var(--shadow-card)]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                isActive
                  ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
                  : 'text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-bg)]',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: WHITE-LABEL & BRAND STUDIO */}
      {activeTab === 'branding' && (
        <form
          onSubmit={handleSaveBranding}
          className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
        >
          <div className="xl:col-span-8 space-y-5">
            {!canEditBranding && (
              <div className="p-3.5 rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] text-xs flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Read-only access: signed-in role is <strong>{effectiveRole}</strong>. Only Admin
                  or Owner accounts can publish white-label changes.
                </span>
              </div>
            )}

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Brand Identity &amp; Tenant Routing</CardTitle>
                  <CardDescription>
                    Controls displayed name, window title, tenant slug, and optional custom
                    hostname.
                  </CardDescription>
                </div>
                <span className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-[var(--brand-bg)] border border-[var(--brand-border)] text-[var(--brand-text-muted)]">
                  ?tenant={draft.slug || 'default'}
                </span>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                    Restaurant / Business Name
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canEditBranding}
                    value={draft.businessName}
                    onChange={(e) => updateDraft('businessName', e.target.value)}
                    placeholder="e.g. Harbor Kitchen"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                    Tagline
                  </label>
                  <input
                    type="text"
                    disabled={!canEditBranding}
                    value={draft.tagline || ''}
                    onChange={(e) => updateDraft('tagline', e.target.value)}
                    placeholder="e.g. Hospitality Operations"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                    Browser / App Title
                  </label>
                  <input
                    type="text"
                    disabled={!canEditBranding}
                    value={draft.appTitle || ''}
                    onChange={(e) => updateDraft('appTitle', e.target.value)}
                    placeholder="Shown in browser tabs"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-[var(--brand-text)]">
                      Tenant Slug
                    </label>
                    <button
                      type="button"
                      disabled={!canEditBranding}
                      onClick={() => updateDraft('slug', slugifyBrand(draft.businessName))}
                      className="text-[11px] font-medium text-[var(--brand-primary)] hover:underline cursor-pointer disabled:opacity-50"
                    >
                      Generate from name
                    </button>
                  </div>
                  <input
                    type="text"
                    disabled={!canEditBranding}
                    value={draft.slug}
                    onChange={(e) =>
                      updateDraft('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
                    }
                    placeholder="default"
                    className={cn(INPUT_CLASS, 'font-mono')}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                    Custom Domain (optional)
                  </label>
                  <div className="relative">
                    <Globe className="h-3.5 w-3.5 text-[var(--brand-text-muted)] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      disabled={!canEditBranding}
                      value={draft.customDomain || ''}
                      onChange={(e) => updateDraft('customDomain', e.target.value || null)}
                      placeholder="orders.example.com"
                      className={cn(INPUT_CLASS, 'pl-8')}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                    Footer Notice
                  </label>
                  <input
                    type="text"
                    disabled={!canEditBranding}
                    value={draft.footerText || ''}
                    onChange={(e) => updateDraft('footerText', e.target.value)}
                    placeholder="Footer text shown on receipts & public pages"
                    className={INPUT_CLASS}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Logos, Favicon &amp; Login Visual</CardTitle>
                  <CardDescription>
                    Upload PNG, SVG, JPG, or WebP assets (max 450 KB) or reference a hosted URL.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <ImageAssetField
                  label="Primary Logo"
                  helper="Fallback mark used when light or dark variation is not set."
                  value={draft.logoUrl}
                  disabled={!canEditBranding}
                  onChange={(val) => updateDraft('logoUrl', val)}
                />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <ImageAssetField
                    label="Light Surface Logo"
                    helper="Displayed on light login card & mobile header."
                    value={draft.logoLightUrl}
                    disabled={!canEditBranding}
                    onChange={(val) => updateDraft('logoLightUrl', val)}
                  />
                  <ImageAssetField
                    label="Dark Sidebar Logo"
                    helper="Displayed inside the Deep Primary sidebar."
                    value={draft.logoDarkUrl}
                    disabled={!canEditBranding}
                    onChange={(val) => updateDraft('logoDarkUrl', val)}
                    previewDark
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <ImageAssetField
                    label="Custom Favicon"
                    helper="Replaces browser tab icon for this tenant."
                    value={draft.faviconUrl}
                    disabled={!canEditBranding}
                    onChange={(val) => updateDraft('faviconUrl', val)}
                  />
                  <ImageAssetField
                    label="Login Banner Image"
                    helper="Optional image displayed inside the login spotlight panel."
                    value={draft.loginBannerUrl}
                    disabled={!canEditBranding}
                    onChange={(val) => updateDraft('loginBannerUrl', val)}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Theme Palette &amp; Typography</CardTitle>
                  <CardDescription>
                    Centralized CSS design tokens applied across every component and public route.
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!canEditBranding}
                  onClick={handleLoadDefaultPalette}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Burgundy &amp; Champagne
                </Button>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {COLOR_FIELDS.map((field) => {
                    const hexValue = draft[field.key];
                    const valid = isValidHex(hexValue);
                    return (
                      <div
                        key={field.key}
                        className={cn(
                          'p-3 rounded-xl border bg-[var(--brand-bg)]/40 space-y-2',
                          valid ? 'border-[var(--brand-border)]' : 'border-[var(--status-danger)]',
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--brand-text)]">
                            {field.label}
                          </span>
                          <span className="text-[10px] text-[var(--brand-text-muted)]">
                            {field.role}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            disabled={!canEditBranding}
                            value={valid ? hexValue : DEFAULT_BRANDING[field.key]}
                            onChange={(e) => updateDraft(field.key, e.target.value.toUpperCase())}
                            aria-label={field.label}
                            className="h-8 w-10 rounded-md border border-[var(--brand-border)] bg-transparent cursor-pointer shrink-0"
                          />
                          <input
                            type="text"
                            disabled={!canEditBranding}
                            value={hexValue}
                            onChange={(e) => updateDraft(field.key, e.target.value.toUpperCase())}
                            maxLength={7}
                            className={cn(INPUT_CLASS, 'font-mono uppercase')}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--brand-border)]">
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Heading Typeface
                    </label>
                    <select
                      disabled={!canEditBranding}
                      value={draft.fontHeading}
                      onChange={(e) =>
                        updateDraft(
                          'fontHeading',
                          ALLOWED_FONTS.includes(
                            e.target.value as BrandingConfig['fontHeading'],
                          )
                            ? (e.target.value as BrandingConfig['fontHeading'])
                            : 'Plus Jakarta Sans',
                        )
                      }
                      className={INPUT_CLASS}
                    >
                      {FONT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Body &amp; UI Typeface
                    </label>
                    <select
                      disabled={!canEditBranding}
                      value={draft.fontBody}
                      onChange={(e) =>
                        updateDraft(
                          'fontBody',
                          ALLOWED_FONTS.includes(e.target.value as BrandingConfig['fontBody'])
                            ? (e.target.value as BrandingConfig['fontBody'])
                            : 'Inter',
                        )
                      }
                      className={INPUT_CLASS}
                    >
                      {FONT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.category})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Login &amp; Workspace Copy</CardTitle>
                  <CardDescription>
                    Customize welcome text shown to staff on the login screen and overview header.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                    Login Headline
                  </label>
                  <input
                    type="text"
                    disabled={!canEditBranding}
                    value={draft.loginHeadline || ''}
                    onChange={(e) => updateDraft('loginHeadline', e.target.value)}
                    placeholder="Sign in to your workspace"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                    Login Subtitle
                  </label>
                  <textarea
                    rows={2}
                    disabled={!canEditBranding}
                    value={draft.loginSubtitle || ''}
                    onChange={(e) => updateDraft('loginSubtitle', e.target.value)}
                    className={cn(INPUT_CLASS, 'resize-none')}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                    Dashboard Overview Subtitle
                  </label>
                  <input
                    type="text"
                    disabled={!canEditBranding}
                    value={draft.dashboardWelcome || ''}
                    onChange={(e) => updateDraft('dashboardWelcome', e.target.value)}
                    placeholder="Live operational overview and today's service metrics."
                    className={INPUT_CLASS}
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right sticky preview + actions */}
          <div className="xl:col-span-4 space-y-4 xl:sticky xl:top-6">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Live Theme Specimen</CardTitle>
                  <CardDescription>Preview how your tokens pair across surfaces.</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div
                  className="rounded-xl border overflow-hidden"
                  style={{
                    backgroundColor: draft.backgroundColor,
                    borderColor: draft.borderColor,
                    color: draft.textPrimaryColor,
                  }}
                >
                  <div className="grid grid-cols-12 min-h-[172px]">
                    <div
                      className="col-span-4 p-3 flex flex-col justify-between"
                      style={{
                        backgroundColor: draft.primaryDarkColor,
                        color: getContrastText(draft.primaryDarkColor),
                      }}
                    >
                      <div className="flex items-center gap-2">
                        <BrandLogo variant="dark" size="sm" showWordmark={false} />
                        <span className="text-[11px] font-semibold truncate">
                          {draft.businessName || 'Restaurant'}
                        </span>
                      </div>
                      <div className="space-y-1.5 text-[10px]">
                        <div
                          className="px-2 py-1 rounded-md font-medium"
                          style={{
                            backgroundColor: draft.primaryColor,
                            color: getContrastText(draft.primaryColor),
                          }}
                        >
                          Dashboard
                        </div>
                        <div className="px-2 py-1 opacity-75">Live Orders</div>
                        <div className="px-2 py-1 opacity-75">Menu</div>
                      </div>
                    </div>

                    <div className="col-span-8 p-3.5 space-y-2.5">
                      <div
                        className="p-2.5 rounded-lg border"
                        style={{
                          backgroundColor: draft.surfaceColor,
                          borderColor: draft.borderColor,
                        }}
                      >
                        <p
                          className="text-[11px] font-semibold"
                          style={{ color: draft.textPrimaryColor }}
                        >
                          Service Revenue
                        </p>
                        <p className="text-base font-bold mt-0.5 tabular-nums">$4,280.00</p>
                        <p
                          className="text-[10px]"
                          style={{ color: draft.textSecondaryColor }}
                        >
                          {draft.dashboardWelcome || "Today's live performance"}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className="px-2.5 py-1 rounded-md text-[10px] font-semibold"
                          style={{
                            backgroundColor: draft.primaryColor,
                            color: getContrastText(draft.primaryColor),
                          }}
                        >
                          Primary Action
                        </span>
                        <span
                          className="px-2.5 py-1 rounded-md text-[10px] font-semibold"
                          style={{
                            backgroundColor: draft.secondaryColor,
                            color: getContrastText(draft.secondaryColor),
                          }}
                        >
                          Champagne Tag
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <Button
                    type="submit"
                    loading={saveBrandingMutation.isPending}
                    disabled={!canEditBranding || invalidColors.length > 0}
                    className="w-full"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Branding
                  </Button>

                  <Button
                    type="button"
                    variant={isPreviewActive ? 'secondary' : 'outline'}
                    onClick={handleToggleLivePreview}
                    className="w-full"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {isPreviewActive ? 'Exit Live Preview' : 'Preview Across App'}
                  </Button>

                  {brandingDirty && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={handleDiscardPreview}
                      className="w-full"
                    >
                      Discard Unsaved Changes
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    disabled={!canEditBranding || resetBrandingMutation.isPending}
                    onClick={() => setConfirmResetOpen(true)}
                    className="w-full text-[var(--status-danger)] border-[var(--status-danger-border)] hover:bg-[var(--status-danger-bg)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset to Default Theme
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </form>
      )}

      {/* TAB 2: RESTAURANT OPERATIONS & OPENING HOURS */}
      {activeTab === 'restaurant' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSaveRestaurant} className="lg:col-span-6 space-y-5">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Restaurant Operations &amp; Contact</CardTitle>
                  <CardDescription>
                    Controls trading state, store timezone, order routing, and public contact
                    information.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Store Display Name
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
                      Store Timezone (IANA)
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Availability Status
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
                      <option value="OPEN">Open — Accepting Orders</option>
                      <option value="BUSY">Busy — Longer Prep Times</option>
                      <option value="TEMPORARILY_CLOSED">Temporarily Paused</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--brand-text)] mb-1">
                      Status Message (optional)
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

                <div className="p-3.5 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-bg)]/45 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[var(--brand-text)]">
                      Automatic Order Acceptance
                    </p>
                    <p className="text-[11px] text-[var(--brand-text-muted)] mt-0.5">
                      When enabled, incoming phone and portal orders automatically enter the
                      kitchen queue.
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
                  <p className="text-xs font-semibold text-[var(--brand-text)]">
                    Support &amp; Location Details
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
                    <Clock className="h-4 w-4 text-[var(--brand-primary)]" />
                    Weekly Trading Hours
                  </CardTitle>
                  <CardDescription>
                    {hours.length > 0
                      ? 'Scheduled hours evaluate automatically against your store timezone.'
                      : 'No weekly schedule stored — store availability follows your manual status toggle.'}
                  </CardDescription>
                </div>
                {hours.length > 0 && (
                  <Button type="button" variant="ghost" size="sm" onClick={handleClearHours}>
                    Use Manual Toggle Only
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                {hours.length === 0 ? (
                  <div className="p-6 rounded-xl border border-dashed border-[var(--brand-border)] bg-[var(--brand-bg)]/40 text-center space-y-3">
                    <Sliders className="h-6 w-6 text-[var(--brand-primary)] mx-auto" />
                    <div>
                      <p className="text-xs font-semibold text-[var(--brand-text)]">
                        Manual Open / Close Mode Active
                      </p>
                      <p className="text-[11px] text-[var(--brand-text-muted)] mt-1 max-w-sm mx-auto">
                        Enable a weekly trading schedule if you want the store and voice agent to
                        open and close automatically by time of day.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setHoursDraft(createDefaultHours())}
                    >
                      Configure Weekly Schedule
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="divide-y divide-[var(--brand-border)] border border-[var(--brand-border)] rounded-xl overflow-hidden">
                      {hours.map((row) => (
                        <div
                          key={row.day}
                          className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-[var(--brand-surface)]"
                        >
                          <div className="flex items-center gap-3 min-w-[140px]">
                            <button
                              type="button"
                              onClick={() => handleToggleDayClosed(row.day)}
                              className={cn(
                                'px-2 py-0.5 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors',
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
                              <span className="text-[11px] text-[var(--brand-text-muted)]">to</span>
                              <TimePicker
                                value={row.close}
                                onChange={(val) => handleHourChange(row.day, 'close', val)}
                              />
                            </div>
                          ) : (
                            <span className="text-[11px] text-[var(--brand-text-muted)]">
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
                        <Save className="h-3.5 w-3.5" />
                        Save Trading Hours
                      </Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 3: OPERATOR PROFILE & SECURITY */}
      {activeTab === 'profile' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-5">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <User className="h-4 w-4 text-[var(--brand-primary)]" />
                    Operator Identity
                  </CardTitle>
                  <CardDescription>
                    Display name and login identifier used for register actions and audit trails.
                  </CardDescription>
                </div>
                {profile?.role && (
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--brand-bg)] border border-[var(--brand-border)] text-[var(--brand-text)] capitalize">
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
                    <Key className="h-4 w-4 text-[var(--brand-primary)]" />
                    Change Password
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
                    <Bell className="h-4 w-4 text-[var(--brand-primary)]" />
                    Workstation Alerts
                  </CardTitle>
                  <CardDescription>
                    Local alert controls — not yet connected to server notification subscriptions.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-3 rounded-lg bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] text-[11px]">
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

      {/* TAB 4: KITCHEN & THERMAL PRINTER */}
      {activeTab === 'printer' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Printer className="h-4 w-4 text-[var(--brand-primary)]" />
                    Kitchen Thermal Printer
                  </CardTitle>
                  <CardDescription>
                    Direct TCP/IP ESC/POS routing with real printer handshake diagnostics.
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-3.5 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-bg)]/45 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[var(--brand-text)]">
                      Enable Kitchen Ticket Printing
                    </p>
                    <p className="text-[11px] text-[var(--brand-text-muted)] mt-0.5">
                      Automatically dispatch kitchen dockets when accepted orders enter
                      preparation.
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className={cn(
                        'text-[11px] font-semibold px-2 py-0.5 rounded-full border',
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
                  <CardTitle>Failed Print Queue</CardTitle>
                  <CardDescription>
                    Tickets that exhausted retries can be reprinted manually.
                  </CardDescription>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => refetchFailedJobs()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </CardHeader>
              <CardContent>
                {failedPrintJobs.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--brand-text-muted)]">
                    No failed print jobs in the queue.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {failedPrintJobs.map((job) => (
                      <div
                        key={job.id}
                        className="p-3 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--brand-text)] truncate">
                            Order {job.order?.orderNumber || job.orderId}
                            {job.order?.customerName ? ` · ${job.order.customerName}` : ''}
                          </p>
                          <p className="text-[11px] text-[var(--status-danger)] truncate mt-0.5">
                            {job.lastError || `Failed after ${job.attempts} attempts`}
                          </p>
                          <p className="text-[10px] text-[var(--brand-text-muted)] mt-0.5">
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

      <ConfirmDialog
        isOpen={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        onConfirm={() => resetBrandingMutation.mutate()}
        isLoading={resetBrandingMutation.isPending}
        title="Reset white-label theme?"
        description="This clears custom colors, logos, custom domain, and typography and restores the Burgundy & Champagne platform defaults."
        confirmText="Reset Theme"
        isDanger
      />
    </div>
  );
}
