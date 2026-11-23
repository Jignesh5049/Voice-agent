import { backendClient } from "../clients/backend";
import { logger } from "../utils/logger";
import { MCPError, MCPErrorCode } from "../utils/errors";

export const RESOURCES = [
  {
    uri: "menu://available",
    name: "Available Restaurant Menu",
    description: "Read-only stream of currently available menu items, categories, prices, and descriptions.",
    mimeType: "application/json",
    handler: async () => {
      try {
        const menu = await backendClient.get("/menu");
        const categories = Array.isArray(menu) ? menu : menu?.categories || [];

        const availableCategories = categories
          .map((cat: any) => ({
            id: cat.id,
            name: cat.name,
            items: (cat.items || [])
              .filter((item: any) => item.isAvailable !== false)
              .map((item: any) => ({
                id: item.id,
                name: item.name,
                description: item.description,
                price: item.price,
              })),
          }))
          .filter((cat: any) => cat.items.length > 0);

        return JSON.stringify({ menu: availableCategories }, null, 2);
      } catch (err: any) {
        if (err instanceof MCPError) throw err;
        logger.error({ error: err.message || err }, "Failed to fetch menu resource from backend");
        throw new MCPError(
          MCPErrorCode.BACKEND_UNAVAILABLE,
          "Menu resource is currently unavailable. Please try again shortly."
        );
      }
    },
  },
  {
    uri: "restaurant://settings",
    name: "Restaurant Configuration & Policies",
    description: "Read-only restaurant operating hours, address, tax rate, and takeaway policies.",
    mimeType: "application/json",
    handler: async () => {
      try {
        const settings = await backendClient.get("/settings");
        return JSON.stringify({ settings }, null, 2);
      } catch (err: any) {
        if (err instanceof MCPError) throw err;
        logger.error({ error: err.message || err }, "Failed to fetch restaurant settings resource from backend");
        throw new MCPError(
          MCPErrorCode.BACKEND_UNAVAILABLE,
          "Restaurant configuration is currently unavailable. Please try again shortly."
        );
      }
    },
  },
];
