import { z } from "zod";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { config } from "./config";
import { logger } from "./utils/logger";
import {
  toolCallsCounter,
  toolDurationHistogram,
  activeSessionsGauge,
  getPrometheusMetrics,
  getPrometheusContentType,
} from "./utils/metrics";
import { allTools } from "./tools";
import { RESOURCES } from "./resources";
import { PROMPTS } from "./prompts";
import { authManager } from "./auth";
import { eventStreamClient } from "./clients/socket";
import { MCPError, MCPErrorCode } from "./utils/errors";

export class RestaurantOSMCPServer {
  private primaryServer: Server;
  private app: express.Application;
  private streamableTransport: StreamableHTTPServerTransport;
  private sseTransports: Map<string, SSEServerTransport> = new Map();

  constructor() {
    this.primaryServer = this.createServerInstance();

    this.streamableTransport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    this.app = express();
    this.setupMiddleware();
    this.setupRoutes();
  }

  /**
   * Factory function creating an isolated Server instance registered with all tools, resources, and prompts.
   * Enables concurrent isolated transport connections (Streamable HTTP & SSE) without protocol conflicts.
   */
  private createServerInstance(): Server {
    const server = new Server(
      {
        name: config.serverName,
        version: config.serverVersion,
      },
      {
        capabilities: {
          tools: {},
          resources: {},
          prompts: {},
        },
      }
    );

    this.registerToolHandlers(server);
    this.registerResourceHandlers(server);
    this.registerPromptHandlers(server);

    return server;
  }

  private setupMiddleware() {
    this.app.set("trust proxy", 1);
    this.app.use(cors({ origin: "*" }));
    this.app.use(express.json());

    // Priority 4: Rate Limiting & DoS Protection
    // Keyed per IP, and every ElevenLabs call arrives from a handful of their
    // IPs — so this is really one shared bucket for the whole shop, not a
    // per-caller one.
    //
    // At 120/min it was a hard ceiling of roughly 5-8 simultaneous callers: one
    // voice call spends 15-25 requests (SSE handshake, tools/list, then a
    // request per tool call, and an order runs to a dozen tools). Past that,
    // ElevenLabs' tool discovery gets a 429 and the caller hears "I'm having
    // trouble with our system" — which is what the agent test suite hit, five
    // tests failing under --repeat=3 while passing one at a time.
    //
    // Note this does very little against an actual attacker, who would rotate
    // IPs; the real protection for an unauthenticated endpoint is MCP_AUTH_MODE.
    const mcpLimiter = rateLimit({
      windowMs: 60 * 1000,
      max: parseInt(process.env.MCP_RATE_LIMIT_PER_MIN || "600", 10),
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        success: false,
        errorCode: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests. Please slow down.",
      },
    });

    this.app.use("/mcp", mcpLimiter);
    this.app.use("/sse", mcpLimiter);

