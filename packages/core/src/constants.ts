// Shared constants across apps

// Order statuses
export const ORDER_STATUS = {
  RECEIVED: "Received",
  IN_KITCHEN: "In Kitchen",
  READY: "Ready",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
} as const;

// Order types
export const ORDER_TYPE = {
  DELIVERY: "Delivery",
  PICKUP: "Pickup",
  DINE_IN: "Dine-in",
} as const;

// Payment statuses
export const PAYMENT_STATUS = {
  PAID: "Paid",
  UNPAID: "Unpaid",
  REFUNDED: "Refunded",
} as const;

// Loyalty tiers
export const LOYALTY_TIER = {
  NONE: "None",
  BRONZE: "Bronze",
  SILVER: "Silver",
  GOLD: "Gold",
} as const;

// Loyalty tier thresholds
export const LOYALTY_THRESHOLDS = {
  BRONZE: 80,
  SILVER: 150,
  GOLD: 250,
} as const;