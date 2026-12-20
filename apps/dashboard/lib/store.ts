import { create } from 'zustand';
import { MenuItem, Customer, Order, OrderStatus, RewardRule, RestaurantSettings, RewardHistory } from '../types';
import { initialRewardRules, initialSettings } from '../mock/data';
import { getAuthToken, clearSession, apiClient } from './api-client';
import { formatPrice } from './utils';

interface AppState {
  orders: Order[];
  menuItems: MenuItem[];
  customers: Customer[];
  rewardRules: RewardRule[];
  rewardHistory: RewardHistory[];
  settings: RestaurantSettings;
  currentUser: { email: string; name: string; role?: string; restaurantId?: string | null } | null;
  notifications: { id: string; orderId: string; message: string; read: boolean; createdAt: string }[];
  sidebarOpen: boolean;
  
  // Actions
  login: (email: string, name: string, role?: string, restaurantId?: string | null) => void;
  logout: () => void;
  // Drop in-memory auth only, without touching storage or firing events.
  // Called by the global 401 handler, which has already cleared the token.
  clearCurrentUser: () => void;
  toggleSidebar: () => void;
  
  // Orders Actions
  addOrder: (order: Order) => void;
  updateOrderStatus: (orderId: string, status: OrderStatus) => void;
  cancelOrder: (orderId: string) => void;
  
  // Menu Actions
  addMenuItem: (item: MenuItem) => void;
  updateMenuItem: (item: MenuItem) => void;
  deleteMenuItem: (itemId: string) => void;
  toggleMenuItemAvailability: (itemId: string) => void;
  duplicateMenuItem: (itemId: string) => void;
  archiveMenuItem: (itemId: string) => void;
  bulkDeleteMenuItems: (itemIds: string[]) => void;
  bulkArchiveMenuItems: (itemIds: string[]) => void;
  
  // Customer & Loyalty Actions
  addCustomer: (customer: Customer) => void;
  addLoyaltyPoints: (customerId: string, points: number) => void;
  redeemReward: (customerId: string, ruleId: string) => { success: boolean; message: string };
  
  // Settings Actions
  updateSettings: (settings: Partial<RestaurantSettings>) => void;
  
  // Notifications Actions
  addNotification: (orderId: string, message: string) => void;
  markAllNotificationsRead: () => void;
  clearNotification: (id: string) => void;
}

