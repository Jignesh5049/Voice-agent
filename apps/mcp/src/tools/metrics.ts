import { z } from "zod";
import { backendClient } from "../clients/backend";

export const metricsTools = [
  {
    name: "restaurant_metrics",
    description: "Get key restaurant performance metrics, overall revenue, average order value, and order counts",
    schema: {
      period: z.enum(["today", "week", "month"]).optional().default("today"),
    },
    handler: async (args: any) => {
      const metrics = await backendClient.get("/metrics");
      const revenueTrend = await backendClient.get("/metrics/revenue-trend");
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ metrics, revenueTrend }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "sales_today",
    description: "Get total sales figures, revenue, and gross profit breakdown for today",
    schema: {},
    handler: async () => {
      const metrics = await backendClient.get("/metrics");
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                todayRevenue: metrics?.totalRevenue || 0,
                totalOrders: metrics?.totalOrders || 0,
                averageOrderValue: metrics?.avgOrderValue || 0,
              },
              null,
              2
            ),
          },
        ],
      };
    },
  },
  {
    name: "orders_today",
    description: "Get count and summary of today's completed, pending, and cancelled orders",
    schema: {},
    handler: async () => {
      const orders = await backendClient.get("/orders");
      const list = Array.isArray(orders) ? orders : [];
      const summary = {
        total: list.length,
        pending: list.filter((o) => o.status === "Pending").length,
        preparing: list.filter((o) => o.status === "Preparing").length,
        ready: list.filter((o) => o.status === "Ready").length,
        completed: list.filter((o) => o.status === "Completed").length,
        cancelled: list.filter((o) => o.status === "Cancelled").length,
      };

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ summary }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "top_items",
    description: "Get the highest-selling menu items by sales volume and popularity",
    schema: {
      limit: z.number().int().positive().optional().default(5),
    },
    handler: async (args: any) => {
      const metrics = await backendClient.get("/metrics");
      const topItems = metrics?.topSellingItems || [];
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ topSellingItems: topItems.slice(0, args.limit) }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "active_orders",
    description: "Get real-time count and status list of currently active (non-completed) orders",
    schema: {},
    handler: async () => {
      const kitchenOrders = await backendClient.get("/kitchen/orders");
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ activeOrders: kitchenOrders }, null, 2),
          },
        ],
      };
    },
  },
];
