import { z } from "zod";
import { backendClient } from "../clients/backend";

export const loyaltyTools = [
  {
    name: "get_points",
    description: "Get current loyalty points balance and tier status for a customer",
    schema: {
      customerId: z.string().describe("Customer ID"),
    },
    handler: async (args: any) => {
      const loyalty = await backendClient.get(`/loyalty/${args.customerId}`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ loyalty }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "redeem_points",
    description: "Redeem customer loyalty points for rewards or discount coupons",
    schema: {
      customerId: z.string().describe("Customer ID"),
      points: z.number().int().positive().describe("Points to redeem"),
      rewardDescription: z.string().optional().describe("Reason/reward description"),
    },
    handler: async (args: any) => {
      const result = await backendClient.post("/loyalty/redeem", {
        customerId: args.customerId,
        points: args.points,
        description: args.rewardDescription || "Redeemed via RestaurantOS AI",
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, result }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "award_points",
    description: "Manually award bonus or promotional loyalty points to a customer",
    schema: {
      customerId: z.string().describe("Customer ID"),
      points: z.number().int().positive().describe("Points to award"),
      reason: z.string().optional().describe("Reason for awarding points"),
    },
    handler: async (args: any) => {
      const result = await backendClient.post("/loyalty/redeem", {
        customerId: args.customerId,
        points: -Math.abs(args.points), // negative redemption = credit
        description: args.reason || "Bonus points awarded by manager",
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, result }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "transactions",
    description: "Get full transaction ledger history of customer points earned and redeemed",
    schema: {
      customerId: z.string().describe("Customer ID"),
    },
    handler: async (args: any) => {
      const transactions = await backendClient.get(`/loyalty/${args.customerId}/transactions`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ transactions }, null, 2),
          },
        ],
      };
    },
  },
];
