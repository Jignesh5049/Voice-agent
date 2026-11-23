import { apiClient } from '@/lib/api-client';

export interface OperatorProfile {
  id: string;
  email: string;
  name: string | null;
  role: string;
  createdAt?: string;
}

export const authService = {
  /** The signed-in operator. The user is identified by the JWT, not by an id in the URL. */
  getProfile: async (): Promise<OperatorProfile> => {
    return apiClient.get<OperatorProfile>('/auth/me');
  },

  updateProfile: async (payload: { name?: string }): Promise<OperatorProfile> => {
    return apiClient.patch<OperatorProfile>('/auth/me', payload);
  },

  /**
   * Changes the password and reports how many sessions were revoked.
   *
   * The settings form used to toast "Password Saved" without calling anything,
   * so a credential an operator believed they had rotated was unchanged.
   */
  changePassword: async (payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ success: true; sessionsRevoked: number }> => {
    return apiClient.post('/auth/change-password', payload);
  },
};
