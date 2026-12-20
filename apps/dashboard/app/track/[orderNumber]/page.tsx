'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Lock, Download, AlertCircle, FileText, ArrowLeft, Receipt } from 'lucide-react';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Timeline } from '@/components/ui/Timeline';
import { Button } from '@/components/ui/Button';
import { useBranding } from '@/components/BrandingProvider';
import { BrandLogo } from '@/components/BrandLogo';
import { orderService } from '@/services/orders';
import { ApiError } from '@/lib/api-client';
import { DEFAULT_TIMEZONE, formatPrice, formatTime, formatDate } from '@/lib/utils';
import type { Order } from '@/types';

interface TrackEvent {
  type?: string;
  newValue?: string;
  createdAt: string;
}

interface TrackResult {
  order: Order;
  events: TrackEvent[];
  canDownloadReceipt: boolean;
}

function getTimelineEvents(order: Order, events: TrackEvent[], timeZone: string) {
  if (events.length > 0) {
    return events.map((evt) => ({
      title: String(evt.type || '').replace(/_/g, ' '),
      description: evt.newValue ? `Status: ${evt.newValue}` : 'Order updated.',
      isCompleted: true,
      isActive: false,
      time: formatTime(evt.createdAt, timeZone),
    }));
  }

  const isReceived = true;
  const isInKitchen = order.status !== 'Received';
  const isReady = order.status === 'Ready' || order.status === 'Completed';
  const isCompleted = order.status === 'Completed';
  const isCancelled = order.status === 'Cancelled';

  if (isCancelled) {
    return [
      { title: 'Received', description: 'Order logged', isCompleted: true, isActive: false },
      {
        title: 'Cancelled',
        description: 'This order was cancelled',
        isCompleted: false,
        isActive: true,
        time: formatTime(order.updatedAt, timeZone),
      },
    ];
  }

  return [
    {
      title: 'Received',
      description: 'Your order has been received',
      isCompleted: isReceived,
      isActive: order.status === 'Received',
      time: formatTime(order.createdAt, timeZone),
    },
    {
      title: 'In kitchen',
      description: 'The kitchen is preparing your order',
      isCompleted: isInKitchen,
      isActive: order.status === 'In Kitchen',
      time: isInKitchen ? formatTime(order.updatedAt, timeZone) : undefined,
    },
    {
      title: 'Ready',
      description: 'Your order is ready for collection',
      isCompleted: isReady,
      isActive: order.status === 'Ready',
      time: isReady && order.status !== 'In Kitchen' ? formatTime(order.updatedAt, timeZone) : undefined,
    },
    {
      title: 'Completed',
      description: 'Order completed',
      isCompleted: isCompleted,
      isActive: order.status === 'Completed',
      time: isCompleted ? formatTime(order.updatedAt, timeZone) : undefined,
    },
  ];
}

