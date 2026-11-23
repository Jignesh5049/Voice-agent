export interface ModifierOption {
  id: string;
  name: string;
  price: number;
}

export interface ModifierGroup {
  id: string;
  name: string;
  required: boolean;
  minSelection: number;
  maxSelection: number;
  options: ModifierOption[];
}

export interface ProductVariant {
  id: string;
  name: string; // e.g. "Regular", "Large"
  price: number;
  sku?: string;
  stock?: number;
}

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number; // base price
  category: string;
  status: 'Available' | 'Out of Stock' | 'Archived';
  image: string;
  prepTime: number; // in minutes
  calories?: number;
  sku: string;
  sortOrder: number;
  tags: string[];
  featured: boolean;
  popular: boolean;
  newItem: boolean;
  recommended: boolean;
  taxCategory: 'Standard' | 'Zero Rated' | 'Exempt';
  
  // Customization
  sizes?: ProductVariant[];
  variants?: ProductVariant[];
  modifierGroups?: ModifierGroup[];
  
  // Inventory
  currentStock: number;
  lowStockAlert: number;
  ingredientTracking: boolean;
  autoOutOfStock: boolean;
  availableTimeSlots: string[]; // e.g. ["11:00-20:00"]
  dailyAvailability: string[]; // e.g. ["Monday", "Tuesday", etc.]
}

export interface SelectedModifier {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  price: number;
}

export interface OrderItem {
  id: string;
  menuItemId: string;
  name: string;
  price: number; // checkout price including size/modifiers
  quantity: number;
  selectedSize?: string;
  selectedModifiers?: SelectedModifier[];
  itemNotes?: string;
}

export type OrderStatus = 'Received' | 'In Kitchen' | 'Ready' | 'Completed' | 'Cancelled';
export type OrderType = 'Delivery' | 'Pickup' | 'Dine-in';

export interface Order {
  id: string;
  orderNumber: string;
  invoiceNumber: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress?: string;
  items: OrderItem[];
  specialNotes?: string;
  subtotal: number;
  tax: number;
  deliveryFee: number;
  tipAmount: number;
  couponCode?: string;
  discountAmount: number;
  total: number;
  status: OrderStatus;
  type: OrderType;
  paymentStatus: 'Paid' | 'Unpaid' | 'Refunded';
  refundAmount?: number;
  createdAt: string;
  updatedAt: string;
  estimatedPrepTime: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  ordersCount: number;
  totalSpent: number;
  loyaltyPoints: number;
  rewardStatus: 'Gold' | 'Silver' | 'Bronze' | 'None';
  createdAt: string;
  lastOrderDate: string;
}

export interface RewardRule {
  id: string;
  title: string;
  description: string;
  pointsRequired: number;
  discountValue: number;
  isActive: boolean;
}

export interface RewardHistory {
  id: string;
  customerId: string;
  customerName: string;
  rewardTitle: string;
  pointsDeducted: number;
  redeemedAt: string;
}

export interface OpeningHour {
  day: string;
  open: string;
  close: string;
  isClosed: boolean;
}

export interface PromoCode {
  id: string;
  code: string;
  description: string;
  type: 'discount_percent' | 'discount_amount' | 'free_item';
  value: number;
  freeItemId?: string;
  freeItemName?: string;
  minOrder?: number;
  isActive: boolean;
}

export interface PaymentMethod {
  id: string;
  name: string;
  enabled: boolean;
}

export interface StaffRole {
  id: string;
  name: string;
  permissions: string[];
}

export interface RestaurantSettings {
  name: string;
  phone: string;
  email: string;
  address: string;
  openingHours: OpeningHour[];
  dashboardPassword?: string;
  isOpen?: boolean;
  currentStatus?: string;
  isAutoAccept: boolean;
  smsNotifications: boolean;
  printerEnabled: boolean;
  printerIp: string;
  printerType: 'Thermal' | 'Inkjet';
  loyaltyMultiplier: number;
  
  // New settings parameters
  promoCodes: PromoCode[];
  paymentMethods: PaymentMethod[];
  kitchenSettings: {
    autoPrintTickets: boolean;
    soundAlerts: boolean;
  };
  staffRoles: StaffRole[];
}
