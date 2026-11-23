import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

export const config = {
  apiBaseUrl: process.env.API_BASE_URL || "http://localhost:3000/api/v1",
  socketUrl: process.env.SOCKET_URL || "http://localhost:3000",
  jwtEmail: process.env.MCP_AUTH_EMAIL || "admin@example.com",
  jwtPassword: process.env.MCP_AUTH_PASSWORD || "password123",
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  redisTtlSeconds: parseInt(process.env.SESSION_TTL_SECONDS || "1800", 10), // 30 minutes
  port: parseInt(process.env.PORT || "3002", 10),
  mcpApiKey: process.env.MCP_API_KEY || "",
  // "enforce" rejects unauthenticated calls. "audit" checks and logs which
  // request legs carry the credential but lets everything through — use it to
  // confirm the SSE POST leg is authenticated before you rely on enforcement.
  // "off" disables the check entirely even when a key is set.
  mcpAuthMode: (process.env.MCP_AUTH_MODE || "enforce") as "enforce" | "audit" | "off",
  logLevel: process.env.LOG_LEVEL || "info",
  // Real operator line. Every failure branch used to dead-end in "call back
  // later"; the agent can now hand the caller a number that a human answers.
  operatorPhone: process.env.OPERATOR_PHONE || "+15550100000",
  serverName: "RestaurantOS-MCP",
  serverVersion: "1.0.0",
};

// Startup validation — fail fast on missing credentials
if (!config.jwtEmail || !config.jwtPassword) {
  console.error(
    "FATAL: MCP_AUTH_EMAIL and MCP_AUTH_PASSWORD must be set. " +
    "The MCP server cannot authenticate with the backend without valid credentials."
  );
  process.exit(1);
}

// Inbound auth is opt-in via MCP_API_KEY. Unset means every order tool on the
// public URL is callable by anyone who finds it — worth shouting about.
if (!config.mcpApiKey) {
  console.warn(
    "[MCP Config] WARNING: MCP_API_KEY is not set — inbound requests are UNAUTHENTICATED. " +
    "Every order tool (place, look up, cancel) is exposed to anyone who can reach this server."
  );
} else if (config.mcpAuthMode === "audit") {
  console.warn(
    "[MCP Config] WARNING: MCP_AUTH_MODE=audit — credentials are checked and logged but " +
    "NOT enforced. Requests without a valid key are still served. Switch to 'enforce' once " +
    "the logs confirm every request leg carries the credential."
  );
} else if (config.mcpAuthMode === "off") {
  console.warn(
    "[MCP Config] WARNING: MCP_AUTH_MODE=off — inbound auth disabled despite MCP_API_KEY being set."
  );
}

// Log resolved configuration at import time for diagnosability
console.log(`[MCP Config] apiBaseUrl = ${config.apiBaseUrl}`);
console.log(`[MCP Config] jwtEmail   = ${config.jwtEmail}`);
console.log(`[MCP Config] socketUrl  = ${config.socketUrl}`);
