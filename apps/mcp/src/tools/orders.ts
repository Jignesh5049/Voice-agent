import { z } from "zod";
import { backendClient } from "../clients/backend";

export const ordersTools = [
  {
    name: "create_order",
    description: "Create and place a new restaurant order",
    schema: {
      customerId: z.string().optional(),
      orderType: z.enum(["Dine-in", "Takeout", "Delivery"]).default("Dine-in"),
      tableNumber: z.string().optional(),
      deliveryAddress: z.string().optional(),
      items: z.array(
        z.object({
          menuItemId: z.string(),
          quantity: z.number().int().min(1),
          specialInstructions: z.string().optional(),
          modifiers: z.array(z.string()).optional(),
        })
      ),
      notes: z.string().optional(),
    },
    handler: async (args: any) => {
      const order = await backendClient.post("/orders", args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              success: true,
              orderId: order.id,
              orderNumber: order.orderNumber,
              status: order.status,
              totalAmount: order.totalAmount,
              details: order,
            }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "update_order_status",
    description: "Update the lifecycle status of an existing order",
    schema: {
      orderId: z.string().describe("Order ID"),
      status: z.enum(["Pending", "Preparing", "Ready", "Completed", "Cancelled"]).describe("New status"),
    },
    handler: async (args: any) => {
      const result = await backendClient.patch(`/orders/${args.orderId}/status`, { status: args.status });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, order: result }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "cancel_order",
    description: "Cancel an order and record cancellation reason",
    schema: {
      orderId: z.string().describe("Order ID"),
      reason: z.string().optional().describe("Reason for cancellation"),
    },
    handler: async (args: any) => {
      const result = await backendClient.patch(`/orders/${args.orderId}/cancel`, { reason: args.reason || "Cancelled by user" });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, message: "Order cancelled successfully", order: result }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "list_orders",
    description: "List restaurant orders with status, date, or pagination filters",
    schema: {
      status: z.enum(["Pending", "Preparing", "Ready", "Completed", "Cancelled"]).optional(),
      limit: z.number().optional().default(20),
      offset: z.number().optional().default(0),
    },
    handler: async (args: any) => {
      const orders = await backendClient.get("/orders", args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ orders }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "get_order",
    description: "Get comprehensive details for a specific order by ID",
    schema: {
      orderId: z.string().describe("Order ID"),
    },
    handler: async (args: any) => {
      const order = await backendClient.get(`/orders/${args.orderId}`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ order }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "get_order_events",
    description: "Get the audit history log and status change timeline of an order",
    schema: {
      orderId: z.string().describe("Order ID"),
    },
    handler: async (args: any) => {
      const events = await backendClient.get(`/orders/${args.orderId}/events`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ events }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "mark_payment",
    description: "Update the payment status and record payment details for an order",
    schema: {
      orderId: z.string().describe("Order ID"),
      paymentStatus: z.enum(["Pending", "Paid", "Refunded", "Failed"]).describe("Payment status"),
      paymentMethod: z.enum(["Cash", "Card", "UPI", "LoyaltyPoints"]).optional(),
    },
    handler: async (args: any) => {
      const result = await backendClient.patch(`/orders/${args.orderId}/payment-status`, {
        paymentStatus: args.paymentStatus,
        paymentMethod: args.paymentMethod,
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, order: result }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "search_orders",
    description: "Search orders by order number, customer name, or phone number",
    schema: {
      query: z.string().describe("Search string (order #, phone, customer name)"),
    },
    handler: async (args: any) => {
      const orders = await backendClient.get("/orders", { search: args.query });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ orders }, null, 2),
          },
        ],
      };
    },
  },
];
