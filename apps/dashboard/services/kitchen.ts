import { apiClient } from "../lib/api-client";

export const kitchenService = {
  async getKitchenQueue(): Promise<any[]> {
    return apiClient.get<any[]>("/kitchen/orders");
  },

  async startOrder(orderId: string): Promise<any> {
    return apiClient.post(`/kitchen/orders/${orderId}/start`);
  },

  async markOrderReady(orderId: string): Promise<any> {
    return apiClient.post(`/kitchen/orders/${orderId}/ready`);
  },

  async completeOrder(orderId: string): Promise<any> {
    return apiClient.post(`/kitchen/orders/${orderId}/complete`);
  },
};
