import { RestaurantOSMCPServer } from "./server";
import { logger } from "./utils/logger";

async function main() {
  const server = new RestaurantOSMCPServer();
  await server.start();
}

main().catch((error) => {
  logger.error({ error: error.message }, "Fatal error starting RestaurantOS MCP Server");
  process.exit(1);
});