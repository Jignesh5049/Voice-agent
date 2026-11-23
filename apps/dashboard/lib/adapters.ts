import { Order as UIOrder, OrderItem as UIOrderItem, OrderStatus as UIOrderStatus, OrderType as UIOrderType, MenuItem as UIMenuItem, Customer as UICustomer } from "../types";

export function mapBackendStatusToUI(status: string): UIOrderStatus {
  switch (status) {
    case "PENDING":
    case "CONFIRMED":
      return "Received";
    case "PREPARING":
      return "In Kitchen";
    case "READY":
      return "Ready";
    case "COMPLETED":
      return "Completed";
    case "CANCELLED":
      return "Cancelled";
    default:
      return "Received";
  }
}

export function mapUIStatusToBackend(status: string): string {
  switch (status) {
    case "Received":
    case "PENDING":
    case "CONFIRMED":
      return "CONFIRMED";
    case "In Kitchen":
    case "PREPARING":
      return "PREPARING";
    case "Ready":
    case "READY":
      return "READY";
    case "Completed":
    case "COMPLETED":
      return "COMPLETED";
    case "Cancelled":
    case "CANCELLED":
      return "CANCELLED";
    default:
      return status;
  }
}

export function mapBackendTypeToUI(type: string): UIOrderType {
  switch (type) {
    case "DINE_IN":
      return "Dine-in";
    case "TAKEAWAY":
      return "Pickup";
    case "DELIVERY":
      return "Delivery";
    default:
      return "Pickup";
  }
}

export function mapBackendPaymentToUI(status: string): "Paid" | "Unpaid" | "Refunded" {
  switch (status) {
    case "PAID":
      return "Paid";
    case "REFUNDED":
    case "PARTIALLY_REFUNDED":
      return "Refunded";
    case "UNPAID":
    default:
      return "Unpaid";
  }
}

export function mapBackendOrderToUI(raw: any): UIOrder {
  const items: UIOrderItem[] = (raw.items || []).map((item: any) => ({
    id: item.id,
    menuItemId: item.menuItemId,
    name: item.menuItemName || item.name || "Item",
    price: Number(item.unitPrice ?? item.price ?? 0),
    quantity: item.quantity ?? 1,
    itemNotes: item.notes ?? undefined,
    selectedModifiers: (item.modifiers || []).map((m: any) => ({
      groupId: m.modifierGroupId || "",
      groupName: "",
      optionId: m.modifierId || m.id,
      optionName: m.modifierName || m.name,
      price: Number(m.priceAdjustment ?? 0),
    })),
  }));

  return {
    id: raw.id,
    orderNumber: raw.orderNumber || `ORD-${raw.sequenceNumber ?? raw.id.slice(0, 5)}`,
    invoiceNumber: `INV-${raw.sequenceNumber ?? raw.id.slice(0, 5)}`,
    customerName: raw.customerName || "Guest",
    customerPhone: raw.customerPhone || "",
    customerEmail: raw.customerEmail || "",
    items,
    // Backend persists the order-level note as `notes`; the UI reads it as
    // `specialNotes`. This mapping was missing, so every customer note was
    // silently dropped between the API and the dashboard / tracking page.
    specialNotes: raw.notes ?? undefined,
    subtotal: Number(raw.subtotal ?? 0),
    tax: Number(raw.tax ?? 0),
    deliveryFee: 0,
    tipAmount: 0,
    discountAmount: 0,
    total: Number(raw.total ?? 0),
    status: mapBackendStatusToUI(raw.status),
    type: mapBackendTypeToUI(raw.type),
    paymentStatus: mapBackendPaymentToUI(raw.paymentStatus),
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
    estimatedPrepTime: raw.estimatedPrepMinutes ?? 15,
  };
}

export function mapBackendMenuItemToUI(raw: any): UIMenuItem {
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description || "",
    price: Number(raw.price),
    // No invented fallback category. "Mains" is not a category this restaurant
    // has, and showing it would make an item look filed somewhere it isn't.
    category: raw.category?.name || "",
    status: raw.isAvailable ? "Available" : "Out of Stock",
    // Empty, not a stock photo. Every item without an image used to render the
    // same Unsplash pizza, so 127 different dishes looked identical and a real
    // missing image was indistinguishable from a set one.
    image: raw.imageUrl || "",
    prepTime: 12,
    // No `sku` column exists. This used to synthesise one from the cuid prefix,
    // which collides for anything created in the same moment — after the 127-item
    // import every single product showed "SKU-CMTFV3", making SKU search useless.
    // The id is the real stable identifier; expose that instead of a fake code.
    sku: raw.id,
    sortOrder: raw.displayOrder ?? 0,
    tags: [],
    featured: false,
    popular: true,
    newItem: false,
    recommended: true,
    taxCategory: "Standard",
    currentStock: raw.isAvailable ? 50 : 0,
    lowStockAlert: 5,
    ingredientTracking: false,
    autoOutOfStock: true,
    availableTimeSlots: ["11:00-22:00"],
    dailyAvailability: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    modifierGroups: (raw.modifierGroups || []).map((mg: any) => {
      const g = mg.modifierGroup || mg;
      return {
        id: g.id,
        name: g.name,
        required: g.required ?? false,
        minSelection: g.minSelections ?? 0,
        maxSelection: g.maxSelections ?? 1,
        options: (g.modifiers || []).map((m: any) => ({
          id: m.id,
          name: m.name,
          price: Number(m.priceAdjustment ?? 0),
        })),
      };
    }),
  };
}

export function mapBackendCustomerToUI(raw: any, loyaltyAccount?: any): UICustomer {
  const points = Number(loyaltyAccount?.currentBalance ?? raw.loyaltyAccount?.currentBalance ?? 0);
  let tier: "Gold" | "Silver" | "Bronze" | "None" = "None";
  if (points >= 250) tier = "Gold";
  else if (points >= 150) tier = "Silver";
  else if (points >= 80) tier = "Bronze";

  return {
    id: raw.id,
    name: raw.name,
    phone: raw.phone,
    email: raw.email || "",
    ordersCount: raw._count?.orders ?? raw.orders?.length ?? 1,
    totalSpent: 0,
    loyaltyPoints: points,
    rewardStatus: tier,
    createdAt: raw.createdAt || new Date().toISOString(),
    lastOrderDate: raw.updatedAt || new Date().toISOString(),
  };
}
