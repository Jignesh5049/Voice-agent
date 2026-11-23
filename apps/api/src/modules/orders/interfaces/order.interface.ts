export interface OrderItem {
  id: string;
  orderId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  notes?: string;
}
