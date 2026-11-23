import { apiClient } from '@/lib/api-client';

export interface PrinterTestResult {
  ok: boolean;
  error?: string;
}

export interface FailedPrintJob {
  id: string;
  orderId: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  order?: { orderNumber: string; customerName: string; createdAt: string };
}

export const printingService = {
  /**
   * Sends a real test ticket to the configured printer.
   *
   * The settings screen used to fake this — it printed
   * "Sending loopback test signal... OK" as a toast without contacting
   * anything, so a misconfigured or unplugged printer reported success.
   */
  test: async (): Promise<PrinterTestResult> => {
    return apiClient.post<PrinterTestResult>('/printing/test', {});
  },

  /** Jobs that exhausted their retries and need a human. */
  failed: async (): Promise<FailedPrintJob[]> => {
    return apiClient.get<FailedPrintJob[]>('/printing/failed');
  },

  reprint: async (orderId: string): Promise<{ jobId: string }> => {
    return apiClient.post<{ jobId: string }>(`/printing/reprint/${orderId}`, {});
  },
};
