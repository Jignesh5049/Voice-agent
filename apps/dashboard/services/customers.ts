import { Customer } from "../types";
import { apiClient } from "../lib/api-client";
import { mapBackendCustomerToUI } from "../lib/adapters";

/** One customer as the SMS screen sees them, resolved from an exact number. */
export interface CustomerSmsProfile {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  createdAt: string;
  orderCount: number;
  /** null means no loyalty account exists — not a balance of zero. */
  loyaltyPoints: number | null;
  smsOptOut: boolean;
  smsOptOutAt: string | null;
  /** Plain-English reason they can or cannot be texted. */
  smsStatus: string;
}

/**
 * Audience size for a loyalty filter.
 *
 * Counts and opaque ids only — a bulk send needs to know how many, not who, so
 * names and phone numbers never reach the browser.
 */
export interface SmsAudience {
  matched: number;
  reachable: number;
  optedOut: number;
  recipientIds: string[];
}

export interface PaginatedCustomersResponse {
  data: Customer[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export const customerService = {
  async getCustomers(page = 1, limit = 50): Promise<PaginatedCustomersResponse> {
    const res = await apiClient.get<any>(`/customers?page=${page}&limit=${limit}`);
    const customers = await Promise.all(
      (res.data || []).map(async (c: any) => {
        let loyaltyAccount = null;
        try {
          loyaltyAccount = await apiClient.get<any>(`/loyalty/${c.id}`);
        } catch {
          // No loyalty account yet
        }
        return mapBackendCustomerToUI(c, loyaltyAccount);
      }),
    );

    return {
      data: customers,
      meta: res.meta || { total: customers.length, page, limit, totalPages: 1 },
    };
  },

  async getCustomerById(id: string): Promise<Customer> {
    const raw = await apiClient.get<any>(`/customers/${id}`);
    let loyaltyAccount = null;
    try {
      loyaltyAccount = await apiClient.get<any>(`/loyalty/${id}`);
    } catch {
      // ignore
    }
    return mapBackendCustomerToUI(raw, loyaltyAccount);
  },

  async createCustomer(payload: { name: string; phone: string; email?: string }): Promise<Customer> {
    const raw = await apiClient.post<any>("/customers", payload);
    return mapBackendCustomerToUI(raw);
  },

  async updateCustomer(id: string, payload: { name?: string; phone?: string; email?: string }): Promise<Customer> {
    const raw = await apiClient.patch<any>(`/customers/${id}`, payload);
    return mapBackendCustomerToUI(raw);
  },

  async deleteCustomer(id: string): Promise<any> {
    return apiClient.delete(`/customers/${id}`);
  },

  /**
   * One customer, by exact phone number.
   *
   * There is deliberately no "browse everyone" call behind the SMS screen.
   * Requiring the full number means looking someone up is an intentional act,
   * not a side effect of clicking around a list of everybody's mobiles.
   */
  async lookupForSms(phone: string): Promise<CustomerSmsProfile> {
    return apiClient.get<CustomerSmsProfile>(`/customers/sms/lookup?phone=${encodeURIComponent(phone)}`);
  },

  /** Audience SIZE for a loyalty range. Counts and ids only — no names, no numbers. */
  async audience(filter: { minPoints?: number; maxPoints?: number }): Promise<SmsAudience> {
    const params = new URLSearchParams();
    if (filter.minPoints !== undefined) params.set('minPoints', String(filter.minPoints));
    if (filter.maxPoints !== undefined) params.set('maxPoints', String(filter.maxPoints));
    return apiClient.get<SmsAudience>(`/customers/sms/audience?${params.toString()}`);
  },

  async sendBulkSms(payload: { recipientIds: string[]; message: string }): Promise<{
    total: number;
    successful: number;
    failed: number;
    /** Recipients skipped because they replied STOP. Reported so a lower send
     *  count reads as suppression rather than as delivery failure. */
    suppressed?: number;
    details: Array<{ phone: string; name: string; status: 'sent' | 'failed'; sid?: string; error?: string; mock?: boolean }>;
  }> {
    return apiClient.post('/customers/sms/send-bulk', payload);
  },

  async getLoyaltyTransactions(customerId: string, page = 1, limit = 10): Promise<any> {
    return apiClient.get<any>(`/loyalty/${customerId}/transactions?page=${page}&limit=${limit}`);
  },

  async redeemLoyaltyPoints(customerId: string, points: number): Promise<any> {
    return apiClient.post("/loyalty/redeem", { customerId, points });
  },
};
