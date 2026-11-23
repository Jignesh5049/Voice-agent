import { MenuItem, Customer, Order, RewardRule, RestaurantSettings } from '../types';

export const initialMenuItems: MenuItem[] = [];
export const initialCustomers: Customer[] = [];
export const initialOrders: Order[] = [];

export const initialRewardRules: RewardRule[] = [
  {
    id: 'rule-1',
    title: 'Complimentary Side',
    description: 'Redeem for any signature side dish up to $10.00.',
    pointsRequired: 60,
    discountValue: 10.0,
    isActive: true,
  },
  {
    id: 'rule-2',
    title: '15% Off Order',
    description: 'Redeem for 15% off your next order total.',
    pointsRequired: 100,
    discountValue: 15.0,
    isActive: true,
  },
  {
    id: 'rule-3',
    title: 'Complimentary Main Plate',
    description: 'Redeem for a signature main plate up to $20.00.',
    pointsRequired: 150,
    discountValue: 20.0,
    isActive: true,
  },
  {
    id: 'rule-4',
    title: '$30 Dining Credit',
    description: 'Redeem for a $30.00 credit on any qualifying order.',
    pointsRequired: 220,
    discountValue: 30.0,
    isActive: true,
  },
];

export const initialRewardHistory: Array<{
  id: string;
  customerId: string;
  customerName: string;
  rewardTitle: string;
  pointsDeducted: number;
  redeemedAt: string;
}> = [];

export const initialSettings: RestaurantSettings = {
  name: 'Restaurant Portal',
  phone: '+1 555 010 0000',
  email: 'orders@example.com',
  address: '100 Hospitality Way',
  openingHours: [
    { day: 'Monday', open: '11:00', close: '21:00', isClosed: false },
    { day: 'Tuesday', open: '11:00', close: '21:00', isClosed: false },
    { day: 'Wednesday', open: '11:00', close: '21:00', isClosed: false },
    { day: 'Thursday', open: '11:00', close: '21:00', isClosed: false },
    { day: 'Friday', open: '11:00', close: '22:00', isClosed: false },
    { day: 'Saturday', open: '11:00', close: '22:00', isClosed: false },
    { day: 'Sunday', open: '11:00', close: '21:00', isClosed: false },
  ],
  isAutoAccept: true,
  smsNotifications: true,
  printerEnabled: false,
  printerIp: '',
  printerType: 'Thermal',
  loyaltyMultiplier: 1.0,
  promoCodes: [],
  paymentMethods: [
    { id: 'pay-cash', name: 'Cash', enabled: true },
    { id: 'pay-card', name: 'Credit / Debit Card', enabled: true },
  ],
  kitchenSettings: {
    autoPrintTickets: true,
    soundAlerts: true,
  },
  staffRoles: [
    { id: 'role-admin', name: 'Administrator', permissions: ['All'] },
    { id: 'role-manager', name: 'Manager', permissions: ['Orders', 'Menu', 'Analytics'] },
    { id: 'role-kitchen', name: 'Kitchen Staff', permissions: ['Kitchen Queue'] },
  ],
};
