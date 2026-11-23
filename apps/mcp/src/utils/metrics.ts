import client from "prom-client";

// Collect default Node.js process & event loop metrics
client.collectDefaultMetrics({ prefix: "mcp_server_" });

export const toolCallsCounter = new client.Counter({
  name: "mcp_tool_calls_total",
  help: "Total number of MCP tool executions",
  labelNames: ["tool", "status", "errorCode"],
});

export const toolDurationHistogram = new client.Histogram({
  name: "mcp_tool_duration_seconds",
  help: "Histogram of MCP tool call execution durations in seconds",
  labelNames: ["tool", "status"],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
});

export const checkoutOrdersCounter = new client.Counter({
  name: "mcp_checkout_orders_total",
  help: "Total number of takeaway orders submitted via checkout",
  labelNames: ["status", "paymentMethod"],
});

export const activeSessionsGauge = new client.Gauge({
  name: "mcp_active_sessions",
  help: "Number of active voice call session streams",
  labelNames: ["transport"],
});

export async function getPrometheusMetrics(): Promise<string> {
  return client.register.metrics();
}

export function getPrometheusContentType(): string {
  return client.register.contentType;
}
