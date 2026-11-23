import { z } from "zod";
import { backendClient } from "../clients/backend";

export const kitchenTools = [
  {
    name: "kitchen_queue",
    description: "Get active kitchen orders currently in Pending or Preparing status (Kitchen Display System View)",
    schema: {
      station: z.string().optional().describe("Filter by prep station (e.g. Grill, Bar, Fryer)"),
    },
    handler: async (args: any) => {
      const orders = await backendClient.get("/kitchen/orders");
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ activeQueue: orders, totalCount: Array.isArray(orders) ? orders.length : 0 }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "start_preparing",
    description: "Mark a kitchen order as actively being prepared",
    schema: {
      orderId: z.string().describe("Order ID"),
    },
    handler: async (args: any) => {
      const result = await backendClient.post(`/kitchen/orders/${args.orderId}/start`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, message: "Order cooking started", order: result }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "mark_ready",
    description: "Mark an order as ready for pickup or server delivery",
    schema: {
      orderId: z.string().describe("Order ID"),
    },
    handler: async (args: any) => {
      const result = await backendClient.post(`/kitchen/orders/${args.orderId}/ready`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, message: "Order marked ready for pickup/delivery", order: result }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "complete_order",
    description: "Complete an order and mark as served/delivered",
    schema: {
      orderId: z.string().describe("Order ID"),
    },
    handler: async (args: any) => {
      const result = await backendClient.post(`/kitchen/orders/${args.orderId}/complete`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, message: "Order completed successfully", order: result }, null, 2),
          },
        ],
      };
    },
  },
];
