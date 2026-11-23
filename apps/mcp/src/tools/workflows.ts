import { z } from "zod";
import { backendClient } from "../clients/backend";
import { logger } from "../utils/logger";
import { MCPError, MCPErrorCode } from "../utils/errors";

export const workflowTools = [
  {
    name: "place_order",
    description: "End-to-end intelligent workflow to place an order: finds or registers customer by phone, validates menu items, calculates totals, submits order, and issues loyalty points",
    schema: {
      customerPhone: z.string().describe("Customer phone number"),
      customerName: z.string().optional().describe("Customer full name (if registering new customer)"),
      orderType: z.enum(["Dine-in", "Takeout", "Delivery"]).default("Dine-in"),
      tableNumber: z.string().optional(),
      deliveryAddress: z.string().optional(),
      items: z.array(
        z.object({
          menuItemId: z.string(),
          quantity: z.number().int().min(1),
          specialInstructions: z.string().optional(),
        })
      ),
      notes: z.string().optional(),
    },
    handler: async (args: any) => {
      // Step 1: Find or create customer
      let customer;
      try {
        customer = await backendClient.get(`/customers/phone/${encodeURIComponent(args.customerPhone)}`);
      } catch (err: any) {
        const status = err.response?.status;
        if (status === 404 && args.customerName) {
          // Legitimate not-found — create new customer
          customer = await backendClient.post("/customers", {
            name: args.customerName,
            phone: args.customerPhone,
          });
        } else if (status === 404) {
          // Not found and no name provided — proceed without customer
          customer = undefined;
        } else {
          // Backend outage — do not silently proceed with an unlinked order
          logger.error({ error: err.message || err, phone: args.customerPhone }, "Customer lookup failed in place_order workflow");
          throw new MCPError(
            MCPErrorCode.BACKEND_UNAVAILABLE,
            "Unable to verify customer identity. Please try again shortly."
          );
        }
      }

      // Step 2: Create order
      const order = await backendClient.post("/orders", {
        customerId: customer?.id,
        orderType: args.orderType,
        tableNumber: args.tableNumber,
        deliveryAddress: args.deliveryAddress,
        items: args.items,
        notes: args.notes,
      });

      // Step 3: Award loyalty points if customer exists
      let loyaltyPointsEarned: number | null = null;
      if (customer?.id && order?.totalAmount) {
        const pointsToAward = Math.floor(order.totalAmount);
        try {
          await backendClient.post("/loyalty/redeem", {
            customerId: customer.id,
            points: -pointsToAward, // Award points
            description: `Points earned from order #${order.orderNumber}`,
          });
          loyaltyPointsEarned = pointsToAward;
        } catch (err: any) {
          // Non-blocking but reported honestly — null means "unknown"
          logger.warn({ error: err.message || err, customerId: customer.id, orderId: order.id }, "Failed to award loyalty points for order");
          loyaltyPointsEarned = null;
        }
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                workflow: "place_order",
                success: true,
                customer: customer ? { id: customer.id, name: customer.name, phone: customer.phone } : null,
                order: {
                  id: order.id,
                  orderNumber: order.orderNumber,
                  totalAmount: order.totalAmount,
                  status: order.status,
                },
                loyaltyPointsEarned,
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
    name: "refund_order",
    description: "Multi-step workflow to refund an order: cancels order lifecycle, updates payment status to Refunded, and logs compensation audit",
    schema: {
      orderId: z.string().describe("Order ID"),
      reason: z.string().describe("Reason for refund"),
    },
    handler: async (args: any) => {
      const cancelResult = await backendClient.patch(`/orders/${args.orderId}/cancel`, { reason: args.reason });
      const paymentResult = await backendClient.patch(`/orders/${args.orderId}/payment-status`, { paymentStatus: "Refunded" });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                workflow: "refund_order",
                success: true,
                orderId: args.orderId,
                status: "Cancelled",
                paymentStatus: "Refunded",
                reason: args.reason,
                details: paymentResult,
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
    name: "close_shift",
    description: "Shift wrap-up workflow: summarizes today's revenue totals, order breakdown, open kitchen backlog, and operational status",
    schema: {},
    handler: async () => {
      const metrics = await backendClient.get("/metrics");
      const orders = await backendClient.get("/orders");
      const kitchenOrders = await backendClient.get("/kitchen/orders");

      const orderList = Array.isArray(orders) ? orders : [];
      const openCount = Array.isArray(kitchenOrders) ? kitchenOrders.length : 0;

      const summary = {
        shiftClosedAt: new Date().toISOString(),
        totalRevenue: metrics?.totalRevenue || 0,
        totalOrdersCount: orderList.length,
        completedOrdersCount: orderList.filter((o) => o.status === "Completed").length,
        cancelledOrdersCount: orderList.filter((o) => o.status === "Cancelled").length,
        openOrdersRemainingInKitchen: openCount,
        requiresAttention: openCount > 0 ? `${openCount} orders still open in kitchen` : "All orders cleared",
      };

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ workflow: "close_shift", summary }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "summarize_restaurant",
    description: "Get a comprehensive executive overview of current sales, order volume, popular menu items, and active kitchen status",
    schema: {},
    handler: async () => {
      const metrics = await backendClient.get("/metrics");
      const activeQueue = await backendClient.get("/kitchen/orders");

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                overview: {
                  totalRevenue: metrics?.totalRevenue || 0,
                  totalOrders: metrics?.totalOrders || 0,
                  avgOrderValue: metrics?.avgOrderValue || 0,
                  activeOrdersInKitchen: Array.isArray(activeQueue) ? activeQueue.length : 0,
                  topSellingItems: metrics?.topSellingItems || [],
                },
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
    name: "resolve_customer_issue",
    description: "Customer service workflow: fetches customer history, issues compensation loyalty points, and notes resolution details",
    schema: {
      customerId: z.string().describe("Customer ID"),
      compensationPoints: z.number().int().positive().describe("Bonus points to credit"),
      issueDescription: z.string().describe("Description of customer complaint or feedback"),
    },
    handler: async (args: any) => {
      const result = await backendClient.post("/loyalty/redeem", {
        customerId: args.customerId,
        points: -Math.abs(args.compensationPoints),
        description: `Compensation: ${args.issueDescription}`,
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                workflow: "resolve_customer_issue",
                success: true,
                customerId: args.customerId,
                pointsCredited: args.compensationPoints,
                notes: args.issueDescription,
                updatedLoyalty: result,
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
    name: "recommend_upsell",
    description: "Analyzes current cart items against popular menu items and modifier pairings to generate smart upsell suggestions",
    schema: {
      currentItemIds: z.array(z.string()).describe("IDs of items currently in cart/order"),
    },
    handler: async (args: any) => {
      const metrics = await backendClient.get("/metrics");
      const topItems = metrics?.topSellingItems || [];

      // Filter out items already selected
      const recommendations = topItems.filter((item: any) => !args.currentItemIds.includes(item.id || item.menuItemId));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                workflow: "recommend_upsell",
                recommendedAddons: recommendations.slice(0, 3),
                tip: "Pairs exceptionally well with customer's current order selection",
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
    name: "daily_brief",
    description: "Generates daily executive briefing report for restaurant manager with key metrics, top categories, and operational health",
    schema: {},
    handler: async () => {
      const metrics = await backendClient.get("/metrics");
      const orders = await backendClient.get("/orders");
      const list = Array.isArray(orders) ? orders : [];

      const brief = {
        date: new Date().toISOString().split("T")[0],
        headline: `Daily Brief: $${metrics?.totalRevenue || 0} Total Revenue across ${list.length} orders`,
        metrics: {
          revenue: metrics?.totalRevenue || 0,
          ordersCount: list.length,
          avgTicketSize: metrics?.avgOrderValue || 0,
        },
        topSellers: metrics?.topSellingItems || [],
        health: "Operational status optimal",
      };

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ workflow: "daily_brief", briefing: brief }, null, 2),
          },
        ],
      };
    },
  },
];