    // Security Authorization Middleware
    this.app.use((req: Request, res: Response, next: NextFunction) => {
      const cleanPath = req.path.replace(/^\/mcp/, "");
      if (cleanPath === "/health" || cleanPath === "/metrics" || req.path === "/health" || req.path === "/metrics") {
        return next();
      }

      if (config.mcpApiKey && config.mcpAuthMode !== "off") {
        const authHeader = req.headers.authorization;
        const xApiKey = req.headers["x-api-key"];
        const queryApiKey = (req.query.apiKey || req.query.token) as string;

        // Which credential leg carried a *valid* key. MCP over SSE is two
        // separate HTTP requests — a handshake GET and one POST per tool call —
        // and a client that only authenticates the handshake will break every
        // tool call the moment enforcement is on. Log the legs before trusting.
        const legs = {
          authorizationHeader: authHeader === `Bearer ${config.mcpApiKey}`,
          xApiKeyHeader: xApiKey === config.mcpApiKey,
          queryParam: queryApiKey === config.mcpApiKey,
        };
        const isAuthorized = legs.authorizationHeader || legs.xApiKeyHeader || legs.queryParam;

        const requestLeg = this.describeRequestLeg(req);

        if (config.mcpAuthMode === "audit") {
          logger.info(
            {
              requestLeg,
              method: req.method,
              path: req.path,
              isAuthorized,
              legs,
              // Presence without validity means the client sent *something* —
              // e.g. a stale key — which is a different problem from sending nothing.
              sentAuthorizationHeader: Boolean(authHeader),
              sentXApiKeyHeader: Boolean(xApiKey),
            },
            isAuthorized
              ? "AUDIT: incoming MCP request carried a valid credential (allowed, not enforced)"
              : "AUDIT: incoming MCP request carried NO valid credential — this leg would be REJECTED under enforce"
          );
          return next();
        }

        if (!isAuthorized) {
          logger.warn(
            {
              requestLeg,
              method: req.method,
              path: req.path,
              sentAuthorizationHeader: Boolean(authHeader),
              sentXApiKeyHeader: Boolean(xApiKey),
            },
            "Unauthorized incoming MCP request rejected"
          );
          return res.status(401).json({ error: "Unauthorized incoming MCP call" });
        }
      }
      next();
    });
  }

  /**
   * Names the transport leg a request belongs to, so the audit log distinguishes
   * "the handshake was authenticated" from "the tool call was authenticated".
   */
  private describeRequestLeg(req: Request): string {
    const cleanPath = req.path.replace(/^\/mcp/, "") || "/";
    if (cleanPath === "/messages") return "sse-message-post";
    if (cleanPath === "/sse") return "sse-handshake";
    if (req.method === "GET" && req.headers.accept?.includes("text/event-stream")) return "sse-handshake";
    if (req.method === "POST") return "streamable-http";
    return "other";
  }

  private setupRoutes() {
    // 1. Health check endpoint
    const handleHealth = (req: Request, res: Response) => {
      res.json({
        status: "ok",
        server: config.serverName,
        version: config.serverVersion,
        activeSseSessions: this.sseTransports.size,
        timestamp: new Date().toISOString(),
      });
    };

    this.app.get("/health", handleHealth);
    this.app.get("/mcp/health", handleHealth);

    // 2. Prometheus Metrics & Telemetry Endpoint
    const handleMetrics = async (req: Request, res: Response) => {
      activeSessionsGauge.set({ transport: "sse" }, this.sseTransports.size);
      res.set("Content-Type", getPrometheusContentType());
      res.end(await getPrometheusMetrics());
    };

    this.app.get("/metrics", handleMetrics);
    this.app.get("/mcp/metrics", handleMetrics);

    // 3. Dual Mode MCP Endpoint (/ and /mcp): Handles Streamable HTTP (POST) & SSE Handshake (GET)
    this.app.all(["/", "/mcp"], async (req: Request, res: Response) => {
      if (req.method === "GET" && req.headers.accept?.includes("text/event-stream")) {
        logger.info("SSE client connected via SSE handshake on " + req.path);
        const postEndpoint = req.path.startsWith("/mcp") ? "/mcp/messages" : "/messages";
        return this.handleSseConnection(req, res, postEndpoint);
      }
      await this.streamableTransport.handleRequest(req, res, req.body);
    });

    // 4. SSE Connection Endpoint (/sse): Dedicated legacy SSE connection endpoint
    this.app.get(["/sse", "/mcp/sse"], async (req: Request, res: Response) => {
      logger.info("New incoming SSE client connection established at " + req.path);
      const postEndpoint = req.path.startsWith("/mcp") ? "/mcp/messages" : "/messages";
      await this.handleSseConnection(req, res, postEndpoint);
    });

    // 5. SSE POST messages handler
    this.app.post(["/messages", "/mcp/messages"], async (req: Request, res: Response) => {
      const sessionId = req.query.sessionId as string;
      if (!sessionId) {
        return res.status(400).json({ error: "Missing sessionId query parameter" });
      }

      const transport = this.sseTransports.get(sessionId);
      if (!transport) {
        return res.status(404).json({ error: "Active SSE session not found for provided sessionId" });
      }

      await transport.handlePostMessage(req, res, req.body);
    });
  }

  private async handleSseConnection(req: Request, res: Response, messageEndpoint = "/messages") {
    const transport = new SSEServerTransport(messageEndpoint, res);
    this.sseTransports.set(transport.sessionId, transport);
    activeSessionsGauge.set({ transport: "sse" }, this.sseTransports.size);

    transport.onclose = () => {
      logger.info({ sessionId: transport.sessionId }, "SSE connection closed");
      this.sseTransports.delete(transport.sessionId);
      activeSessionsGauge.set({ transport: "sse" }, this.sseTransports.size);
    };

    const sseServer = this.createServerInstance();
    await sseServer.connect(transport);
  }

  private registerToolHandlers(server: Server) {
    server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: allTools.map((t) => {
          const properties: Record<string, any> = {};
          const required: string[] = [];

          if (t.schema) {
            for (const [key, zodType] of Object.entries(t.schema as Record<string, any>)) {
              let inner: any = zodType;
              while (inner._def?.innerType) {
                inner = inner._def.innerType;
              }
              const typeName = inner._def?.typeName || "ZodString";
              let type = "string";
              if (typeName.includes("Number")) type = "number";
              if (typeName.includes("Boolean")) type = "boolean";
              if (typeName.includes("Array")) type = "array";
              if (typeName.includes("Object")) type = "object";

              properties[key] = {
                type,
                description: (zodType as any).description || key,
              };

              // Advertise the default. Without it a caller cannot tell that
              // omitting `quantity` means one rather than nothing, and the
              // agent omitted it on a live call.
              const defaultValue = (zodType as any)._def?.defaultValue;
              if (typeof defaultValue === "function") {
                properties[key].default = defaultValue();
              }

              if (!(zodType as any).isOptional()) {
                required.push(key);
              }
            }
          }

          return {
            name: t.name,
            description: t.description,
            inputSchema: {
              type: "object",
              properties,
              required: required.length > 0 ? required : undefined,
            },
          };
        }),
      };
    });

    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;
      const conversationId = (args as any)?.conversationId || (args as any)?.query || "global";
      const startTime = Date.now();

      logger.info({ conversationId, toolName: name, args }, "Executing MCP Tool call");

      const tool = allTools.find((t) => t.name === name);
      if (!tool) {
        toolCallsCounter.inc({ tool: name, status: "ERROR", errorCode: "UNKNOWN_TOOL" });
        throw new Error(`Unknown RestaurantOS MCP tool: ${name}`);
      }

      try {
        // Parse against the tool's own zod schema before the handler sees it.
        //
        // This used to be `tool.handler(args || {})` — raw. The schemas were
        // only ever read to generate the JSON Schema for tools/list, so every
        // .default() and .max() on them was decoration that never executed.
        //
        // That silently emptied a caller's cart. `quantity` is
        // .positive().default(1), and .default() makes isOptional() true, so it
        // is not advertised as required and the agent legitimately omits it.
        // With no parse it arrived undefined, `undefined > 0` is false, and
        // addToCart pushed nothing while add_to_cart still answered
        // "success": true. A whole live order added nothing and checked out at
        // $0.00.
        const parsedArgs = tool.schema
          ? z.object(tool.schema as Record<string, z.ZodTypeAny>).parse(args ?? {})
          : (args ?? {});

        const result = await tool.handler(parsedArgs);
        const durationMs = Date.now() - startTime;

        toolCallsCounter.inc({ tool: name, status: "SUCCESS", errorCode: "NONE" });
        toolDurationHistogram.observe({ tool: name, status: "SUCCESS" }, durationMs / 1000);

        logger.info(
          {
            conversationId,
            toolName: name,
            durationMs,
            status: "SUCCESS",
          },
          "MCP tool call completed successfully"
        );

        return result;
      } catch (error: any) {
        const durationMs = Date.now() - startTime;
        const errorCode = error.errorCode || (() => {
          if (error instanceof MCPError) return error.errorCode;
          if (error instanceof z.ZodError) return MCPErrorCode.VALIDATION_ERROR;
          if (error.isAxiosError) {
            const status = error.response?.status;
            if (status === 401 || status === 403) return MCPErrorCode.AUTH_FAILED;
            return MCPErrorCode.BACKEND_UNAVAILABLE;
          }
          return MCPErrorCode.INTERNAL_ERROR;
        })();

        // Sanitize error message to prevent leaking axios internals (auth headers, internal URLs) to LLM
        let safeMessage = error.message || "An error occurred while executing the tool";
        if (error instanceof MCPError) {
          safeMessage = error.message;
        } else if (error instanceof z.ZodError) {
          // Name the offending field so the agent can correct the call rather
          // than reading a raw zod dump aloud.
          safeMessage =
            "Invalid arguments: " +
            error.issues.map((i) => `${i.path.join(".") || "(root)"} — ${i.message}`).join("; ");
        } else if (error.isAxiosError || error.response || error.config) {
          safeMessage = errorCode === MCPErrorCode.AUTH_FAILED
            ? "Backend authentication failed. The server cannot verify its identity with the backend API."
            : "Backend service request failed. Please try again shortly.";
        }

        toolCallsCounter.inc({ tool: name, status: "ERROR", errorCode });
        toolDurationHistogram.observe({ tool: name, status: "ERROR" }, durationMs / 1000);

        logger.error(
          {
            conversationId,
            toolName: name,
            durationMs,
            status: "ERROR",
            errorCode,
            error: error.message,
          },
          "MCP tool call failed"
        );

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  success: false,
                  errorCode,
                  message: safeMessage,
                  details: error instanceof MCPError ? error.details : undefined,
                },
                null,
                2
              ),
            },
          ],
          isError: true,
        };
      }
    });
  }

  private registerResourceHandlers(server: Server) {
    server.setRequestHandler(ListResourcesRequestSchema, async () => {
      return {
        resources: RESOURCES.map((r) => ({
          uri: r.uri,
          name: r.name,
          description: r.description,
          mimeType: r.mimeType,
        })),
      };
    });

    server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
      const { uri } = request.params;
      logger.info({ uri }, "Reading MCP Resource");

      const resource = RESOURCES.find((r) => r.uri === uri);
      if (!resource) {
        throw new Error(`Resource not found: ${uri}`);
      }

      try {
        const content = await resource.handler();
        return {
          contents: [
            {
              uri: resource.uri,
              mimeType: resource.mimeType,
              text: content,
            },
          ],
        };
      } catch (err: any) {
        logger.error({ uri, error: err.message || err }, "Failed to read MCP Resource");
        const safeMessage = err instanceof MCPError ? err.message : "Resource currently unavailable. Please try again.";
        throw new Error(safeMessage);
      }
    });
  }

  private registerPromptHandlers(server: Server) {
    server.setRequestHandler(ListPromptsRequestSchema, async () => {
      return {
        prompts: PROMPTS.map((p) => ({
          name: p.name,
          description: p.description,
          arguments: p.arguments,
        })),
      };
    });

    server.setRequestHandler(GetPromptRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;
      const prompt = PROMPTS.find((p) => p.name === name);
      if (!prompt) {
        throw new Error(`Prompt not found: ${name}`);
      }

      return prompt.getPrompt(args as Record<string, string>);
    });
  }

  async start() {
    logger.info("Initializing RestaurantOS MCP Server...");

    // Authenticate with backend
    await authManager.login();

    // Connect to WebSocket event stream
    eventStreamClient.connect();

    // Dual mode support
    if (process.env.MCP_TRANSPORT === "stdio") {
      const transport = new StdioServerTransport();
      await this.primaryServer.connect(transport);
      logger.info("RestaurantOS MCP Server listening on Stdio transport");
    } else {
      await this.primaryServer.connect(this.streamableTransport);

      const port = config.port || 3002;
      this.app.listen(port, () => {
        logger.info(`RestaurantOS MCP Server listening on HTTP port ${port}`);
        logger.info(`Streamable HTTP & SSE Endpoint: http://localhost:${port}/mcp`);
        logger.info(`Legacy SSE Endpoint: http://localhost:${port}/sse`);
        logger.info(`Health Endpoint: http://localhost:${port}/health`);
        logger.info(`Prometheus Metrics Endpoint: http://localhost:${port}/metrics`);
      });
    }
  }
}
