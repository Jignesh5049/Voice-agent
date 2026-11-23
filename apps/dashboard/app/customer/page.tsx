'use client';

/**
 * Customer ordering prototype — gated by NEXT_PUBLIC_ENABLE_CUSTOMER_PORTAL=true.
 * Preserves local cart, customizer, coupon calculation, and tracking flow using
 * centralized tenant white-label branding and Burgundy & Champagne design tokens.
 */
import React, { useState } from 'react';
import { notFound } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ShoppingBag,
  MapPin,
  Clock,
  Phone,
  User,
  Tag,
  ArrowLeft,
  Check,
  Plus,
  Minus,
  X,
  ChevronRight,
  Utensils,
  Store,
  AlertCircle,
} from 'lucide-react';
import { useStore } from '@/lib/store';
import { useBranding } from '@/components/BrandingProvider';
import { BrandLogo } from '@/components/BrandLogo';
import { Button } from '@/components/ui/Button';
import { customerService } from '@/services/customers';
import { cn, formatPrice } from '@/lib/utils';
import { toast } from '@/hooks/use-toast';
import type { MenuItem, Order, OrderItem, SelectedModifier, OrderType } from '@/types';

interface CreateLocalOrderInput {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  cart: OrderItem[];
  subtotal: number;
  tipAmount: number;
  couponCode?: string;
  discountAmount: number;
  grandTotal: number;
  orderType: OrderType;
  paymentMethod: 'cash' | 'card';
  menuItems: MenuItem[];
}

function createLocalOrderPayload(input: CreateLocalOrderInput): Order {
  const now = Date.now();
  const suffix = Math.floor(1000 + Math.random() * 9000);
  const iso = new Date(now).toISOString();
  return {
    id: `order-${now}`,
    orderNumber: `ORD-${suffix}`,
    invoiceNumber: `INV-${new Date(now).getFullYear()}-${suffix}`,
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone.trim(),
    customerEmail: input.customerEmail?.trim() || undefined,
    items: input.cart,
    subtotal: Number(input.subtotal.toFixed(2)),
    tax: 0,
    deliveryFee: 0,
    tipAmount: Number(input.tipAmount.toFixed(2)),
    couponCode: input.couponCode,
    discountAmount: Number(input.discountAmount.toFixed(2)),
    total: Number(input.grandTotal.toFixed(2)),
    status: 'Received',
    type: input.orderType,
    paymentStatus: input.paymentMethod === 'card' ? 'Paid' : 'Unpaid',
    createdAt: iso,
    updatedAt: iso,
    estimatedPrepTime: input.cart.reduce((max, item) => {
      const match = input.menuItems.find((m) => m.id === item.menuItemId);
      return Math.max(max, match ? match.prepTime : 15);
    }, 15),
  };
}

