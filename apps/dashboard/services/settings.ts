import { apiClient } from '@/lib/api-client';
import type { OpeningHour } from '@/types';

export interface SettingsResponse {
  restaurantId: string;
  name: string;
  isOpen: boolean;
  acceptingOrders: boolean;
  currentStatus: 'OPEN' | 'CLOSED' | 'BUSY' | 'TEMPORARILY_CLOSED';
  /**
   * TODAY's hours, derived by the server from the weekly schedule. Null when
   * the day is closed or no schedule is set — null is NOT "open", and the UI
   * must not render it as a time.
   */
  opensAt: string | null;
  closesAt: string | null;
  /** The full weekly schedule. This is what the hours editor reads and writes. */
  openingHours: OpeningHour[];
  withinTradingHours: boolean | null;
  /** Current time in the store's timezone, so the UI can show why it's closed. */
  localTime: string;
  timezone: string;
  isAutoAccept: boolean;
  message: string;
  printerEnabled: boolean;
  printerIp: string | null;
  printerPort?: number;
  printerType: string;
  printerWidth?: number;
}

export interface UpdateSettingsPayload {
  name?: string;
  timezone?: string;
  isAutoAccept?: boolean;
  isOpen?: boolean;
  currentStatus?: 'OPEN' | 'CLOSED' | 'BUSY' | 'TEMPORARILY_CLOSED';
  openingHours?: OpeningHour[];
  opensAt?: string;
  closesAt?: string;
  message?: string;
  /** Kitchen printer. PrintingService reads these; without them it never prints. */
  printerEnabled?: boolean;
  printerIp?: string | null;
  printerPort?: number;
  printerType?: string;
  printerWidth?: number;
}

export const settingsService = {
  getSettings: async (): Promise<SettingsResponse> => {
    return apiClient.get<SettingsResponse>('/settings');
  },
  updateSettings: async (payload: UpdateSettingsPayload): Promise<SettingsResponse> => {
    return apiClient.patch<SettingsResponse>('/settings', payload);
  },
};
