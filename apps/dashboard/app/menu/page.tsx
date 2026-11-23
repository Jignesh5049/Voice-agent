'use client';

import React, { useState } from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pagination } from '@/components/ui/Pagination';
import { Dropdown } from '@/components/ui/Dropdown';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { MenuCsvImport } from '@/components/MenuCsvImport';
import { useBranding } from '@/components/BrandingProvider';
import { toast } from '@/hooks/use-toast';
import { formatPrice, cn } from '@/lib/utils';
import { MenuItem, ModifierGroup, ProductVariant } from '@/types';
import {
  Plus,
  Search,
  Edit,
  Trash2,
  UtensilsCrossed,
  AlertCircle,
  X,
  Layers,
  DollarSign,
  Settings2,
  Calendar,
  SlidersHorizontal,
  FolderOpen,
  Image as ImageIcon,
} from 'lucide-react';
import { z } from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { menuService } from '@/services/menu';

const menuItemSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  description: z.string().min(10, 'Description must be at least 10 characters'),
  price: z.number().positive('Price must be a positive number'),
  category: z.string().min(1, 'Category is required'),
  prepTime: z.number().min(1, 'Prep time must be at least 1 minute'),
  status: z.enum(['Available', 'Out of Stock', 'Archived']),
  sku: z.string().min(3, 'SKU must be at least 3 characters'),
});

type FormErrors = Partial<Record<keyof z.infer<typeof menuItemSchema>, string>>;

