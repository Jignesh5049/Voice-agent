import { z } from "zod";
import { backendClient } from "../clients/backend";

export const menuTools = [
  {
    name: "list_menu",
    description: "Get the full restaurant menu including categories, items, prices, and availability",
    schema: {
      categoryId: z.string().optional().describe("Filter by category ID"),
      isAvailable: z.boolean().optional().describe("Filter by availability status"),
    },
    handler: async (args: any) => {
      const menu = await backendClient.get("/menu", args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ menu }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "search_menu",
    description: "Search menu items by dish name, description, category, or dietary preference",
    schema: {
      query: z.string().describe("Search term (e.g. 'Burger', 'Vegan', 'Pasta')"),
    },
    handler: async (args: any) => {
      const menu = await backendClient.get("/menu");
      const categories = Array.isArray(menu) ? menu : menu?.categories || [];
      const queryLower = args.query.toLowerCase();

      const matchedItems: any[] = [];
      categories.forEach((cat: any) => {
        (cat.items || []).forEach((item: any) => {
          if (
            item.name.toLowerCase().includes(queryLower) ||
            (item.description && item.description.toLowerCase().includes(queryLower)) ||
            cat.name.toLowerCase().includes(queryLower)
          ) {
            matchedItems.push({ ...item, categoryName: cat.name });
          }
        });
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ count: matchedItems.length, items: matchedItems }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "get_item",
    description: "Get details for a specific menu item including price, modifiers, and nutritional info",
    schema: {
      itemId: z.string().describe("Menu item ID"),
    },
    handler: async (args: any) => {
      const menu = await backendClient.get("/menu");
      let foundItem: any = null;
      const categories = Array.isArray(menu) ? menu : menu?.categories || [];

      for (const cat of categories) {
        const item = (cat.items || []).find((i: any) => i.id === args.itemId);
        if (item) {
          foundItem = { ...item, categoryName: cat.name };
          break;
        }
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ item: foundItem }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "create_menu_item",
    description: "Add a new item to the restaurant menu",
    schema: {
      name: z.string().describe("Item name"),
      description: z.string().optional().describe("Dish description"),
      price: z.number().positive().describe("Price"),
      categoryId: z.string().describe("Category ID"),
      isAvailable: z.boolean().optional().default(true),
    },
    handler: async (args: any) => {
      const item = await backendClient.post("/menu/items", args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, item }, null, 2),
          },
        ],
      };
    },
  },
  {
    name: "update_menu_item",
    description: "Update price, availability, description, or details of a menu item",
    schema: {
      itemId: z.string().describe("Menu item ID"),
      name: z.string().optional(),
      description: z.string().optional(),
      price: z.number().positive().optional(),
      isAvailable: z.boolean().optional(),
    },
    handler: async (args: any) => {
      const { itemId, ...data } = args;
      const item = await backendClient.patch(`/menu/items/${itemId}`, data);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, item }, null, 2),
          },
        ],
      };
    },
  },
];
