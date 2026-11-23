// Shared TypeScript types
// These will be populated as the system grows

export type OrderStatus = "Received" | "In Kitchen" | "Ready" | "Completed" | "Cancelled";
export type OrderType = "Delivery" | "Pickup" | "Dine-in";
export type PaymentStatus = "Paid" | "Unpaid" | "Refunded";
export type RewardStatus = "Gold" | "Silver" | "Bronze" | "None";
export type TaxCategory = "Standard" | "Zero Rated" | "Exempt";

// Re-export domain types from dashboard once stabilized
export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  status: "Available" | "Out of Stock" | "Archived";
  image: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  total: number;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  loyaltyPoints: number;
  rewardStatus: RewardStatus;
}

// Pagination
export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}