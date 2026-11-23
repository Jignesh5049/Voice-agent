import { Order, OrderStatus } from "../types";
import { apiClient } from "../lib/api-client";
import { mapBackendOrderToUI, mapUIStatusToBackend } from "../lib/adapters";

export interface PaginatedOrdersResponse {
  data: Order[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface OrdersQuery {
  period?: "today";
  page?: number;
  limit?: number;
  search?: string;
  /** UI status label, e.g. "In Kitchen", or "All" / undefined for no filter. */
  status?: string;
  /** UI type label, e.g. "Pickup", or "All" / undefined for no filter. */
  type?: string;
  /** ISO-8601 lower bound on createdAt. */
  from?: string;
  /** ISO-8601 upper bound on createdAt. */
  to?: string;
}

const UI_TYPE_TO_BACKEND: Record<string, string> = {
  'Dine-in': 'DINE_IN',
  Pickup: 'TAKEAWAY',
  Delivery: 'DELIVERY',
};

export const orderService = {
  async getOrders(query: OrdersQuery = {}): Promise<PaginatedOrdersResponse> {
    const { page = 1, limit = 50, search, status, type, from, to, period } = query;

    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('limit', String(limit));
    if (search && search.trim()) params.set('search', search.trim());
    if (status && status !== 'All') params.set('status', mapUIStatusToBackend(status));
    if (type && type !== 'All' && UI_TYPE_TO_BACKEND[type]) {
      params.set('type', UI_TYPE_TO_BACKEND[type]);
    }
    if (period) params.set('period', period);
    if (from) params.set('from', from);
    if (to) params.set('to', to);

    const res = await apiClient.get<any>(`/orders?${params.toString()}`, { cache: 'no-store' });
    const items = (res.data || []).map(mapBackendOrderToUI);
    return {
      data: items,
      meta: res.meta || { total: items.length, page, limit, totalPages: 1 },
    };
  },

  async getOrderById(id: string): Promise<Order> {
    const res = await apiClient.get<any>(`/orders/${id}`);
    return mapBackendOrderToUI(res);
  },

  async updateOrderStatus(orderId: string, status: OrderStatus, expectedVersion = 0): Promise<Order> {
    const backendStatus = mapUIStatusToBackend(status);
    const res = await apiClient.patch<any>(`/orders/${orderId}/status`, {
      status: backendStatus,
      expectedVersion,
    });
    return mapBackendOrderToUI(res);
  },

  async updatePaymentStatus(orderId: string, paymentStatus: "Paid" | "Unpaid" | "Refunded", expectedVersion = 0): Promise<Order> {
    const backendPaymentStatus = paymentStatus === "Paid" ? "PAID" : paymentStatus === "Refunded" ? "REFUNDED" : "UNPAID";
    const res = await apiClient.patch<any>(`/orders/${orderId}/payment-status`, {
      status: backendPaymentStatus,
      expectedVersion,
    });
    return mapBackendOrderToUI(res);
  },

  async cancelOrder(orderId: string): Promise<Order> {
    const res = await apiClient.patch<any>(`/orders/${orderId}/cancel`);
    return mapBackendOrderToUI(res);
  },

  async getOrderEvents(orderId: string): Promise<any[]> {
    return apiClient.get<any[]>(`/orders/${orderId}/events`);
  },

  async trackOrder(orderNumber: string, phone: string): Promise<{ order: Order; events: any[]; canDownloadReceipt: boolean }> {
    const res = await apiClient.post<any>("/orders/track", { orderNumber, phone });
    return {
      order: mapBackendOrderToUI(res.order),
      events: res.events || [],
      canDownloadReceipt: !!res.canDownloadReceipt,
    };
  },

  async createOrder(payload: any): Promise<Order> {
    const res = await apiClient.post<any>("/orders", payload);
    return mapBackendOrderToUI(res);
  },
};