export default function CustomerPage() {
  if (process.env.NEXT_PUBLIC_ENABLE_CUSTOMER_PORTAL !== 'true') {
    notFound();
  }

  const { menuItems, orders, addOrder, settings } = useStore();
  const { branding } = useBranding();

  useQuery({
    queryKey: ['customers'],
    queryFn: () => customerService.getCustomers(1, 50),
  });

  const [viewState, setViewState] = useState<'menu' | 'tracking'>('menu');
  const [activeTrackingOrderId, setActiveTrackingOrderId] = useState<string | null>(null);

  const [cart, setCart] = useState<OrderItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [selectedSizePrice, setSelectedSizePrice] = useState<number>(0);
  const [selectedModifiers, setSelectedModifiers] = useState<SelectedModifier[]>([]);
  const [itemNotes, setItemNotes] = useState('');
  const [itemQuantity, setItemQuantity] = useState(1);

  const [orderType, setOrderType] = useState<OrderType>('Pickup');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');

  const [tipOption, setTipOption] = useState<'none' | '5%' | '10%' | '15%' | 'custom'>('none');
  const [customTipAmount, setCustomTipAmount] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [activeCoupon, setActiveCoupon] = useState<{
    code: string;
    description: string;
    type: 'discount_percent' | 'discount_amount' | 'free_item';
    value: number;
    freeItemId?: string;
    freeItemName?: string;
    minOrder?: number;
  } | null>(null);
  const [couponError, setCouponError] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card'>('card');

  const activeMenuItems = menuItems.filter((item) => item.status === 'Available');
  const categories = ['All', ...Array.from(new Set(activeMenuItems.map((item) => item.category)))];

  const filteredItems =
    selectedCategory === 'All'
      ? activeMenuItems
      : activeMenuItems.filter((item) => item.category === selectedCategory);

  const openCustomizer = (item: MenuItem) => {
    setCustomizingItem(item);
    setItemNotes('');
    setItemQuantity(1);
    setSelectedModifiers([]);

    if (item.sizes && item.sizes.length > 0) {
      setSelectedSize(item.sizes[0].name);
      setSelectedSizePrice(item.sizes[0].price);
    } else {
      setSelectedSize('');
      setSelectedSizePrice(item.price);
    }
  };

  const handleSizeChange = (sizeName: string, price: number) => {
    setSelectedSize(sizeName);
    setSelectedSizePrice(price);
  };

  const handleModifierToggle = (
    groupName: string,
    groupId: string,
    optionId: string,
    optionName: string,
    price: number,
    isSingleSelection: boolean,
  ) => {
    const existingIndex = selectedModifiers.findIndex((m) => m.optionId === optionId);
    if (existingIndex > -1) {
      setSelectedModifiers(selectedModifiers.filter((m) => m.optionId !== optionId));
    } else if (isSingleSelection) {
      const filtered = selectedModifiers.filter((m) => m.groupId !== groupId);
      setSelectedModifiers([...filtered, { groupId, groupName, optionId, optionName, price }]);
    } else {
      setSelectedModifiers([...selectedModifiers, { groupId, groupName, optionId, optionName, price }]);
    }
  };

  const calculateSinglePrice = () => {
    if (!customizingItem) return 0;
    const modifiersTotal = selectedModifiers.reduce((sum, mod) => sum + mod.price, 0);
    return selectedSizePrice + modifiersTotal;
  };

  const handleAddToCart = () => {
    if (!customizingItem) return;

    if (customizingItem.modifierGroups) {
      for (const group of customizingItem.modifierGroups) {
        if (group.required) {
          const groupSelections = selectedModifiers.filter((m) => m.groupId === group.id);
          if (groupSelections.length < group.minSelection) {
            toast('Selection required', {
              description: `Select at least ${group.minSelection} option(s) for "${group.name}".`,
              type: 'warning',
            });
            return;
          }
        }
      }
    }

    const singlePrice = calculateSinglePrice();
    const cartItem: OrderItem = {
      id: `cart-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      menuItemId: customizingItem.id,
      name: customizingItem.name,
      price: singlePrice,
      quantity: itemQuantity,
      selectedSize: selectedSize || undefined,
      selectedModifiers: selectedModifiers.length > 0 ? selectedModifiers : undefined,
      itemNotes: itemNotes.trim() || undefined,
    };

    setCart([...cart, cartItem]);
    setCustomizingItem(null);
    toast('Added to bag', {
      description: `${cartItem.name} added to your order.`,
      type: 'success',
    });
  };

  const updateCartQuantity = (id: string, delta: number) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextQty = item.quantity + delta;
        return nextQty > 0 ? { ...item, quantity: nextQty } : item;
      }),
    );
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const handleRemoveCoupon = () => {
    if (activeCoupon && activeCoupon.type === 'free_item') {
      setCart((prev) => prev.filter((item) => !item.name.endsWith('(Promo Free)')));
    }
    setActiveCoupon(null);
    setCouponInput('');
  };

  const handleApplyCoupon = () => {
    setCouponError('');
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      handleRemoveCoupon();
      return;
    }

    const promo = (settings.promoCodes || []).find((p) => p.code.toUpperCase() === code);
    if (!promo) {
      setCouponError('Invalid promo code.');
      return;
    }
    if (!promo.isActive) {
      setCouponError('This promo code is no longer active.');
      return;
    }
    if (promo.minOrder && subtotal < promo.minOrder) {
      setCouponError(`Minimum order of ${formatPrice(promo.minOrder)} required.`);
      return;
    }

    if (activeCoupon && activeCoupon.type === 'free_item') {
      setCart((prev) => prev.filter((item) => !item.name.endsWith('(Promo Free)')));
    }

    if (promo.type === 'free_item') {
      const menuItem = menuItems.find((mi) => mi.id === promo.freeItemId);
      if (!menuItem) {
        setCouponError('The complimentary item linked to this code is unavailable.');
        return;
      }
      const alreadyHasFree = cart.some(
        (item) => item.menuItemId === promo.freeItemId && item.price === 0,
      );
      if (!alreadyHasFree) {
        setCart((prev) => [
          ...prev,
          {
            id: `free-item-${Date.now()}`,
            menuItemId: menuItem.id,
            name: `${menuItem.name} (Promo Free)`,
            price: 0,
            quantity: 1,
          },
        ]);
      }
      setActiveCoupon({
        code: promo.code,
        description: promo.description,
        type: 'free_item',
        value: 0,
        freeItemId: promo.freeItemId,
        freeItemName: promo.freeItemName,
      });
    } else {
      setActiveCoupon({
        code: promo.code,
        description: promo.description,
        type: promo.type,
        value: promo.value,
      });
    }
    toast('Promo applied', { description: promo.description, type: 'success' });
  };

  const tipAmount = (() => {
    if (tipOption === 'none') return 0;
    if (tipOption === '5%') return subtotal * 0.05;
    if (tipOption === '10%') return subtotal * 0.1;
    if (tipOption === '15%') return subtotal * 0.15;
    if (tipOption === 'custom') return Number(customTipAmount) || 0;
    return 0;
  })();

  const discountAmount = (() => {
    if (!activeCoupon) return 0;
    if (activeCoupon.type === 'discount_amount') return activeCoupon.value;
    if (activeCoupon.type === 'discount_percent') return subtotal * (activeCoupon.value / 100);
    return 0;
  })();

  const grandTotal = Math.max(0, subtotal - discountAmount + tipAmount);

  const handlePlaceOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      toast('Empty bag', { description: 'Add at least one item before ordering.', type: 'warning' });
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      toast('Contact details required', {
        description: 'Enter your name and phone number.',
        type: 'warning',
      });
      return;
    }

    const newOrderPayload = createLocalOrderPayload({
      customerName,
      customerPhone,
      customerEmail,
      cart,
      subtotal,
      tipAmount,
      couponCode: activeCoupon?.code,
      discountAmount,
      grandTotal,
      orderType,
      paymentMethod,
      menuItems,
    });

    addOrder(newOrderPayload);
    setCart([]);
    setViewState('tracking');
    setActiveTrackingOrderId(newOrderPayload.id);
    setIsCartOpen(false);
    toast('Order placed', {
      description: `Reference ${newOrderPayload.orderNumber} sent.`,
      type: 'success',
    });
  };

  const activeTrackedOrder = orders.find((o) => o.id === activeTrackingOrderId);

  return (
    <div className="min-h-screen bg-[var(--brand-bg)] text-[var(--brand-text)] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-[var(--brand-surface)] border-b border-[var(--brand-border)]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo variant="light" size="md" showWordmark showTagline />
          </div>

          <div className="flex items-center gap-3">
            {viewState === 'tracking' ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setViewState('menu')}>
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Menu
              </Button>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => setIsCartOpen(true)}
                className="relative"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>Order Bag</span>
                <span className="ml-1 px-1.5 py-0.5 rounded bg-black/15 text-[11px] font-semibold tabular-nums">
                  {cart.reduce((sum, item) => sum + item.quantity, 0)}
                </span>
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {viewState === 'menu' && (
          <>
            {/* Editorial Tenant Hero */}
            <section className="rounded-2xl bg-[var(--brand-primary-dark)] text-[var(--brand-on-dark)] p-6 sm:p-8 border border-[var(--brand-primary-dark)] flex flex-col md:flex-row md:items-center md:justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <p className="text-[11px] font-medium uppercase tracking-widest text-[var(--brand-secondary)]">
                  {branding.tagline || 'Direct Ordering'}
                </p>
                <h1 className="font-heading text-2xl sm:text-3xl font-semibold tracking-tight">
                  {branding.businessName}
                </h1>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-white/80 pt-1">
                  {branding.address && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
                      {branding.address}
                    </span>
                  )}
                  {branding.supportPhone && (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
                      {branding.supportPhone}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
                    Estimated prep 15–20 mins
                  </span>
                </div>
              </div>
            </section>

            {/* Category Tabs */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={cn(
                    'px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors border cursor-pointer',
                    selectedCategory === cat
                      ? 'bg-[var(--brand-primary)] text-[var(--brand-on-primary)] border-[var(--brand-primary)]'
                      : 'bg-[var(--brand-surface)] text-[var(--brand-text-muted)] border-[var(--brand-border)] hover:text-[var(--brand-text)]',
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Menu Grid */}
            {filteredItems.length === 0 ? (
              <div className="bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-10 text-center">
                <Utensils className="h-7 w-7 text-[var(--brand-text-muted)] mx-auto mb-2" />
                <p className="text-sm font-medium text-[var(--brand-text)]">No available items</p>
                <p className="text-xs text-[var(--brand-text-muted)] mt-1">
                  Select another category or check back shortly.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredItems.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => openCustomizer(item)}
                    className="bg-[var(--brand-surface)] border border-[var(--brand-border)] hover:border-[var(--brand-primary)]/50 rounded-xl p-4 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4 cursor-pointer transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-heading text-sm font-semibold text-[var(--brand-text)] truncate">
                          {item.name}
                        </h3>
                        <p className="text-xs text-[var(--brand-text-muted)] mt-1 line-clamp-2">
                          {item.description || 'Prepared fresh to order.'}
                        </p>
                      </div>
                      {item.image && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.image}
                          alt={item.name}
                          className="h-16 w-16 rounded-lg object-cover border border-[var(--brand-border)] shrink-0"
                        />
                      )}
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[var(--brand-border)]/70">
                      <span className="text-sm font-semibold text-[var(--brand-primary-dark)] tabular-nums">
                        {formatPrice(item.price)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-primary)]">
                        Customize <ChevronRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {viewState === 'tracking' && activeTrackedOrder && (
          <div className="max-w-xl mx-auto bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-2xl p-6 shadow-[var(--shadow-card)] space-y-5">
            <div className="flex items-center justify-between border-b border-[var(--brand-border)] pb-4">
              <div>
                <p className="text-xs text-[var(--brand-text-muted)]">Order Reference</p>
                <h2 className="font-heading text-lg font-semibold text-[var(--brand-text)]">
                  {activeTrackedOrder.orderNumber}
                </h2>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--status-info-bg)] text-[var(--status-info)] border border-[var(--status-info-border)]">
                {activeTrackedOrder.status}
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--brand-text-muted)]">Customer</span>
                <span className="font-medium text-[var(--brand-text)]">
                  {activeTrackedOrder.customerName}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--brand-text-muted)]">Order Type</span>
                <span className="font-medium text-[var(--brand-text)]">
                  {activeTrackedOrder.type}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--brand-text-muted)]">Total</span>
                <span className="font-semibold text-[var(--brand-primary)] tabular-nums">
                  {formatPrice(activeTrackedOrder.total)}
                </span>
              </div>
            </div>

            <p className="text-xs text-[var(--brand-text-muted)] pt-2 border-t border-[var(--brand-border)]">
              Enjoy your order from {branding.businessName}.
            </p>
          </div>
        )}
      </main>

      {/* Item Customizer Modal */}
      {customizingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[var(--brand-text)]/45"
            onClick={() => setCustomizingItem(null)}
          />
          <div className="relative z-10 w-full max-w-md bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-2xl shadow-[var(--shadow-elevated)] overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-[var(--brand-border)] flex items-center justify-between">
              <div>
                <h3 className="font-heading text-sm font-semibold text-[var(--brand-text)]">
                  {customizingItem.name}
                </h3>
                <p className="text-[11px] text-[var(--brand-text-muted)] mt-0.5">
                  {customizingItem.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizingItem(null)}
                className="p-1.5 rounded-lg text-[var(--brand-text-muted)] hover:bg-[var(--brand-bg)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              {customizingItem.sizes && customizingItem.sizes.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-semibold text-[var(--brand-text-muted)] uppercase tracking-wider text-[11px]">
                    Select Size
                  </h4>
                  <div className="grid grid-cols-2 gap-2">
                    {customizingItem.sizes.map((size) => {
                      const active = selectedSize === size.name;
                      return (
                        <button
                          key={size.id}
                          type="button"
                          onClick={() => handleSizeChange(size.name, size.price)}
                          className={cn(
                            'p-2.5 rounded-lg border text-left transition-colors cursor-pointer flex justify-between',
                            active
                              ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 text-[var(--brand-primary-dark)]'
                              : 'border-[var(--brand-border)] bg-[var(--brand-surface)] text-[var(--brand-text)]',
                          )}
                        >
                          <span className="font-medium">{size.name}</span>
                          <span className="tabular-nums">{formatPrice(size.price)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {customizingItem.modifierGroups?.map((group) => (
                <div key={group.id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-[var(--brand-text-muted)] uppercase tracking-wider text-[11px]">
                      {group.name}
                    </h4>
                    {group.required && (
                      <span className="text-[10px] font-medium text-[var(--brand-primary)]">Required</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {group.options.map((opt) => {
                      const selected = selectedModifiers.some((m) => m.optionId === opt.id);
                      const isSingle = group.maxSelection === 1;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            handleModifierToggle(
                              group.name,
                              group.id,
                              opt.id,
                              opt.name,
                              opt.price,
                              isSingle,
                            )
                          }
                          className={cn(
                            'w-full px-3 py-2 rounded-lg border flex items-center justify-between cursor-pointer transition-colors',
                            selected
                              ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/10'
                              : 'border-[var(--brand-border)] bg-[var(--brand-surface)]',
                          )}
                        >
                          <span className="flex items-center gap-2 font-medium text-[var(--brand-text)]">
                            {selected && <Check className="h-3.5 w-3.5 text-[var(--brand-primary)]" />}
                            {opt.name}
                          </span>
                          {opt.price > 0 && (
                            <span className="text-[var(--brand-text-muted)] tabular-nums">
                              +{formatPrice(opt.price)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div>
                <h4 className="font-semibold text-[var(--brand-text-muted)] uppercase tracking-wider text-[11px] mb-1.5">
                  Special Instructions
                </h4>
                <textarea
                  rows={2}
                  value={itemNotes}
                  onChange={(e) => setItemNotes(e.target.value)}
                  placeholder="Optional dietary notes or preparation requests"
                  className="w-full px-3 py-2 border border-[var(--brand-border)] rounded-lg bg-[var(--brand-bg)]/40 text-xs text-[var(--brand-text)] outline-none focus:border-[var(--brand-primary)]"
                />
              </div>
            </div>

            <div className="p-4 border-t border-[var(--brand-border)] bg-[var(--brand-bg)]/45 flex items-center justify-between gap-3">
              <div className="inline-flex items-center border border-[var(--brand-border)] rounded-lg bg-[var(--brand-surface)]">
                <button
                  type="button"
                  onClick={() => setItemQuantity((q) => Math.max(1, q - 1))}
                  className="p-2 text-[var(--brand-text)] hover:bg-[var(--brand-bg)] cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="px-3 text-xs font-semibold tabular-nums">{itemQuantity}</span>
                <button
                  type="button"
                  onClick={() => setItemQuantity((q) => q + 1)}
                  className="p-2 text-[var(--brand-text)] hover:bg-[var(--brand-bg)] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <Button type="button" onClick={handleAddToCart} className="flex-1">
                Add to Bag · {formatPrice(calculateSinglePrice() * itemQuantity)}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Cart Drawer */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-[var(--brand-text)]/45" onClick={() => setIsCartOpen(false)} />
          <div className="relative z-10 w-full max-w-md bg-[var(--brand-surface)] border-l border-[var(--brand-border)] shadow-[var(--shadow-elevated)] flex flex-col h-full">
            <div className="px-5 py-4 border-b border-[var(--brand-border)] flex items-center justify-between">
              <h3 className="font-heading text-sm font-semibold text-[var(--brand-text)]">
                Your Order
              </h3>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="p-1.5 rounded-lg text-[var(--brand-text-muted)] hover:bg-[var(--brand-bg)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handlePlaceOrder} className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {cart.length === 0 ? (
                <div className="py-12 text-center text-[var(--brand-text-muted)]">
                  Your bag is empty. Select items from the menu to begin.
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {cart.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-bg)]/35 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--brand-text)] truncate">{item.name}</p>
                          <p className="text-[11px] text-[var(--brand-text-muted)] tabular-nums">
                            {formatPrice(item.price)} each
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item.id, -1)}
                            className="p-1 border border-[var(--brand-border)] rounded bg-[var(--brand-surface)] cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-5 text-center font-medium tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(item.id, 1)}
                            className="p-1 border border-[var(--brand-border)] rounded bg-[var(--brand-surface)] cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.id)}
                            className="p-1 text-[var(--status-danger)] hover:underline cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Order Method */}
                  <div className="space-y-2">
                    <p className="font-semibold text-[var(--brand-text-muted)] uppercase tracking-wider text-[11px]">
                      Order Method
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(['Pickup', 'Dine-in'] as OrderType[]).map((method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setOrderType(method)}
                          className={cn(
                            'p-2.5 rounded-lg border flex items-center justify-center gap-1.5 font-medium cursor-pointer',
                            orderType === method
                              ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 text-[var(--brand-primary-dark)]'
                              : 'border-[var(--brand-border)] text-[var(--brand-text)]',
                          )}
                        >
                          <Store className="h-3.5 w-3.5" />
                          {method}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Contact */}
                  <div className="space-y-2.5">
                    <p className="font-semibold text-[var(--brand-text-muted)] uppercase tracking-wider text-[11px]">
                      Contact Details
                    </p>
                    <div className="relative">
                      <User className="h-3.5 w-3.5 text-[var(--brand-text-muted)] absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Full name"
                        className="w-full pl-8 pr-3 py-2 border border-[var(--brand-border)] rounded-lg bg-[var(--brand-surface)] outline-none focus:border-[var(--brand-primary)]"
                      />
                    </div>
                    <div className="relative">
                      <Phone className="h-3.5 w-3.5 text-[var(--brand-text-muted)] absolute left-3 top-2.5" />
                      <input
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="Mobile phone"
                        className="w-full pl-8 pr-3 py-2 border border-[var(--brand-border)] rounded-lg bg-[var(--brand-surface)] outline-none focus:border-[var(--brand-primary)]"
                      />
                    </div>
                    <input
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="Email for receipt (optional)"
                      className="w-full px-3 py-2 border border-[var(--brand-border)] rounded-lg bg-[var(--brand-surface)] outline-none focus:border-[var(--brand-primary)]"
                    />
                  </div>

                  {/* Tip */}
                  <div className="space-y-2">
                    <p className="font-semibold text-[var(--brand-text-muted)] uppercase tracking-wider text-[11px]">
                      Tip
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(['none', '5%', '10%', '15%', 'custom'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setTipOption(opt)}
                          className={cn(
                            'px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer',
                            tipOption === opt
                              ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)] text-[var(--brand-on-primary)]'
                              : 'border-[var(--brand-border)] text-[var(--brand-text)]',
                          )}
                        >
                          {opt === 'none' ? 'No tip' : opt === 'custom' ? 'Custom' : opt}
                        </button>
                      ))}
                    </div>
                    {tipOption === 'custom' && (
                      <input
                        type="number"
                        step="0.50"
                        min="0"
                        value={customTipAmount}
                        onChange={(e) => setCustomTipAmount(e.target.value)}
                        placeholder="Custom tip amount"
                        className="w-full px-3 py-2 border border-[var(--brand-border)] rounded-lg bg-[var(--brand-surface)] outline-none focus:border-[var(--brand-primary)]"
                      />
                    )}
                  </div>

                  {/* Promo */}
                  <div className="space-y-2">
                    <p className="font-semibold text-[var(--brand-text-muted)] uppercase tracking-wider text-[11px]">
                      Promo Code
                    </p>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Tag className="h-3.5 w-3.5 text-[var(--brand-text-muted)] absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value)}
                          placeholder="e.g. WELCOME10"
                          className="w-full pl-8 pr-3 py-2 border border-[var(--brand-border)] rounded-lg bg-[var(--brand-surface)] uppercase outline-none focus:border-[var(--brand-primary)]"
                        />
                      </div>
                      <Button type="button" variant="outline" onClick={handleApplyCoupon}>
                        Apply
                      </Button>
                    </div>
                    {couponError && (
                      <p className="text-[11px] text-[var(--status-danger)] flex items-center gap-1">
                        <AlertCircle className="h-3.5 w-3.5" />
                        {couponError}
                      </p>
                    )}
                  </div>

                  {/* Payment */}
                  <div className="space-y-2">
                    <p className="font-semibold text-[var(--brand-text-muted)] uppercase tracking-wider text-[11px]">
                      Payment Method
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(['card', 'cash'] as const).map((method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setPaymentMethod(method)}
                          className={cn(
                            'p-2.5 rounded-lg border font-medium capitalize cursor-pointer',
                            paymentMethod === method
                              ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 text-[var(--brand-primary-dark)]'
                              : 'border-[var(--brand-border)] text-[var(--brand-text)]',
                          )}
                        >
                          {method === 'card' ? 'Pay by Card' : 'Pay at Counter'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Totals */}
                  <div className="border-t border-[var(--brand-border)] pt-3 space-y-1.5">
                    <div className="flex justify-between text-[var(--brand-text-muted)]">
                      <span>Subtotal</span>
                      <span className="tabular-nums">{formatPrice(subtotal)}</span>
                    </div>
                    {discountAmount > 0 && (
                      <div className="flex justify-between text-[var(--status-success)]">
                        <span>Discount</span>
                        <span className="tabular-nums">-{formatPrice(discountAmount)}</span>
                      </div>
                    )}
                    {tipAmount > 0 && (
                      <div className="flex justify-between text-[var(--brand-text-muted)]">
                        <span>Tip</span>
                        <span className="tabular-nums">{formatPrice(tipAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-semibold text-sm pt-2 border-t border-[var(--brand-border)]">
                      <span>Total</span>
                      <span className="text-[var(--brand-primary)] tabular-nums">
                        {formatPrice(grandTotal)}
                      </span>
                    </div>
                  </div>

                  <Button type="submit" size="lg" className="w-full">
                    Place Order · {formatPrice(grandTotal)}
                  </Button>
                </>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