export const useStore = create<AppState>((set, get) => ({
  orders: [],
  menuItems: [],
  customers: [],
  rewardRules: initialRewardRules,
  rewardHistory: [],
  settings: initialSettings,
  currentUser: getAuthToken() ? { email: "", name: "Operator" } : null,
  notifications: [],
  sidebarOpen: true,

  // Auth Actions
  login: (email, name, role, restaurantId) => set({ currentUser: { email, name, role, restaurantId } }),
  // Explicit logout from the UI: revoke the refresh token server-side (which
  // also clears the httpOnly cookie), then clear local state + broadcast. The
  // api-client's 401 path reaches the same local end state via the
  // AUTH_LOGOUT_EVENT listener in Providers, so a server-side session death and
  // a manual logout converge on one code path. The revoke is fire-and-forget:
  // a network blip must not trap the operator in a logged-in-looking shell.
  logout: () => {
    void apiClient.post('/auth/logout').catch(() => undefined);
    clearSession();
    set({ currentUser: null });
  },
  clearCurrentUser: () => set({ currentUser: null }),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),

  // Orders Actions
  addOrder: (order) => {
    set((state) => {
      // Add notification
      const newNotification = {
        id: `notif-${Date.now()}`,
        orderId: order.id,
        message: `New order ${order.orderNumber} received (${formatPrice(order.total)})`,
        read: false,
        createdAt: new Date().toISOString()
      };
      
      // Update customer order count and spent
      const updatedCustomers = state.customers.map((c) => {
        if (c.phone === order.customerPhone || c.name === order.customerName) {
          const addedPoints = Math.floor(order.total * state.settings.loyaltyMultiplier);
          const newTotalPoints = c.loyaltyPoints + addedPoints;
          let tier = c.rewardStatus;
          if (newTotalPoints >= 250) tier = 'Gold';
          else if (newTotalPoints >= 150) tier = 'Silver';
          else if (newTotalPoints >= 80) tier = 'Bronze';

          return {
            ...c,
            ordersCount: c.ordersCount + 1,
            totalSpent: Number((c.totalSpent + order.total).toFixed(2)),
            loyaltyPoints: newTotalPoints,
            rewardStatus: tier,
            lastOrderDate: new Date().toISOString().split('T')[0]
          };
        }
        return c;
      });

      return {
        orders: [order, ...state.orders],
        notifications: [newNotification, ...state.notifications],
        customers: updatedCustomers
      };
    });
  },

  updateOrderStatus: (orderId, status) => {
    set((state) => {
      const updatedOrders = state.orders.map((o) => {
        if (o.id === orderId) {
          return {
            ...o,
            status,
            updatedAt: new Date().toISOString()
          };
        }
        return o;
      });

      const order = state.orders.find(o => o.id === orderId);
      const newNotification = order ? {
        id: `notif-${Date.now()}-${status}`,
        orderId,
        message: `Order ${order.orderNumber} updated to ${status}`,
        read: false,
        createdAt: new Date().toISOString()
      } : null;

      return {
        orders: updatedOrders,
        notifications: newNotification ? [newNotification, ...state.notifications] : state.notifications
      };
    });
  },

  cancelOrder: (orderId) => {
    get().updateOrderStatus(orderId, 'Cancelled');
  },

  // Menu Actions
  addMenuItem: (item) => {
    set((state) => ({
      menuItems: [...state.menuItems, item]
    }));
  },

  updateMenuItem: (updatedItem) => {
    set((state) => ({
      menuItems: state.menuItems.map((item) => item.id === updatedItem.id ? updatedItem : item)
    }));
  },

  deleteMenuItem: (itemId) => {
    set((state) => ({
      menuItems: state.menuItems.filter((item) => item.id !== itemId)
    }));
  },

  toggleMenuItemAvailability: (itemId) => {
    set((state) => ({
      menuItems: state.menuItems.map((item) => 
        item.id === itemId 
          ? { ...item, status: item.status === 'Available' ? 'Out of Stock' : 'Available' } 
          : item
      )
    }));
  },

  duplicateMenuItem: (itemId) => {
    set((state) => {
      const itemToCopy = state.menuItems.find(item => item.id === itemId);
      if (!itemToCopy) return {};
      const newItem: MenuItem = {
        ...itemToCopy,
        id: `menu-item-${Date.now()}`,
        name: `${itemToCopy.name} (Copy)`,
        sku: `${itemToCopy.sku}-COPY`
      };
      return {
        menuItems: [...state.menuItems, newItem]
      };
    });
  },

  archiveMenuItem: (itemId) => {
    set((state) => ({
      menuItems: state.menuItems.map((item) => 
        item.id === itemId 
          ? { ...item, status: 'Archived' } 
          : item
      )
    }));
  },

  bulkDeleteMenuItems: (itemIds) => {
    set((state) => ({
      menuItems: state.menuItems.filter((item) => !itemIds.includes(item.id))
    }));
  },

  bulkArchiveMenuItems: (itemIds) => {
    set((state) => ({
      menuItems: state.menuItems.map((item) => 
        itemIds.includes(item.id) 
          ? { ...item, status: 'Archived' } 
          : item
      )
    }));
  },

  // Customer Actions
  addCustomer: (customer) => {
    set((state) => ({
      customers: [customer, ...state.customers]
    }));
  },

  addLoyaltyPoints: (customerId, points) => {
    set((state) => ({
      customers: state.customers.map((c) => {
        if (c.id === customerId) {
          const newPoints = c.loyaltyPoints + points;
          let tier = c.rewardStatus;
          if (newPoints >= 250) tier = 'Gold';
          else if (newPoints >= 150) tier = 'Silver';
          else if (newPoints >= 80) tier = 'Bronze';

          return {
            ...c,
            loyaltyPoints: newPoints,
            rewardStatus: tier
          };
        }
        return c;
      })
    }));
  },

  redeemReward: (customerId, ruleId) => {
    const state = get();
    const customer = state.customers.find(c => c.id === customerId);
    const rule = state.rewardRules.find(r => r.id === ruleId);

    if (!customer || !rule) {
      return { success: false, message: 'Customer or reward rule not found.' };
    }

    if (customer.loyaltyPoints < rule.pointsRequired) {
      return { success: false, message: `Insufficient points. Required: ${rule.pointsRequired}, Current: ${customer.loyaltyPoints}` };
    }

    // Deduct points and log history
    set((state) => {
      const updatedCustomers = state.customers.map((c) => {
        if (c.id === customerId) {
          const newPoints = c.loyaltyPoints - rule.pointsRequired;
          let tier = c.rewardStatus;
          if (newPoints >= 250) tier = 'Gold';
          else if (newPoints >= 150) tier = 'Silver';
          else if (newPoints >= 80) tier = 'Bronze';

          return {
            ...c,
            loyaltyPoints: newPoints,
            rewardStatus: tier
          };
        }
        return c;
      });

      const newHistoryItem = {
        id: `h-${Date.now()}`,
        customerId,
        customerName: customer.name,
        rewardTitle: rule.title,
        pointsDeducted: rule.pointsRequired,
        redeemedAt: new Date().toISOString()
      };

      return {
        customers: updatedCustomers,
        rewardHistory: [newHistoryItem, ...state.rewardHistory]
      };
    });

    return { success: true, message: `Successfully redeemed "${rule.title}" for ${customer.name}!` };
  },

  // Settings Actions
  /**
   * Local UI state only. Persistence goes through settingsService and
   * react-query — see apps/dashboard/app/settings/page.tsx.
   *
   * Deliberately NOT a second path to the API: the page already owns the
   * server round trip, and two writers to the same endpoint would race and
   * disagree about which response wins.
   */
  updateSettings: (newSettings) => {
    set((state) => ({
      settings: { ...state.settings, ...newSettings }
    }));
  },

  // Notification Actions
  addNotification: (orderId, message) => {
    set((state) => ({
      notifications: [
        {
          id: `notif-${Date.now()}`,
          orderId,
          message,
          read: false,
          createdAt: new Date().toISOString()
        },
        ...state.notifications
      ]
    }));
  },

  markAllNotificationsRead: () => {
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true }))
    }));
  },

  clearNotification: (id) => {
    set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id)
    }));
  }
}));
