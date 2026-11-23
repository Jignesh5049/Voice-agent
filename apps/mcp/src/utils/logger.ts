import pino from "pino";
import { config } from "../config";

export const logger = pino({
  name: config.serverName,
  level: config.logLevel,
  // Since MCP standard transport communicates over stdout, log outputs are sent to stderr
  transport: {
    target: "pino/file",
    options: { destination: 2 }, // 2 is stderr
  },
});