export default function MenuPage() {
  const queryClient = useQueryClient();
  const { branding } = useBranding();
  const [showImport, setShowImport] = useState(false);

  const { data: menuItems = [] } = useQuery({
    queryKey: ['menu'],
    queryFn: () => menuService.getMenuItems(),
  });

  const categories = React.useMemo(() => {
    const seen: string[] = [];
    for (const item of menuItems) {
      if (item.category && !seen.includes(item.category)) seen.push(item.category);
    }
    return ['All', ...seen];
  }, [menuItems]);

  const toggleAvailabilityMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      menuService.toggleAvailability(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      toast('Status updated', {
        description: 'Menu item availability updated.',
        type: 'success',
      });
    },
  });

  const saveItemMutation = useMutation({
    mutationFn: (itemPayload: MenuItem) => {
      const fullDesc = formIngredients
        ? `${itemPayload.description}\n\nIngredients: ${formIngredients}`
        : itemPayload.description;

      if (drawerMode === 'add') {
        return menuService.addMenuItem({
          categoryName: itemPayload.category,
          name: itemPayload.name,
          description: fullDesc,
          price: itemPayload.price,
          imageUrl: itemPayload.image || undefined,
          isAvailable: itemPayload.status === 'Available',
        });
      }
      return menuService.updateMenuItem(itemPayload.id, {
        categoryName: itemPayload.category,
        name: itemPayload.name,
        description: fullDesc,
        price: itemPayload.price,
        imageUrl: itemPayload.image,
        isAvailable: itemPayload.status === 'Available',
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      toast('Product saved', {
        description: 'Menu item saved successfully.',
        type: 'success',
      });
      setIsDrawerOpen(false);
      resetForm();
    },
    onError: (err: unknown) => {
      toast('Save failed', {
        description: err instanceof Error ? err.message : 'Could not save menu item.',
        type: 'error',
      });
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: (id: string) => menuService.deleteMenuItem(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['menu'] });
      toast('Product deleted', {
        description: 'Menu item removed from catalog.',
        type: 'success',
      });
    },
    onError: (err: unknown) => {
      toast('Delete failed', {
        description: err instanceof Error ? err.message : 'Could not delete item.',
        type: 'error',
      });
    },
  });

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Available' | 'Out of Stock' | 'Archived'>('All');
  const [sortBy, setSortBy] = useState<'name-asc' | 'name-desc' | 'price-asc' | 'price-desc' | 'prep-time'>('name-asc');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 18;

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'add' | 'edit'>('add');
  const [activeTab, setActiveTab] = useState<'general' | 'pricing' | 'variants' | 'publishing'>('general');
  const [currentItem, setCurrentItem] = useState<MenuItem | null>(null);

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);

  const [formName, setFormName] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formPrepTime, setFormPrepTime] = useState('10');
  const [formStatus, setFormStatus] = useState<'Available' | 'Out of Stock' | 'Archived'>('Available');
  const [formTags, setFormTags] = useState('');
  const [formIngredients, setFormIngredients] = useState('');

  const [formTaxCategory, setFormTaxCategory] = useState<'Standard' | 'Zero Rated' | 'Exempt'>('Standard');
  const [formCurrentStock, setFormCurrentStock] = useState('100');
  const [formLowStockAlert, setFormLowStockAlert] = useState('10');
  const [formIngredientTracking, setFormIngredientTracking] = useState(false);
  const [formAutoOutOfStock, setFormAutoOutOfStock] = useState(false);

  const [formSizes, setFormSizes] = useState<ProductVariant[]>([]);
  const [newSizeName, setNewSizeName] = useState('');
  const [newSizePrice, setNewSizePrice] = useState('');

  const [formModifiers, setFormModifiers] = useState<ModifierGroup[]>([]);
  const [newModName, setNewModName] = useState('');
  const [newModRequired, setNewModRequired] = useState(false);
  const [newModMin, setNewModMin] = useState('1');
  const [newModMax, setNewModMax] = useState('1');
  const [newModOptionsText, setNewModOptionsText] = useState('');

  const [formAvailability, setFormAvailability] = useState<string[]>([
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ]);
  const [formTimeSlots, setFormTimeSlots] = useState('11:00-20:00');
  const [errors, setErrors] = useState<FormErrors>({});

  const resetForm = () => {
    setFormName('');
    setFormSku('');
    setFormDescription('');
    setFormPrice('');
    setFormCategory(categories[1] || 'Main Plates');
    setIsCustomCategory(categories.length <= 1);
    setFormImageUrl('');
    setFormPrepTime('10');
    setFormStatus('Available');
    setFormTags('');
    setFormIngredients('');
    setFormTaxCategory('Standard');
    setFormCurrentStock('100');
    setFormLowStockAlert('10');
    setFormIngredientTracking(false);
    setFormAutoOutOfStock(false);
    setFormSizes([]);
    setNewSizeName('');
    setNewSizePrice('');
    setFormModifiers([]);
    setNewModName('');
    setNewModRequired(false);
    setNewModMin('1');
    setNewModMax('1');
    setNewModOptionsText('');
    setFormAvailability(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    setFormTimeSlots('11:00-20:00');
    setErrors({});
    setActiveTab('general');
  };

  const openEditDrawer = (item: MenuItem) => {
    setCurrentItem(item);
    setDrawerMode('edit');
    setActiveTab('general');
    setFormName(item.name);
    setFormSku(item.sku || `SKU-${item.name.slice(0, 3).toUpperCase()}`);
    setFormDescription(item.description);
    setFormPrice(String(item.price));
    setFormCategory(item.category || categories[1] || 'Main Plates');
    setIsCustomCategory(false);
    setFormImageUrl(item.image || '');
    setFormPrepTime(String(item.prepTime));
    setFormStatus(item.status);
    setFormTags(item.tags ? item.tags.join(', ') : '');
    setFormIngredients('');
    setFormTaxCategory(item.taxCategory || 'Standard');
    setFormCurrentStock(String(item.currentStock ?? 100));
    setFormLowStockAlert(String(item.lowStockAlert ?? 10));
    setFormIngredientTracking(item.ingredientTracking || false);
    setFormAutoOutOfStock(item.autoOutOfStock || false);
    setFormSizes(item.sizes || []);
    setFormModifiers(item.modifierGroups || []);
    setFormAvailability(
      item.dailyAvailability || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
    );
    setFormTimeSlots(item.availableTimeSlots ? item.availableTimeSlots.join(', ') : '11:00-20:00');
    setErrors({});
    setIsDrawerOpen(true);
  };

  const handleAddSize = () => {
    if (!newSizeName || !newSizePrice) return;
    setFormSizes([
      ...formSizes,
      { id: `sz-${Date.now()}`, name: newSizeName, price: Number(newSizePrice) },
    ]);
    setNewSizeName('');
    setNewSizePrice('');
  };

  const handleAddModifierGroup = () => {
    if (!newModName || !newModOptionsText) return;
    const parsedOptions = newModOptionsText.split(',').map((part, idx) => {
      const [optName, priceStr] = part.split(':');
      return {
        id: `opt-${idx}-${Date.now()}`,
        name: optName.trim(),
        price: Number(priceStr?.trim() || 0),
      };
    });
    setFormModifiers([
      ...formModifiers,
      {
        id: `mod-${Date.now()}`,
        name: newModName,
        required: newModRequired,
        minSelection: Number(newModMin),
        maxSelection: Number(newModMax),
        options: parsedOptions,
      },
    ]);
    setNewModName('');
    setNewModRequired(false);
    setNewModMin('1');
    setNewModMax('1');
    setNewModOptionsText('');
  };

  const handleToggleDay = (day: string) => {
    setFormAvailability((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  const validateForm = (): boolean => {
    const result = menuItemSchema.safeParse({
      name: formName,
      sku: formSku || `SKU-${Date.now()}`,
      description: formDescription,
      price: Number(formPrice),
      category: formCategory,
      prepTime: Number(formPrepTime),
      status: formStatus,
    });
    if (!result.success) {
      const fieldErrors: FormErrors = {};
      result.error.issues.forEach((err) => {
        const path = err.path[0] as keyof z.infer<typeof menuItemSchema>;
        fieldErrors[path] = err.message;
      });
      setErrors(fieldErrors);
      setActiveTab('general');
      return false;
    }
    setErrors({});
    return true;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    const tagsArr = formTags ? formTags.split(',').map((t) => t.trim()).filter(Boolean) : [];
    const timeSlotsArr = formTimeSlots
      ? formTimeSlots.split(',').map((s) => s.trim()).filter(Boolean)
      : ['11:00-20:00'];

    const itemPayload: MenuItem = {
      id: drawerMode === 'edit' && currentItem ? currentItem.id : `menu-item-${Date.now()}`,
      name: formName,
      sku: formSku,
      description: formDescription,
      price: Number(formPrice),
      category: formCategory,
      prepTime: Number(formPrepTime),
      status: formStatus,
      image: formImageUrl.trim(),
      tags: tagsArr,
      taxCategory: formTaxCategory,
      currentStock: Number(formCurrentStock) || 100,
      lowStockAlert: Number(formLowStockAlert) || 10,
      ingredientTracking: formIngredientTracking,
      autoOutOfStock: formAutoOutOfStock,
      sizes: formSizes.length > 0 ? formSizes : undefined,
      modifierGroups: formModifiers.length > 0 ? formModifiers : undefined,
      dailyAvailability: formAvailability,
      availableTimeSlots: timeSlotsArr,
      sortOrder: currentItem ? currentItem.sortOrder : 0,
      featured: currentItem ? currentItem.featured : false,
      popular: currentItem ? currentItem.popular : false,
      newItem: currentItem ? currentItem.newItem : false,
      recommended: currentItem ? currentItem.recommended : false,
    };

    saveItemMutation.mutate(itemPayload);
  };

  const handleBulkArchive = async () => {
    if (selectedIds.length === 0) return;
    const results = await Promise.allSettled(
      selectedIds.map((id) => menuService.toggleAvailability(id, 'Out of Stock')),
    );
    const failed = results.filter((r) => r.status === 'rejected').length;
    queryClient.invalidateQueries({ queryKey: ['menu'] });

    if (failed === 0) {
      toast('Items marked unavailable', {
        description: `${selectedIds.length} item${selectedIds.length === 1 ? '' : 's'} taken off sale.`,
        type: 'success',
      });
    } else {
      toast('Some items could not be updated', {
        description: `${results.length - failed} of ${results.length} updated. ${failed} failed.`,
        type: 'warning',
      });
    }
    setSelectedIds([]);
  };

  const handleBulkDelete = () => {
    if (selectedIds.length === 0) return;
    selectedIds.forEach((id) => deleteItemMutation.mutate(id));
    setSelectedIds([]);
  };

  const triggerDelete = (id: string) => {
    setItemToDelete(id);
    setIsDeleteDialogOpen(true);
  };

  const confirmDeleteSingle = () => {
    if (itemToDelete) {
      deleteItemMutation.mutate(itemToDelete);
      setIsDeleteDialogOpen(false);
      setItemToDelete(null);
    }
  };

  const handleToggleSelectRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const filteredAndSortedItems = menuItems
    .filter((item) => {
      const matchesSearch =
        item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.sku && item.sku.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesCategory = selectedCategory === 'All' || item.category === selectedCategory;
      const matchesStatus =
        statusFilter === 'All' ? true : item.status === statusFilter;

      return matchesSearch && matchesCategory && matchesStatus;
    })
    .sort((a, b) => {
      if (sortBy === 'name-asc') return a.name.localeCompare(b.name);
      if (sortBy === 'name-desc') return b.name.localeCompare(a.name);
      if (sortBy === 'price-asc') return a.price - b.price;
      if (sortBy === 'price-desc') return b.price - a.price;
      if (sortBy === 'prep-time') return a.prepTime - b.prepTime;
      return 0;
    });

  const totalPages = Math.ceil(filteredAndSortedItems.length / itemsPerPage);
  const paginatedItems = filteredAndSortedItems.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage,
  );

  return (
    <div className="flex-1 w-full max-w-full min-h-0 p-4 sm:p-6 flex flex-col gap-5 relative bg-[var(--brand-bg)]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shrink-0">
        <div>
          <h2 className="font-heading text-xl font-semibold tracking-tight text-[var(--brand-text)]">
            Menu catalog
          </h2>
          <p className="text-xs text-[var(--brand-text-muted)] mt-0.5">
            Manage {branding.businessName} categories, items, pricing, and modifier options.
          </p>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[var(--brand-surface)] border border-[var(--brand-border)] hover:bg-[var(--brand-bg)] text-[var(--brand-text)] font-medium rounded-lg text-xs transition-colors cursor-pointer"
          >
            {showImport ? 'Close import' : 'Import CSV'}
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setDrawerMode('add');
              setIsDrawerOpen(true);
            }}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-dark)] text-[var(--brand-on-primary)] font-medium rounded-lg text-xs transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add product
          </button>
        </div>
      </div>

      {showImport && (
        <MenuCsvImport onImported={() => queryClient.invalidateQueries({ queryKey: ['menu'] })} />
      )}

      {/* Filter Toolbar */}
      <div className="bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-3 shadow-[var(--shadow-card)] space-y-2.5 shrink-0">
        <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center">
          <div className="relative flex-1">
            <Search className="absolute inset-y-0 left-3 my-auto h-3.5 w-3.5 text-[var(--brand-text-muted)]" />
            <input
              type="text"
              placeholder="Search by item name, description, or identifier"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--brand-bg)]/55 border border-[var(--brand-border)] rounded-lg text-[var(--brand-text)] placeholder:text-[var(--brand-text-muted)] focus:bg-[var(--brand-surface)] transition-colors"
            />
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <Dropdown
              value={statusFilter}
              onChange={(val) => {
                setStatusFilter(val);
                setCurrentPage(1);
              }}
              options={[
                { value: 'All', label: 'All statuses' },
                { value: 'Available', label: 'Available' },
                { value: 'Out of Stock', label: 'Out of stock' },
                { value: 'Archived', label: 'Archived' },
              ]}
              icon={SlidersHorizontal}
              className="flex-1 sm:flex-initial"
            />

            <Dropdown
              value={sortBy}
              onChange={(val) => setSortBy(val)}
              options={[
                { value: 'name-asc', label: 'Name (A-Z)' },
                { value: 'name-desc', label: 'Name (Z-A)' },
                { value: 'price-asc', label: 'Price (Low-High)' },
                { value: 'price-desc', label: 'Price (High-Low)' },
                { value: 'prep-time', label: 'Prep time' },
              ]}
              prefix="Sort: "
              className="flex-1 sm:flex-initial"
            />
          </div>
        </div>

        <div className="border-t border-[var(--brand-border)] pt-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  setCurrentPage(1);
                }}
                className={cn(
                  'px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap border cursor-pointer',
                  selectedCategory === cat
                    ? 'bg-[color-mix(in_srgb,var(--brand-primary)_10%,transparent)] text-[var(--brand-primary-dark)] border-[var(--brand-primary)]/30'
                    : 'text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] border-transparent hover:bg-[var(--brand-bg)]',
                )}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bulk Selection Bar */}
      {selectedIds.length > 0 && (
        <div className="flex items-center justify-between bg-[var(--brand-primary-dark)] text-[var(--brand-on-dark)] px-4 py-3 rounded-xl shadow-[var(--shadow-card)] text-xs font-medium shrink-0 animate-fade-in">
          <span className="tabular-nums">{selectedIds.length} items selected</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleBulkArchive}
              className="px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded-lg text-white transition-colors cursor-pointer"
            >
              Mark unavailable
            </button>
            <button
              type="button"
              onClick={handleBulkDelete}
              className="px-3 py-1.5 bg-[var(--status-danger)] hover:opacity-90 rounded-lg text-white transition-colors cursor-pointer"
            >
              Delete selected
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              aria-label="Clear selection"
              className="p-1 hover:bg-white/10 rounded cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Products Grid */}
      {filteredAndSortedItems.length === 0 ? (
        <div className="flex-1 bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl flex items-center justify-center p-6 shrink-0">
          <EmptyState
            icon={FolderOpen}
            title="No products found"
            description="Try adjusting your search keywords, category filters, or availability selection."
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col justify-between min-h-0 overflow-hidden gap-4 w-full max-w-full">
          <div className="flex-1 overflow-y-auto overflow-x-hidden pr-1 w-full max-w-full">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 pb-2 w-full max-w-full">
              {paginatedItems.map((item) => {
                const isChecked = selectedIds.includes(item.id);
                const isOutOfStock = item.status === 'Out of Stock';

                return (
                  <div
                    key={item.id}
                    className={cn(
                      'bg-[var(--brand-surface)] border border-[var(--brand-border)] rounded-xl p-4 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-elevated)] transition-all flex flex-col justify-between group relative',
                      isChecked && 'border-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)]',
                    )}
                  >
                    {/* Selection Checkbox */}
                    <div className="absolute top-6 right-6 z-10">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleSelectRow(item.id)}
                        aria-label={`Select ${item.name}`}
                        className="rounded border-[var(--brand-border)] accent-[var(--brand-primary)] h-4 w-4 bg-[var(--brand-surface)] cursor-pointer"
                      />
                    </div>

                    <div className="flex flex-col gap-3">
                      {/* Image Container */}
                      <div className="relative h-40 w-full bg-[var(--brand-bg)] rounded-lg overflow-hidden border border-[var(--brand-border)] shrink-0">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-[var(--brand-bg)] text-[var(--brand-text-muted)]">
                            <UtensilsCrossed className="h-6 w-6 stroke-[1.5]" />
                            <span className="text-[11px] font-medium">No photo</span>
                          </div>
                        )}

                        {item.category && (
                          <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--brand-surface)]/95 text-[var(--brand-primary-dark)] border border-[var(--brand-border)] shadow-xs">
                            {item.category}
                          </span>
                        )}

                        {isOutOfStock && (
                          <div className="absolute inset-0 bg-[var(--brand-text)]/45 flex items-center justify-center">
                            <span className="bg-[var(--brand-surface)] border border-[var(--brand-border)] text-[var(--brand-text)] font-semibold px-3 py-1 rounded-md text-[11px]">
                              Out of stock
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Details */}
                      <div className="flex flex-col gap-1.5">
                        <div className="flex justify-between items-start gap-2">
                          <div className="min-w-0">
                            <h3
                              className="font-heading font-semibold text-[var(--brand-text)] text-sm leading-snug line-clamp-2"
                              title={item.name}
                            >
                              {item.name}
                            </h3>
                            {item.description && (
                              <p className="text-xs text-[var(--brand-text-muted)] line-clamp-2 mt-0.5">
                                {item.description}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditDrawer(item)}
                              className="p-1.5 text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--brand-bg)] rounded-lg transition-colors cursor-pointer"
                              title="Edit item"
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => triggerDelete(item.id)}
                              className="p-1.5 text-[var(--brand-text-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] rounded-lg transition-colors cursor-pointer"
                              title="Delete item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="text-base font-semibold text-[var(--brand-primary-dark)] tabular-nums mt-0.5">
                          {item.sizes && item.sizes.length > 0 && (
                            <span className="text-[11px] text-[var(--brand-text-muted)] font-normal mr-1">
                              From
                            </span>
                          )}
                          {formatPrice(item.price)}
                        </div>
                      </div>
                    </div>

                    {/* Availability Row */}
                    <div className="flex items-center justify-between border-t border-[var(--brand-border)] pt-3 text-xs mt-3">
                      <span className="text-[var(--brand-text-muted)] font-medium">
                        {item.status === 'Available' ? 'Available for ordering' : 'Unavailable'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          toggleAvailabilityMutation.mutate({ id: item.id, status: item.status })
                        }
                        disabled={item.status === 'Archived'}
                        aria-label={`Toggle availability for ${item.name}`}
                        className={cn(
                          'w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 relative cursor-pointer',
                          item.status === 'Available'
                            ? 'bg-[var(--brand-primary)]'
                            : 'bg-[var(--brand-border)]',
                          item.status === 'Archived' && 'opacity-50 cursor-not-allowed',
                        )}
                      >
                        <span
                          className={cn(
                            'block w-4 h-4 rounded-full bg-white shadow-xs transition-transform',
                            item.status === 'Available' ? 'translate-x-4' : 'translate-x-0',
                          )}
                        />
                      </button>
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
              totalItems={filteredAndSortedItems.length}
              itemsPerPage={itemsPerPage}
            />
          </div>
        </div>
      )}

      {/* Product Editor Drawer */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 overflow-hidden text-xs" role="dialog" aria-modal="true">
          <div
            className="absolute inset-0 bg-[var(--brand-text)]/45 transition-opacity"
            onClick={() => setIsDrawerOpen(false)}
          />

          <div className="absolute inset-y-0 right-0 max-w-full flex pl-8 sm:pl-10">
            <div className="w-screen max-w-2xl bg-[var(--brand-surface)] border-l border-[var(--brand-border)] flex flex-col shadow-[var(--shadow-elevated)]">
              <div className="px-6 py-4 border-b border-[var(--brand-border)] flex items-center justify-between bg-[var(--brand-bg)]/45">
                <div>
                  <h3 className="font-heading text-sm font-semibold text-[var(--brand-text)]">
                    {drawerMode === 'add' ? 'Add menu item' : 'Edit menu item'}
                  </h3>
                  <p className="text-[11px] text-[var(--brand-text-muted)] mt-0.5">
                    Configure catalog details, pricing, images, and modifiers.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  aria-label="Close drawer"
                  className="p-1.5 rounded-lg border border-[var(--brand-border)] bg-[var(--brand-surface)] text-[var(--brand-text-muted)] hover:text-[var(--brand-text)] transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex border-b border-[var(--brand-border)] px-6 bg-[var(--brand-surface)] shrink-0 overflow-x-auto">
                {(
                  [
                    { id: 'general', label: 'General', icon: Layers },
                    { id: 'pricing', label: 'Pricing & Stock', icon: DollarSign },
                    { id: 'variants', label: 'Variants & Modifiers', icon: Settings2 },
                    { id: 'publishing', label: 'Publishing', icon: Calendar },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={cn(
                        'flex items-center gap-1.5 px-4 py-3 border-b-2 font-medium text-xs whitespace-nowrap transition-colors cursor-pointer',
                        isActive
                          ? 'border-[var(--brand-primary)] text-[var(--brand-primary-dark)]'
                          : 'border-transparent text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]',
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6 text-[var(--brand-text)]">
                {activeTab === 'general' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2">
                        <label className="block font-medium mb-1">Product title *</label>
                        <input
                          type="text"
                          required
                          value={formName}
                          onChange={(e) => setFormName(e.target.value)}
                          placeholder="e.g. Herb Roasted Half Chicken"
                          className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] transition-colors"
                        />
                        {errors.name && (
                          <p className="text-[11px] text-[var(--status-danger)] mt-1 flex items-center gap-1">
                            <AlertCircle className="h-3 w-3" /> {errors.name}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block font-medium mb-1">SKU / Code *</label>
                        <input
                          type="text"
                          required
                          value={formSku}
                          onChange={(e) => setFormSku(e.target.value)}
                          placeholder="e.g. MAIN-CHICK-01"
                          className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] transition-colors"
                        />
                        {errors.sku && (
                          <p className="text-[11px] text-[var(--status-danger)] mt-1 flex items-center gap-1">
                            <AlertCircle className="h-3 w-3" /> {errors.sku}
                          </p>
                        )}
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block font-medium">Category *</label>
                          {categories.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setIsCustomCategory((v) => !v)}
                              className="text-[11px] text-[var(--brand-primary)] hover:underline cursor-pointer"
                            >
                              {isCustomCategory ? 'Choose existing' : '+ New category'}
                            </button>
                          )}
                        </div>
                        {isCustomCategory || categories.length <= 1 ? (
                          <input
                            type="text"
                            required
                            value={formCategory}
                            onChange={(e) => setFormCategory(e.target.value)}
                            placeholder="e.g. Signature Plates"
                            className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] transition-colors"
                          />
                        ) : (
                          <select
                            value={formCategory}
                            onChange={(e) => setFormCategory(e.target.value)}
                            className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] transition-colors"
                          >
                            {categories.slice(1).map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-medium mb-1">Image URL (optional)</label>
                        <div className="relative">
                          <ImageIcon className="absolute inset-y-0 left-3 my-auto h-3.5 w-3.5 text-[var(--brand-text-muted)]" />
                          <input
                            type="url"
                            value={formImageUrl}
                            onChange={(e) => setFormImageUrl(e.target.value)}
                            placeholder="https://cdn.example.com/dishes/plate.jpg"
                            className="w-full border border-[var(--brand-border)] rounded-lg py-2.5 pl-9 pr-3 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] transition-colors"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-medium mb-1">Tags (comma-separated)</label>
                        <input
                          type="text"
                          value={formTags}
                          onChange={(e) => setFormTags(e.target.value)}
                          placeholder="e.g. Signature, Gluten-free option, Chef's choice"
                          className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] transition-colors"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-medium mb-1">Description *</label>
                        <textarea
                          rows={4}
                          required
                          value={formDescription}
                          onChange={(e) => setFormDescription(e.target.value)}
                          placeholder="Describe preparation, accompaniments, and dietary notes…"
                          className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] transition-colors resize-none"
                        />
                        {errors.description && (
                          <p className="text-[11px] text-[var(--status-danger)] mt-1 flex items-center gap-1">
                            <AlertCircle className="h-3 w-3" /> {errors.description}
                          </p>
                        )}
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-medium mb-1">Ingredients &amp; allergens</label>
                        <textarea
                          rows={2}
                          value={formIngredients}
                          onChange={(e) => setFormIngredients(e.target.value)}
                          placeholder="e.g. Free-range chicken, garlic jus, seasonal herbs (Contains Dairy)"
                          className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] transition-colors resize-none"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'pricing' && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block font-medium mb-1">Base price ($) *</label>
                        <input
                          type="number"
                          step="0.01"
                          required
                          value={formPrice}
                          onChange={(e) => setFormPrice(e.target.value)}
                          placeholder="18.50"
                          className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] tabular-nums"
                        />
                        {errors.price && (
                          <p className="text-[11px] text-[var(--status-danger)] mt-1 flex items-center gap-1">
                            <AlertCircle className="h-3 w-3" /> {errors.price}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block font-medium mb-1">Tax category</label>
                        <select
                          value={formTaxCategory}
                          onChange={(e) =>
                            setFormTaxCategory(e.target.value as 'Standard' | 'Zero Rated' | 'Exempt')
                          }
                          className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)]"
                        >
                          <option value="Standard">Standard GST (10%)</option>
                          <option value="Zero Rated">Zero Rated (0%)</option>
                          <option value="Exempt">Exempt</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2 bg-[var(--brand-bg)]/55 p-4 rounded-xl border border-[var(--brand-border)] flex items-center justify-between gap-4">
                        <div>
                          <label className="block font-semibold">Item stock availability</label>
                          <p className="text-[11px] text-[var(--brand-text-muted)] mt-0.5">
                            Controls whether this product is currently available across ordering channels.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setFormStatus(formStatus === 'Available' ? 'Out of Stock' : 'Available')
                          }
                          className={cn(
                            'px-3.5 py-2 rounded-lg font-medium text-xs transition-colors flex items-center gap-2 border shrink-0 cursor-pointer',
                            formStatus === 'Available'
                              ? 'bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]'
                              : 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]',
                          )}
                        >
                          <span
                            className={cn(
                              'h-2 w-2 rounded-full',
                              formStatus === 'Available' ? 'bg-[var(--status-success)]' : 'bg-[var(--status-danger)]',
                            )}
                          />
                          {formStatus === 'Available' ? 'In stock' : 'Out of stock'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'variants' && (
                  <div className="space-y-5">
                    <div className="bg-[var(--brand-bg)]/50 border border-[var(--brand-border)] p-4 rounded-xl space-y-4">
                      <div>
                        <h4 className="font-semibold text-xs">Size options</h4>
                        <p className="text-[11px] text-[var(--brand-text-muted)]">
                          Configure portion prices such as Regular or Large.
                        </p>
                      </div>

                      {formSizes.length > 0 && (
                        <div className="space-y-2">
                          {formSizes.map((sz) => (
                            <div
                              key={sz.id}
                              className="flex items-center justify-between bg-[var(--brand-surface)] border border-[var(--brand-border)] p-2.5 rounded-lg"
                            >
                              <span className="font-medium">{sz.name}</span>
                              <div className="flex items-center gap-3">
                                <span className="font-semibold text-[var(--brand-primary-dark)] tabular-nums">
                                  {formatPrice(sz.price)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setFormSizes(formSizes.filter((s) => s.id !== sz.id))}
                                  className="text-[var(--status-danger)] hover:underline font-medium cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Size name (e.g. Large)"
                          value={newSizeName}
                          onChange={(e) => setNewSizeName(e.target.value)}
                          className="flex-1 border border-[var(--brand-border)] rounded-lg p-2 bg-[var(--brand-surface)]"
                        />
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Price ($)"
                          value={newSizePrice}
                          onChange={(e) => setNewSizePrice(e.target.value)}
                          className="w-24 border border-[var(--brand-border)] rounded-lg p-2 bg-[var(--brand-surface)] tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={handleAddSize}
                          className="px-3 py-2 bg-[var(--brand-primary-dark)] text-[var(--brand-on-dark)] font-medium rounded-lg hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
                        >
                          Add option
                        </button>
                      </div>
                    </div>

                    <div className="bg-[var(--brand-bg)]/50 border border-[var(--brand-border)] p-4 rounded-xl space-y-4">
                      <div>
                        <h4 className="font-semibold text-xs">Modifier customizations</h4>
                        <p className="text-[11px] text-[var(--brand-text-muted)]">
                          Attach sauce choices, sides, or protein selections.
                        </p>
                      </div>

                      {formModifiers.length > 0 && (
                        <div className="space-y-3">
                          {formModifiers.map((mod) => (
                            <div
                              key={mod.id}
                              className="bg-[var(--brand-surface)] border border-[var(--brand-border)] p-3 rounded-lg space-y-2"
                            >
                              <div className="flex items-center justify-between border-b border-[var(--brand-border)] pb-1.5">
                                <div>
                                  <span className="font-semibold">{mod.name}</span>
                                  <span className="text-[11px] text-[var(--brand-text-muted)] ml-2">
                                    ({mod.required ? 'Required' : 'Optional'}, {mod.minSelection}–{mod.maxSelection})
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormModifiers(formModifiers.filter((m) => m.id !== mod.id))
                                  }
                                  className="text-[var(--status-danger)] hover:underline font-medium cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {mod.options.map((opt) => (
                                  <span
                                    key={opt.id}
                                    className="bg-[var(--brand-bg)] border border-[var(--brand-border)] px-2 py-0.5 rounded text-[11px]"
                                  >
                                    {opt.name} (+{formatPrice(opt.price)})
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="border-t border-[var(--brand-border)] pt-3 space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <input
                            type="text"
                            placeholder="Group name (e.g. Sauce Selection)"
                            value={newModName}
                            onChange={(e) => setNewModName(e.target.value)}
                            className="col-span-2 border border-[var(--brand-border)] rounded-lg p-2 bg-[var(--brand-surface)]"
                          />
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              id="newModRequired"
                              checked={newModRequired}
                              onChange={(e) => setNewModRequired(e.target.checked)}
                              className="rounded border-[var(--brand-border)] accent-[var(--brand-primary)]"
                            />
                            <label htmlFor="newModRequired" className="font-medium cursor-pointer">
                              Required group
                            </label>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-[var(--brand-text-muted)]">Min–Max:</span>
                            <input
                              type="number"
                              value={newModMin}
                              onChange={(e) => setNewModMin(e.target.value)}
                              className="w-12 border border-[var(--brand-border)] rounded p-1 text-center bg-[var(--brand-surface)] tabular-nums"
                            />
                            <span className="text-[var(--brand-text-muted)]">–</span>
                            <input
                              type="number"
                              value={newModMax}
                              onChange={(e) => setNewModMax(e.target.value)}
                              className="w-12 border border-[var(--brand-border)] rounded p-1 text-center bg-[var(--brand-surface)] tabular-nums"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block font-medium mb-1">
                            Options (format: name:price, comma-separated)
                          </label>
                          <textarea
                            rows={2}
                            placeholder="e.g. House Aioli:0, Herb Butter:1.50, Extra Cheese:2.00"
                            value={newModOptionsText}
                            onChange={(e) => setNewModOptionsText(e.target.value)}
                            className="w-full border border-[var(--brand-border)] rounded-lg p-2 bg-[var(--brand-surface)] resize-none"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={handleAddModifierGroup}
                          className="w-full py-2 bg-[var(--brand-primary-dark)] hover:opacity-90 text-[var(--brand-on-dark)] font-medium rounded-lg text-xs transition-opacity cursor-pointer"
                        >
                          Add modifier group
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'publishing' && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block font-medium mb-1">Prep time (minutes) *</label>
                        <input
                          type="number"
                          required
                          value={formPrepTime}
                          onChange={(e) => setFormPrepTime(e.target.value)}
                          className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)] tabular-nums"
                        />
                        {errors.prepTime && (
                          <p className="text-[11px] text-[var(--status-danger)] mt-1 flex items-center gap-1">
                            <AlertCircle className="h-3 w-3" /> {errors.prepTime}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block font-medium mb-1">Catalog status</label>
                        <select
                          value={formStatus}
                          onChange={(e) =>
                            setFormStatus(e.target.value as 'Available' | 'Out of Stock' | 'Archived')
                          }
                          className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)]"
                        >
                          <option value="Available">Available</option>
                          <option value="Out of Stock">Out of Stock</option>
                          <option value="Archived">Archived</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-medium mb-1.5">Weekly active days</label>
                        <div className="flex flex-wrap gap-2">
                          {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(
                            (day) => {
                              const active = formAvailability.includes(day);
                              return (
                                <button
                                  type="button"
                                  key={day}
                                  onClick={() => handleToggleDay(day)}
                                  className={cn(
                                    'px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer',
                                    active
                                      ? 'bg-[color-mix(in_srgb,var(--brand-primary)_10%,transparent)] border-[var(--brand-primary)]/40 text-[var(--brand-primary-dark)]'
                                      : 'bg-[var(--brand-bg)]/45 border-[var(--brand-border)] text-[var(--brand-text-muted)] hover:text-[var(--brand-text)]',
                                  )}
                                >
                                  {day.slice(0, 3)}
                                </button>
                              );
                            },
                          )}
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-medium mb-1">Daily available time slots</label>
                        <input
                          type="text"
                          value={formTimeSlots}
                          onChange={(e) => setFormTimeSlots(e.target.value)}
                          placeholder="e.g. 11:00-20:00"
                          className="w-full border border-[var(--brand-border)] rounded-lg p-2.5 bg-[var(--brand-bg)]/45 focus:bg-[var(--brand-surface)]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </form>

              <div className="px-6 py-4 border-t border-[var(--brand-border)] flex items-center justify-end gap-2 bg-[var(--brand-bg)]/45">
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="px-4 py-2 border border-[var(--brand-border)] bg-[var(--brand-surface)] rounded-lg text-xs font-medium text-[var(--brand-text)] hover:bg-[var(--brand-bg)] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  className="px-4 py-2 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-dark)] text-[var(--brand-on-primary)] font-medium rounded-lg text-xs transition-colors cursor-pointer"
                >
                  {drawerMode === 'add' ? 'Create product' : 'Save changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onConfirm={confirmDeleteSingle}
        title="Delete product"
        description="Are you sure you want to permanently delete this menu item? This action cannot be undone."
      />
    </div>
  );
}
