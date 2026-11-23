import { z } from "zod";
import { backendClient } from "../clients/backend";

export const customersTools = [
  {
    name: "find_customer",
    description: "Look up a customer by phone number, email, or customer ID",
    schema: {
      phone: z.string().optional().describe("Phone number"),
      id: z.string().optional().describe("Customer ID"),
      email: z.string().optional().describe("Customer email"),
    },
    handler: async (args: any) => {
      let customer;
      if (args.phone) {
        customer = await backendClient.get(`/customers/phone/${encodeURIComponent(args.phone)}`);
      } else if (args.id) {
        customer = await backendClient.get(`/customers/${args.id}`);
      } else {
        const list = await backendClient.get("/customers", { search: args.email });
        customer = Array.isArray(list) ? list[0] : list;
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ customer }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "create_customer",
    description: "Register a new customer in the restaurant system",
    schema: {
      name: z.string().describe("Customer full name"),
      phone: z.string().describe("Phone number"),
      email: z.string().optional().describe("Email address"),
      tags: z.array(z.string()).optional().describe("Tags like VIP, Regular, Vegetarian"),
    },
    handler: async (args: any) => {
      const customer = await backendClient.post("/customers", args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, customer }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "update_customer",
    description: "Update details of an existing customer profile",
    schema: {
      customerId: z.string().describe("Customer ID"),
      name: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      tags: z.array(z.string()).optional(),
    },
    handler: async (args: any) => {
      const { customerId, ...data } = args;
      const customer = await backendClient.patch(`/customers/${customerId}`, data);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, customer }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "customer_history",
    description: "Retrieve past order history, total spent, and visit frequency for a customer",
    schema: {
      customerId: z.string().describe("Customer ID"),
    },
    handler: async (args: any) => {
      const customer = await backendClient.get(`/customers/${args.customerId}`);
      const orders = await backendClient.get("/orders", { customerId: args.customerId });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                customer,
                orderHistory: orders,
                totalOrders: Array.isArray(orders) ? orders.length : 0,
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
    name: "customer_loyalty",
    description: "Get loyalty points balance, tier, and recent reward activity for a customer",
    schema: {
      customerId: z.string().describe("Customer ID"),
    },
    handler: async (args: any) => {
      const loyalty = await backendClient.get(`/loyalty/${args.customerId}`);
      const transactions = await backendClient.get(`/loyalty/${args.customerId}/transactions`);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ loyalty, transactions }, null, 2),
          },
        ],
      };
    },
  },
];
