'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pagination } from '@/components/ui/Pagination';
import { Dropdown } from '@/components/ui/Dropdown';
import { Drawer } from '@/components/ui/Drawer';
import { Timeline } from '@/components/ui/Timeline';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { printingService } from '@/services/printing';
import { settingsService } from '@/services/settings';
import { useBranding } from '@/components/BrandingProvider';
import { toast } from '@/hooks/use-toast';
import {
  cn,
  DEFAULT_TIMEZONE,
  formatPrice,
  formatTime,
  formatDate,
  formatTimezoneLabel,
} from '@/lib/utils';
import { Order, OrderStatus, SelectedModifier } from '@/types';
import {
  Search,
  Filter,
  Clock,
  ShoppingBag,
  Phone,
  FileText,
  Printer,
  LayoutGrid,
  Kanban,
  Table,
} from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { orderService } from '@/services/orders';

export default function OrdersPage() {
  const queryClient = useQueryClient();
  const { branding } = useBranding();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [timeFilter, setTimeFilter] = useState<string>('today');
  const [viewMode, setViewMode] = useState<'grid' | 'kanban' | 'table'>('grid');

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 18;

  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 300);
    return () => clearTimeout(id);
  }, [searchTerm]);

  const { data: storeSettings } = useQuery({
    queryKey: ['settings'],
    queryFn: () => settingsService.getSettings(),
    staleTime: 60000,
  });

  const timeZone = storeSettings?.timezone || branding.timezone || DEFAULT_TIMEZONE;
  const tzLabel = formatTimezoneLabel(timeZone);

  const getTimeFrom = (filter: string): string | undefined => {
    const now = Date.now();
    switch (filter) {
      case 'hour':
        return new Date(now - 60 * 60 * 1000).toISOString();
      case '6h':
        return new Date(now - 6 * 60 * 60 * 1000).toISOString();
      case '24h':
        return new Date(now - 24 * 60 * 60 * 1000).toISOString();
      case 'today':
      case 'all':
      default:
        return undefined;
    }
  };

  const { data: paginatedData, isLoading, isError, error } = useQuery({
    queryKey: ['orders', currentPage, itemsPerPage, debouncedSearch, statusFilter, typeFilter, timeFilter],
    queryFn: () =>
      orderService.getOrders({
        page: currentPage,
        limit: itemsPerPage,
        search: debouncedSearch || undefined,
        status: statusFilter,
        type: typeFilter,
        period: timeFilter === 'today' ? 'today' : undefined,
        from: getTimeFrom(timeFilter),
      }),
    refetchInterval: 15000,
  });

  const orders = useMemo(() => paginatedData?.data ?? [], [paginatedData?.data]);

  const [selectedOrderState, setSelectedOrderState] = useState<Order | null>(null);
  const selectedOrder = useMemo(
    () =>
      selectedOrderState
        ? orders.find((o) => o.id === selectedOrderState.id) ?? selectedOrderState
        : null,
    [orders, selectedOrderState],
  );
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const [orderToCancel, setOrderToCancel] = useState<string | null>(null);
  const [reprintingOrderId, setReprintingOrderId] = useState<string | null>(null);
  const [isCancelDialogOpen, setIsCancelDialogOpen] = useState(false);

  const { data: orderEvents = [] } = useQuery({
    queryKey: ['order-events', selectedOrder?.id],
    queryFn: () => orderService.getOrderEvents(selectedOrder!.id),
    enabled: !!selectedOrder?.id,
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrderStatus }) =>
      orderService.updateOrderStatus(id, status),
    onSuccess: (updatedOrder) => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['metrics'] });
      toast('Order updated', {
        description: `Order ${updatedOrder.orderNumber} changed to ${updatedOrder.status}.`,
        type: 'success',
      });
    },
    onError: (err: unknown) => {
      toast('Update failed', {
        description: err instanceof Error ? err.message : 'Could not update order status.',
        type: 'error',
      });
    },
  });

  const updatePaymentStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'Paid' | 'Unpaid' | 'Refunded' }) =>
      orderService.updatePaymentStatus(id, status),
    onSuccess: (updatedOrder) => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['metrics'] });
      toast('Payment updated', {
        description: `Order ${updatedOrder.orderNumber} marked as ${updatedOrder.paymentStatus}.`,
        type: 'success',
      });
    },
    onError: (err: unknown) => {
      toast('Payment update failed', {
        description: err instanceof Error ? err.message : 'Could not update payment status.',
        type: 'error',
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => orderService.cancelOrder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['metrics'] });
      toast('Order cancelled', {
        description: 'Order status set to Cancelled.',
        type: 'error',
      });
    },
    onError: (err: unknown) => {
      toast('Cancellation failed', {
        description: err instanceof Error ? err.message : 'Could not cancel order.',
        type: 'error',
      });
    },
  });

  const filteredOrders = orders;
  const totalPages = paginatedData?.meta?.totalPages || 1;
  const totalItems = paginatedData?.meta?.total ?? filteredOrders.length;
  const paginatedOrders = filteredOrders;

  const handleStatusTransition = (orderId: string, currentStatus: OrderStatus) => {
    let nextStatus: OrderStatus = 'Completed';
    if (currentStatus === 'Received') nextStatus = 'In Kitchen';
    else if (currentStatus === 'In Kitchen') nextStatus = 'Ready';
    else if (currentStatus === 'Ready') nextStatus = 'Completed';

    updateStatusMutation.mutate({ id: orderId, status: nextStatus });
  };

  const triggerCancelDialog = (orderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setOrderToCancel(orderId);
    setIsCancelDialogOpen(true);
  };

  const handleConfirmCancel = () => {
    if (orderToCancel) {
      cancelMutation.mutate(orderToCancel);
      setIsCancelDialogOpen(false);
      setOrderToCancel(null);
    }
  };

  const handleOpenDrawer = (order: Order) => {
    setSelectedOrderState(order);
    setIsDrawerOpen(true);
  };

  const handlePrintReceipt = async (order: Order) => {
    setReprintingOrderId(order.id);
    try {
      await printingService.reprint(order.id);
      toast('Ticket queued for printer', {
        description: `Order ${order.orderNumber} sent to kitchen printer.`,
        type: 'success',
      });
    } catch (err: unknown) {
      toast('Could not print ticket', {
        description: err instanceof Error ? err.message : 'The printer could not be reached.',
        type: 'error',
      });
    } finally {
      setReprintingOrderId(null);
    }
  };

  const getTimelineEvents = (order: Order) => {
    if (orderEvents.length > 0) {
      return orderEvents.map(
        (evt: { type: string; newValue?: string; previousValue?: string; actor?: string; createdAt: string }) => ({
          title: evt.type.replace(/_/g, ' '),
          description: `Status: ${evt.newValue || evt.previousValue || ''} (${evt.actor || 'system'})`,
          isCompleted: true,
          isActive: false,
          time: formatTime(evt.createdAt, timeZone),
        }),
      );
    }

    const isInKitchen = order.status !== 'Received';
    const isReady = order.status === 'Ready' || order.status === 'Completed';
    const isCompleted = order.status === 'Completed';
    const isCancelled = order.status === 'Cancelled';

    if (isCancelled) {
      return [
        { title: 'Received', description: 'Order logged into POS.', isCompleted: true, isActive: false },
        {
          title: 'Cancelled',
          description: 'Order was voided by operator.',
          isCompleted: false,
          isActive: true,
          time: formatTime(order.updatedAt, timeZone),
        },
      ];
    }

    return [
      {
        title: 'Received',
        description: 'Order logged into queue.',
        isCompleted: true,
        isActive: order.status === 'Received',
        time: formatTime(order.createdAt, timeZone),
      },
      {
        title: 'In Kitchen',
        description: 'Kitchen team is preparing items.',
        isCompleted: isInKitchen,
        isActive: order.status === 'In Kitchen',
        time: isInKitchen ? formatTime(order.updatedAt, timeZone) : undefined,
      },
      {
        title: 'Ready',
        description: 'Packed and ready for collection or dispatch.',
        isCompleted: isReady,
        isActive: order.status === 'Ready',
        time: isReady && order.status !== 'In Kitchen' ? formatTime(order.updatedAt, timeZone) : undefined,
      },
      {
        title: 'Completed',
        description: 'Handed over successfully.',
        isCompleted: isCompleted,
        isActive: order.status === 'Completed',
        time: isCompleted ? formatTime(order.updatedAt, timeZone) : undefined,
      },
    ];
  };

  const renderPaymentButton = (order: Order, compact = false) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        updatePaymentStatusMutation.mutate({
          id: order.id,
          status: order.paymentStatus === 'Paid' ? 'Unpaid' : 'Paid',
        });
      }}
      className={cn(
        'font-medium rounded-md border transition-colors cursor-pointer',
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]',
        order.paymentStatus === 'Paid'
          ? 'bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]'
          : 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]',
      )}
      title="Click to toggle payment status"
    >
      {order.paymentStatus === 'Paid' ? 'Paid' : 'Unpaid'}
    </button>
  );

  return (
    <div className="flex-1 w-full max-w-full min-h-0 p-4 sm:p-6 flex flex-col gap-4 bg-[var(--brand-bg)]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-xl font-semibold tracking-tight text-[var(--brand-text)]">
            Order center
          </h2>
          <p className="text-xs text-[var(--brand-text-muted)] mt-0.5">
            Track live tickets, kitchen progression, and payment status ({tzLabel} trading day).
          </p>
        </div>

        <div className="inline-flex border border-[var(--brand-border)] rounded-lg p-1 bg-[var(--brand-surface)] shadow-[var(--shadow-card)] self-start sm:self-auto">
          {(
            [
              { id: 'grid', label: 'Grid', icon: LayoutGrid },
              { id: 'kanban', label: 'Kanban', icon: Kanban },
              { id: 'table', label: 'Table', icon: Table },
            ] as const
          ).map((mode) => {
            const Icon = mode.icon;
            const active = viewMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                className={cn(
                  'flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer',
                  active
                    ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
                    : 'text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col xl:flex-row gap-2.5 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-3 shadow-[var(--shadow-card)] shrink-0 items-stretch xl:items-center">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute inset-y-0 left-3 my-auto h-3.5 w-3.5 text-[var(--brand-text-muted)]" />
          <input
            type="text"
            placeholder="Search order #, customer, phone, or item"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--brand-bg)]/55 border border-[var(--brand-border)] rounded-lg text-[var(--brand-text)] placeholder:text-[var(--brand-text-muted)] focus:bg-[var(--brand-surface)] transition-colors"
          />
        </div>

        <div className="flex flex-wrap gap-1 border border-[var(--brand-border)] rounded-lg p-1 bg-[var(--brand-bg)]/55 shrink-0">
          {['All', 'Received', 'In Kitchen', 'Ready', 'Completed', 'Cancelled'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => {
                setStatusFilter(status);
                setCurrentPage(1);
              }}
              className={cn(
                'px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer',
                statusFilter === status
                  ? 'bg-[var(--brand-surface)] text-[var(--brand-primary-dark)] border border-[var(--brand-border)] shadow-xs'
                  : 'text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]',
              )}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap gap-2 shrink-0">
          <Dropdown
            value={timeFilter}
            onChange={(val) => {
              setTimeFilter(val);
              setCurrentPage(1);
            }}
            options={[
              { value: 'hour', label: 'Last hour' },
              { value: '6h', label: 'Last 6 hours' },
              { value: '24h', label: 'Last 24 hours' },
              { value: 'today', label: 'Today' },
              { value: 'all', label: 'All time' },
            ]}
            icon={Clock}
            className="flex-1 sm:flex-initial"
          />

          <Dropdown
            value={typeFilter}
            onChange={(val) => {
              setTypeFilter(val);
              setCurrentPage(1);
            }}
            options={[
              { value: 'All', label: 'All types' },
              { value: 'Delivery', label: 'Delivery' },
              { value: 'Pickup', label: 'Pickup' },
              { value: 'Dine-in', label: 'Dine-in' },
            ]}
            icon={Filter}
            className="flex-1 sm:flex-initial"
          />
        </div>
      </div>

      {isError && (
        <p role="alert" className="text-xs text-[var(--status-danger)]">
          Could not refresh orders. {error instanceof Error ? error.message : 'Retrying automatically.'}
          {paginatedData ? ' Showing last successful update.' : ''}
        </p>
      )}

      {isLoading ? (
        <div role="status" className="p-8 text-xs text-[var(--brand-text-muted)]">
          Loading orders…
        </div>
      ) : isError && !paginatedData ? null : filteredOrders.length === 0 ? (
        <div className="flex-1 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl flex items-center justify-center p-6 shrink-0">
          <EmptyState
            icon={ShoppingBag}
            title="No matching orders"
            description="Adjust your search query, status tab, or time window to see orders."
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between min-h-0 overflow-hidden gap-4 w-full max-w-full">
          {/* GRID VIEW */}
          {viewMode === 'grid' && (
            <>
              <div className="flex-1 overflow-y-auto overflow-x-hidden pr-1 w-full max-w-full">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 pb-2">
                  {paginatedOrders.map((order) => {
                    const itemsCount = order.items.reduce((sum, itm) => sum + itm.quantity, 0);

                    return (
                      <div
                        key={order.id}
                        onClick={() => handleOpenDrawer(order)}
                        className="bg-[var(--brand-surface)] border border-[var(--brand-border)] hover:border-[var(--brand-secondary)] rounded-xl p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-elevated)] transition-all cursor-pointer flex flex-col justify-between"
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-xs text-[var(--brand-primary-dark)] tabular-nums">
                              {order.orderNumber}
                            </span>
                            <span className="text-[11px] text-[var(--brand-text-muted)] flex items-center gap-1 tabular-nums">
                              <Clock className="h-3 w-3" /> {formatTime(order.createdAt, timeZone)}
                            </span>
                          </div>

                          <div>
                            <h4 className="font-semibold text-xs text-[var(--brand-text)] truncate">
                              {order.customerName}
                            </h4>
                            {order.customerPhone && (
                              <p className="text-[11px] text-[var(--brand-text-muted)] flex items-center gap-1 mt-0.5 font-mono">
                                <Phone className="h-3 w-3" /> {order.customerPhone}
                              </p>
                            )}
                          </div>

                          <div className="py-2.5 border-y border-dashed border-[var(--brand-border)]">
                            <div className="text-[11px] font-medium text-[var(--brand-text-muted)] mb-1.5">
                              Items ({itemsCount})
                            </div>
                            <div className="space-y-1">
                              {order.items.slice(0, 3).map((item) => (
                                <div
                                  key={item.id}
                                  className="text-xs text-[var(--brand-text)] flex justify-between items-center gap-2"
                                >
                                  <span className="truncate flex-1" title={item.name}>
                                    {item.name}
                                  </span>
                                  <span className="font-medium text-[var(--brand-text-muted)] shrink-0 tabular-nums">
                                    ×{item.quantity}
                                  </span>
                                </div>
                              ))}
                              {order.items.length > 3 && (
                                <div className="text-[11px] text-[var(--brand-primary)] font-medium">
                                  +{order.items.length - 3} more items
                                </div>
                              )}
                            </div>
                          </div>

                          {order.specialNotes && (
                            <div className="flex gap-1.5 p-2 bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-lg text-[11px] text-[var(--status-warning)]">
                              <FileText className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                              <span className="truncate">{order.specialNotes}</span>
                            </div>
                          )}
                        </div>

                        <div className="mt-4 pt-3 border-t border-[var(--brand-border)]">
                          <div className="flex items-center justify-between mb-3">
                            <span className="text-[11px] text-[var(--brand-text-muted)]">Total</span>
                            <span className="font-heading font-semibold text-sm text-[var(--brand-text)] tabular-nums">
                              {formatPrice(order.total)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              <StatusBadge status={order.type} />
                              {renderPaymentButton(order)}
                            </div>

                            <select
                              value={order.status}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                e.stopPropagation();
                                updateStatusMutation.mutate({
                                  id: order.id,
                                  status: e.target.value as OrderStatus,
                                });
                              }}
                              className="bg-[var(--brand-bg)]/60 border border-[var(--brand-border)] hover:border-[var(--brand-primary)] text-[var(--brand-text)] text-[11px] font-medium rounded-lg px-2.5 py-1 cursor-pointer transition-colors shrink-0"
                            >
                              <option value="Received">Received</option>
                              <option value="In Kitchen">In Kitchen</option>
                              <option value="Ready">Ready</option>
                              <option value="Completed">Completed</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl shrink-0">
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                  totalItems={totalItems}
                  itemsPerPage={itemsPerPage}
                />
              </div>
            </>
          )}

          {/* KANBAN VIEW */}
          {viewMode === 'kanban' && (
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 overflow-x-auto pb-2">
              {[
                {
                  id: 'Received',
                  title: 'Received',
                  badge: 'bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]',
                },
                {
                  id: 'In Kitchen',
                  title: 'In kitchen',
                  badge: 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]',
                },
                {
                  id: 'Ready',
                  title: 'Ready',
                  badge: 'bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]',
                },
                {
                  id: 'Completed',
                  title: 'Completed',
                  badge: 'bg-[var(--brand-surface)] text-[var(--brand-text)] border-[var(--brand-border)]',
                },
              ].map((col) => {
                const colOrders = filteredOrders.filter((o) => o.status === col.id);
                return (
                  <div
                    key={col.id}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const draggedId = e.dataTransfer.getData('text/plain');
                      if (draggedId) {
                        updateStatusMutation.mutate({
                          id: draggedId,
                          status: col.id as OrderStatus,
                        });
                      }
                    }}
                    className="flex flex-col bg-[var(--brand-surface)]/70 border border-[var(--brand-border)] rounded-xl p-3 h-full overflow-hidden"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-[var(--brand-border)] mb-3 shrink-0">
                      <span className={cn('px-2.5 py-1 rounded-md text-xs font-medium border', col.badge)}>
                        {col.title}
                      </span>
                      <span className="text-xs font-semibold text-[var(--brand-text-muted)] bg-[var(--brand-bg)] px-2 py-0.5 rounded-full border border-[var(--brand-border)] tabular-nums">
                        {colOrders.length}
                      </span>
                    </div>

                    <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
                      {colOrders.length === 0 ? (
                        <div className="text-center py-10 text-xs text-[var(--brand-text-muted)] border border-dashed border-[var(--brand-border)] rounded-lg">
                          Drop orders here
                        </div>
                      ) : (
                        colOrders.map((order) => (
                          <div
                            key={order.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', order.id);
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onClick={() => handleOpenDrawer(order)}
                            className="bg-[var(--brand-surface)] border border-[var(--brand-border)] hover:border-[var(--brand-primary)] rounded-xl p-3.5 shadow-[var(--shadow-card)] transition-colors cursor-grab active:cursor-grabbing space-y-2.5"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-semibold text-xs text-[var(--brand-primary-dark)] tabular-nums">
                                {order.orderNumber}
                              </span>
                              <span className="text-[11px] text-[var(--brand-text-muted)] flex items-center gap-1 tabular-nums">
                                <Clock className="h-3 w-3" /> {formatTime(order.createdAt, timeZone)}
                              </span>
                            </div>
                            <div>
                              <h5 className="font-semibold text-xs text-[var(--brand-text)] truncate">
                                {order.customerName}
                              </h5>
                              <div className="text-[11px] text-[var(--brand-text-muted)] mt-1.5 flex items-center justify-between gap-2">
                                <span>{order.type}</span>
                                {renderPaymentButton(order, true)}
                                <span className="font-semibold text-[var(--brand-text)] tabular-nums">
                                  {formatPrice(order.total)}
                                </span>
                              </div>
                            </div>
                            {order.status !== 'Completed' && order.status !== 'Cancelled' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStatusTransition(order.id, order.status);
                                }}
                                className="w-full py-1.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-dark)] text-[var(--brand-on-primary)] rounded-lg text-[11px] font-medium transition-colors cursor-pointer"
                              >
                                {order.status === 'Received'
                                  ? 'Move to kitchen'
                                  : order.status === 'In Kitchen'
                                    ? 'Mark ready'
                                    : 'Complete order'}
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TABLE VIEW */}
          {viewMode === 'table' && (
            <div className="flex-1 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl overflow-hidden flex flex-col justify-between shadow-[var(--shadow-card)]">
              <div className="overflow-x-auto overflow-y-auto flex-1">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--brand-bg)]/60 border-b border-[var(--brand-border)] text-[var(--brand-text-muted)]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Order #</th>
                      <th className="py-3 px-4 font-medium">Time</th>
                      <th className="py-3 px-4 font-medium">Customer</th>
                      <th className="py-3 px-4 font-medium">Type</th>
                      <th className="py-3 px-4 font-medium">Items</th>
                      <th className="py-3 px-4 font-medium text-right">Total</th>
                      <th className="py-3 px-4 font-medium">Payment</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--brand-border)]">
                    {paginatedOrders.map((order) => (
                      <tr
                        key={order.id}
                        onClick={() => handleOpenDrawer(order)}
                        className="hover:bg-[var(--brand-bg)]/45 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-[var(--brand-primary-dark)] tabular-nums">
                          {order.orderNumber}
                        </td>
                        <td className="py-3 px-4 text-[var(--brand-text-muted)] tabular-nums">
                          {formatTime(order.createdAt, timeZone)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[var(--brand-text)]">{order.customerName}</div>
                          {order.customerPhone && (
                            <div className="text-[11px] text-[var(--brand-text-muted)] font-mono">
                              {order.customerPhone}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge status={order.type} />
                        </td>
                        <td className="py-3 px-4 text-[var(--brand-text-muted)] max-w-[200px] truncate">
                          {order.items.map((i) => `${i.name} (×${i.quantity})`).join(', ')}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[var(--brand-text)] text-right tabular-nums">
                          {formatPrice(order.total)}
                        </td>
                        <td className="py-3 px-4">{renderPaymentButton(order)}</td>
                        <td className="py-3 px-4">
                          <select
                            value={order.status}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              e.stopPropagation();
                              updateStatusMutation.mutate({
                                id: order.id,
                                status: e.target.value as OrderStatus,
                              });
                            }}
                            className="bg-[var(--brand-bg)]/60 border border-[var(--brand-border)] hover:border-[var(--brand-primary)] text-[var(--brand-text)] text-[11px] font-medium rounded-lg px-2 py-1 cursor-pointer transition-colors"
                          >
                            <option value="Received">Received</option>
                            <option value="In Kitchen">In Kitchen</option>
                            <option value="Ready">Ready</option>
                            <option value="Completed">Completed</option>
                            <option value="Cancelled">Cancelled</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => triggerCancelDialog(order.id, e)}
                            className="px-2.5 py-1 text-[11px] font-medium text-[var(--brand-text-muted)] hover:text-[var(--status-danger)] transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
                totalItems={totalItems}
                itemsPerPage={itemsPerPage}
              />
            </div>
          )}
        </div>
      )}

      {/* Order Detail Drawer */}
      <Drawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        title={selectedOrder ? `Order ${selectedOrder.orderNumber}` : ''}
        footer={
          selectedOrder && (
            <div className="flex gap-2 flex-wrap sm:flex-nowrap">
              <button
                type="button"
                disabled={reprintingOrderId === selectedOrder.id}
                onClick={() => handlePrintReceipt(selectedOrder)}
                className="px-3.5 py-2 border border-[var(--brand-border)] bg-[var(--brand-surface)] rounded-lg text-xs font-medium text-[var(--brand-text)] hover:bg-[var(--brand-bg)] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5 text-[var(--brand-text-muted)]" />
                {reprintingOrderId === selectedOrder.id ? 'Queuing…' : 'Print'}
              </button>

              <button
                type="button"
                onClick={() =>
                  updatePaymentStatusMutation.mutate({
                    id: selectedOrder.id,
                    status: selectedOrder.paymentStatus === 'Paid' ? 'Unpaid' : 'Paid',
                  })
                }
                className={cn(
                  'flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors border cursor-pointer',
                  selectedOrder.paymentStatus === 'Paid'
                    ? 'bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]'
                    : 'bg-[var(--status-danger)] text-white border-[var(--status-danger)] hover:opacity-90',
                )}
              >
                {selectedOrder.paymentStatus === 'Paid' ? 'Paid (mark unpaid)' : 'Mark paid'}
              </button>

              <select
                value={selectedOrder.status}
                onChange={(e) => {
                  updateStatusMutation.mutate({
                    id: selectedOrder.id,
                    status: e.target.value as OrderStatus,
                  });
                }}
                className="flex-1 py-2 px-3 border border-[var(--brand-primary)] bg-[var(--brand-primary)] text-[var(--brand-on-primary)] rounded-lg text-xs font-medium cursor-pointer transition-colors"
              >
                <option value="Received" className="bg-[var(--brand-surface)] text-[var(--brand-text)]">
                  Stage: Received
                </option>
                <option value="In Kitchen" className="bg-[var(--brand-surface)] text-[var(--brand-text)]">
                  Stage: In Kitchen
                </option>
                <option value="Ready" className="bg-[var(--brand-surface)] text-[var(--brand-text)]">
                  Stage: Ready
                </option>
                <option value="Completed" className="bg-[var(--brand-surface)] text-[var(--brand-text)]">
                  Stage: Completed
                </option>
                <option value="Cancelled" className="bg-[var(--brand-surface)] text-[var(--brand-text)]">
                  Stage: Cancelled
                </option>
              </select>
            </div>
          )
        }
      >
        {selectedOrder && (
          <div className="space-y-6">
            <div className="flex justify-between items-center bg-[var(--brand-bg)]/70 border border-[var(--brand-border)] p-4 rounded-xl">
              <div>
                <p className="text-[11px] text-[var(--brand-text-muted)]">Registered</p>
                <p className="text-xs font-semibold text-[var(--brand-text)] mt-0.5 tabular-nums">
                  {formatDate(selectedOrder.createdAt, timeZone)} ·{' '}
                  {formatTime(selectedOrder.createdAt, timeZone)}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <StatusBadge status={selectedOrder.type} />
                <StatusBadge status={selectedOrder.status} />
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--brand-text)]">Customer</h3>
              <div className="p-3.5 border border-[var(--brand-border)] rounded-xl text-xs space-y-2 bg-[var(--brand-surface)]">
                <div className="flex justify-between">
                  <span className="text-[var(--brand-text-muted)]">Name</span>
                  <span className="font-medium text-[var(--brand-text)]">{selectedOrder.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--brand-text-muted)]">Phone</span>
                  <span className="font-medium text-[var(--brand-text)] flex items-center gap-1 font-mono">
                    <Phone className="h-3 w-3 text-[var(--brand-primary)]" />{' '}
                    {selectedOrder.customerPhone || 'Not provided'}
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--brand-text)]">Ordered items</h3>
              <div className="border border-[var(--brand-border)] rounded-xl overflow-hidden divide-y divide-[var(--brand-border)]">
                {selectedOrder.items.map((item) => (
                  <div key={item.id} className="p-3.5 flex justify-between items-start text-xs bg-[var(--brand-surface)]">
                    <div>
                      <p className="font-medium text-[var(--brand-text)]">
                        {item.name} {item.selectedSize ? `(${item.selectedSize})` : ''}
                      </p>
                      {item.selectedModifiers && item.selectedModifiers.length > 0 && (
                        <div className="text-[11px] text-[var(--brand-text-muted)] mt-1 pl-2.5 border-l-2 border-[var(--brand-border)] space-y-0.5">
                          {item.selectedModifiers.map((mod: SelectedModifier, idx: number) => (
                            <div key={idx}>
                              + {mod.optionName} {mod.price > 0 ? `(+${formatPrice(mod.price)})` : ''}
                            </div>
                          ))}
                        </div>
                      )}
                      <p className="text-[11px] text-[var(--brand-text-muted)] mt-1 tabular-nums">
                        {formatPrice(item.price)} each
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-semibold text-[var(--brand-text)]">×{item.quantity}</p>
                      <p className="text-[11px] text-[var(--brand-text-muted)] mt-0.5">
                        {formatPrice(item.price * item.quantity)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {selectedOrder.specialNotes && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[var(--brand-text)]">Special notes</h3>
                <div className="p-3.5 bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] rounded-xl text-xs flex gap-2">
                  <FileText className="h-4 w-4 shrink-0 mt-0.5" />
                  <p>{selectedOrder.specialNotes}</p>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-[var(--brand-text)]">Bill summary</h3>
              <div className="p-4 bg-[var(--brand-bg)]/60 border border-[var(--brand-border)] rounded-xl text-xs space-y-2 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[var(--brand-text-muted)]">Subtotal</span>
                  <span className="font-medium text-[var(--brand-text)]">{formatPrice(selectedOrder.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--brand-text-muted)]">Tax</span>
                  <span className="font-medium text-[var(--brand-text)]">{formatPrice(selectedOrder.tax)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--brand-text-muted)]">Delivery fee</span>
                  <span className="font-medium text-[var(--brand-text)]">
                    {formatPrice(selectedOrder.deliveryFee)}
                  </span>
                </div>
                {selectedOrder.discountAmount ? (
                  <div className="flex justify-between text-[var(--status-danger)]">
                    <span>Discount {selectedOrder.couponCode ? `(${selectedOrder.couponCode})` : ''}</span>
                    <span>-{formatPrice(selectedOrder.discountAmount)}</span>
                  </div>
                ) : null}
                {selectedOrder.tipAmount ? (
                  <div className="flex justify-between text-[var(--status-success)]">
                    <span>Tip / Gratuity</span>
                    <span>+{formatPrice(selectedOrder.tipAmount)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between items-center pt-2 border-t border-[var(--brand-border)]">
                  <span className="font-semibold text-[var(--brand-text)]">Payment status</span>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded text-[11px] font-medium border',
                      selectedOrder.paymentStatus === 'Paid'
                        ? 'bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]'
                        : selectedOrder.paymentStatus === 'Refunded'
                          ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]'
                          : 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]',
                    )}
                  >
                    {selectedOrder.paymentStatus}
                    {selectedOrder.refundAmount ? ` (${formatPrice(selectedOrder.refundAmount)})` : ''}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[var(--brand-border)] font-semibold text-sm">
                  <span className="text-[var(--brand-text)]">Total</span>
                  <span className="text-[var(--brand-primary-dark)]">{formatPrice(selectedOrder.total)}</span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[var(--brand-text)]">Order timeline</h3>
              <Timeline events={getTimelineEvents(selectedOrder)} className="px-1" />
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        isOpen={isCancelDialogOpen}
        onClose={() => setIsCancelDialogOpen(false)}
        onConfirm={handleConfirmCancel}
        title="Cancel order"
        description="Are you sure you want to cancel this order? This will void the ticket."
      />
    </div>
  );
}