function downloadReceipt(order: Order, businessName: string, timeZone: string) {
  const brandHeader = (businessName || 'Restaurant').trim().toUpperCase();
  const lines: string[] = [];
  lines.push(`*** ${brandHeader} ***`);
  lines.push(`Order ${order.orderNumber}`);
  lines.push(`${formatDate(order.createdAt, timeZone)} ${formatTime(order.createdAt, timeZone)}`);
  lines.push('-'.repeat(34));
  for (const item of order.items) {
    lines.push(`${item.quantity} x ${item.name}`.padEnd(24) + formatPrice(item.price * item.quantity));
    for (const mod of item.selectedModifiers || []) {
      lines.push(`   + ${mod.optionName}`);
    }
  }
  lines.push('-'.repeat(34));
  lines.push('Subtotal'.padEnd(24) + formatPrice(order.subtotal));
  lines.push('Tax'.padEnd(24) + formatPrice(order.tax));
  lines.push('TOTAL'.padEnd(24) + formatPrice(order.total));
  lines.push('');
  lines.push(`Thank you for ordering from ${businessName || 'us'}.`);

  const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${order.orderNumber}-receipt.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function TrackOrderPage() {
  const params = useParams<{ orderNumber: string }>();
  const orderNumber = decodeURIComponent(params.orderNumber || '');
  const { branding } = useBranding();
  const timeZone = branding.timezone || DEFAULT_TIMEZONE;

  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackResult | null>(null);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const data = await orderService.trackOrder(orderNumber, phone.trim());
      setResult(data);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Something went wrong. Please try again.';
      setError(message || 'We could not verify that order. Check your order number and phone number.');
    } finally {
      setLoading(false);
    }
  };

  if (!result) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-[var(--brand-bg)] text-[var(--brand-text)] p-6">
        <div className="w-full max-w-sm bg-[var(--brand-surface)] rounded-2xl border border-[var(--brand-border)] shadow-[var(--shadow-elevated)] p-6">
          <div className="flex flex-col items-center text-center mb-6">
            <BrandLogo variant="light" size="md" showWordmark className="justify-center" />
            <div className="h-10 w-10 rounded-lg bg-[var(--brand-bg)] border border-[var(--brand-border)] text-[var(--brand-text-muted)] flex items-center justify-center mt-5 mb-3">
              <Lock className="h-4 w-4 stroke-[1.5]" />
            </div>
            <h1 className="font-heading text-lg font-medium text-[var(--brand-text)] font-mono tabular-nums">
              Order {orderNumber}
            </h1>
            <p className="text-xs text-[var(--brand-text-muted)] mt-1">
              Enter the phone number used for this order to view live updates
            </p>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label htmlFor="track-phone" className="block text-xs font-medium text-[var(--brand-text)] mb-2">
                Phone number
              </label>
              <input
                id="track-phone"
                type="tel"
                autoFocus
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="04XX XXX XXX"
                className="w-full h-10 px-3 bg-[var(--brand-bg)]/50 border border-[var(--brand-border)] rounded-lg text-sm text-[var(--brand-text)] placeholder:text-[var(--brand-text-muted)]/70 focus:bg-[var(--brand-surface)] focus:border-[var(--brand-primary)] outline-none transition-colors"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 text-xs text-[var(--status-danger)] bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] rounded-lg p-3">
                <AlertCircle className="h-4 w-4 stroke-[1.5] shrink-0 mt-0.5" />
                <p>{error}</p>
              </div>
            )}

            <Button type="submit" size="lg" loading={loading} disabled={!phone.trim()} className="w-full">
              <Lock className="h-4 w-4 stroke-[1.5]" />
              {loading ? 'Verifying…' : 'Unlock order'}
            </Button>
          </form>

          <div className="mt-5 pt-4 border-t border-[var(--brand-border)] text-center">
            <Link
              href="/track"
              className="inline-flex items-center gap-2 text-xs font-medium text-[var(--brand-text-muted)] hover:text-[var(--brand-primary)] transition-colors"
            >
              <ArrowLeft className="h-4 w-4 stroke-[1.5]" />
              Look up a different order
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { order, events, canDownloadReceipt } = result;

  return (
    <div className="min-h-screen w-full bg-[var(--brand-bg)] text-[var(--brand-text)] p-4 sm:p-6 flex flex-col items-center">
      <div className="w-full max-w-lg space-y-4">
        <div className="flex items-center justify-between px-1">
          <BrandLogo variant="light" size="sm" showWordmark />
          <Link
            href="/track"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-text-muted)] hover:text-[var(--brand-primary)] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Track another
          </Link>
        </div>

        <div className="bg-[var(--brand-surface)] rounded-xl border border-[var(--brand-border)] shadow-[var(--shadow-card)] p-6">
          <div className="flex items-center justify-between gap-3 mb-1">
            <div className="flex items-center gap-2 min-w-0">
              <Receipt className="h-4 w-4 stroke-[1.5] text-[var(--brand-text-muted)] shrink-0" />
              <h1 className="font-heading text-base font-medium text-[var(--brand-text)] font-mono tabular-nums truncate">
                Order {order.orderNumber}
              </h1>
            </div>
            <StatusBadge status={order.status} />
          </div>
          <p className="text-xs text-[var(--brand-text-muted)] tabular-nums">
            {formatDate(order.createdAt, timeZone)} at {formatTime(order.createdAt, timeZone)}
          </p>
        </div>

        <div className="bg-[var(--brand-surface)] rounded-xl border border-[var(--brand-border)] shadow-[var(--shadow-card)] p-6">
          <h2 className="font-heading text-xs font-medium text-[var(--brand-text-muted)] mb-4">
            Order progress
          </h2>
          <Timeline events={getTimelineEvents(order, events, timeZone)} />
        </div>

        <div className="bg-[var(--brand-surface)] rounded-xl border border-[var(--brand-border)] shadow-[var(--shadow-card)] p-6">
          <h2 className="font-heading text-xs font-medium text-[var(--brand-text-muted)] mb-3">
            Order summary
          </h2>
          <div className="space-y-3 mb-3">
            {order.items.map((item) => (
              <div key={item.id} className="flex flex-col">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--brand-text)] font-medium">
                    {item.quantity} x {item.name}
                  </span>
                  <span className="font-medium text-[var(--brand-text)] tabular-nums">
                    {formatPrice(item.price * item.quantity)}
                  </span>
                </div>
                {item.selectedModifiers && item.selectedModifiers.length > 0 && (
                  <p className="text-xs text-[var(--brand-text-muted)] pl-4 mt-1">
                    {item.selectedModifiers.map((m) => m.optionName).join(', ')}
                  </p>
                )}
                {item.itemNotes && (
                  <span className="text-xs text-[var(--brand-text-muted)] pl-4 mt-1">
                    Note: {item.itemNotes}
                  </span>
                )}
              </div>
            ))}
          </div>

          {order.specialNotes && (
            <div className="mb-3 p-3 bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--brand-text)] rounded-lg text-xs flex gap-2">
              <FileText className="h-4 w-4 stroke-[1.5] text-[var(--brand-accent)] shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-xs mb-1">Special instructions</p>
                <p className="text-[var(--brand-text-muted)]">{order.specialNotes}</p>
              </div>
            </div>
          )}

          <div className="border-t border-[var(--brand-border)] pt-3 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[var(--brand-text-muted)]">Subtotal</span>
              <span className="font-medium text-[var(--brand-text)] tabular-nums">
                {formatPrice(order.subtotal)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--brand-text-muted)]">Tax</span>
              <span className="font-medium text-[var(--brand-text)] tabular-nums">
                {formatPrice(order.tax)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[var(--brand-border)] font-medium text-sm">
              <span className="text-[var(--brand-text)]">Total</span>
              <span className="text-[var(--brand-primary)] tabular-nums">
                {formatPrice(order.total)}
              </span>
            </div>
          </div>

          {canDownloadReceipt ? (
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={() => downloadReceipt(order, branding.businessName, timeZone)}
              className="w-full mt-4"
            >
              <Download className="h-4 w-4 stroke-[1.5]" />
              Download receipt
            </Button>
          ) : (
            <p className="text-xs text-[var(--brand-text-muted)] text-center mt-4">
              Your receipt will be available for download once your order is completed
            </p>
          )}
        </div>

        {(branding.supportPhone || branding.supportEmail || branding.footerText) && (
          <div className="text-center text-xs text-[var(--brand-text-muted)] py-2 space-y-1">
            {(branding.supportPhone || branding.supportEmail) && (
              <p>
                Need help? {[branding.supportPhone, branding.supportEmail].filter(Boolean).join(' · ')}
              </p>
            )}
            {branding.footerText && <p>{branding.footerText}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
