import axios, { AxiosInstance, InternalAxiosRequestConfig, AxiosResponse, AxiosError } from "axios";
import { config } from "../config";
import { authManager } from "../auth";
import { logger } from "../utils/logger";
import { MCPError, MCPErrorCode } from "../utils/errors";
import { randomUUID } from "crypto";
import http from "node:http";
import https from "node:https";

/**
 * Connection pooling.
 *
 * Without an explicit agent, Node opens a new TCP connection — and for https, a
 * full TLS handshake — for every single request. The MCP talks to the
 * backend API over the network, and a single `add_to_cart` makes
 * three backend calls (settings, menu, menu again via the cart summary). That
 * was three handshakes per tool call, on a phone line where every millisecond
 * is silence the caller can hear.
 *
 * maxSockets is generous because tool calls can overlap across concurrent
 * calls; keepAlive is the part that matters.
 */
const keepAliveOptions = {
  keepAlive: true,
  keepAliveMsecs: 30_000,
  maxSockets: 64,
  maxFreeSockets: 16,
  // Slightly under a typical 60s upstream idle timeout, so we close the socket
  // before the far end does and avoid retrying on a half-dead connection.
  timeout: 55_000,
};

const httpAgent = new http.Agent(keepAliveOptions);
const httpsAgent = new https.Agent(keepAliveOptions);

class BackendClient {
  private client: AxiosInstance;
  private isRefreshing: boolean = false;

  constructor() {
    this.client = axios.create({
      baseURL: config.apiBaseUrl,
      headers: {
        "Content-Type": "application/json",
      },
      timeout: 10000,
      httpAgent,
      httpsAgent,
    });

    this.client.interceptors.request.use(async (reqConfig: InternalAxiosRequestConfig) => {
      const token = await authManager.getToken();
      if (token && reqConfig.headers) {
        reqConfig.headers.Authorization = `Bearer ${token}`;
      }

      // Inject Correlation and Request Tracing IDs
      const requestId = randomUUID();
      reqConfig.headers["x-request-id"] = requestId;

      if (!reqConfig.headers["x-correlation-id"]) {
        reqConfig.headers["x-correlation-id"] = requestId;
      }

      return reqConfig;
    });

    this.client.interceptors.response.use(
      (res: AxiosResponse) => {
        if (res.data && typeof res.data === "object" && res.data.success === true && res.data.data !== undefined) {
          return { ...res, data: res.data.data };
        }
        return res;
      },
      async (error: AxiosError) => {
        const resolvedUrl = error.config
          ? `${error.config.baseURL || ""}${error.config.url || ""}`
          : "unknown";

        if (error.response?.status === 401 && !this.isRefreshing) {
          // One-shot token refresh on 401: clear the stale token, attempt refresh,
          // and retry the original request exactly once.
          this.isRefreshing = true;
          authManager.clearToken();

          try {
            const newToken = await authManager.refreshToken();
            if (newToken && error.config) {
              error.config.headers.Authorization = `Bearer ${newToken}`;
              this.isRefreshing = false;
              return this.client.request(error.config);
            }
          } catch {
            // refresh failed — fall through to error below
          }
          this.isRefreshing = false;

          // Refresh failed — throw AUTH_FAILED, not BACKEND_UNAVAILABLE
          logger.error(
            {
              status: 401,
              url: resolvedUrl,
              hasToken: authManager.hasToken(),
              requestId: error.config?.headers?.["x-request-id"],
            },
            "Backend returned 401 and token refresh failed — authentication is broken"
          );
          const authError = new MCPError(
            MCPErrorCode.AUTH_FAILED,
            "Backend authentication failed. The MCP server's credentials may be invalid or the token has expired and could not be refreshed.",
            { url: resolvedUrl, status: 401 }
          );
          return Promise.reject(authError);
        }

        logger.error(
          {
            status: error.response?.status,
            data: error.response?.data,
            url: resolvedUrl,
            requestId: error.config?.headers?.["x-request-id"],
            correlationId: error.config?.headers?.["x-correlation-id"],
          },
          "Backend API request failed"
        );
        return Promise.reject(error);
      }
    );
  }

  async get<T = any>(url: string, params?: Record<string, any>, conversationId?: string): Promise<T> {
    const headers: Record<string, string> = {};
    if (conversationId) {
      headers["x-correlation-id"] = conversationId;
      headers["x-conversation-id"] = conversationId;
    }
    const res = await this.client.get<T>(url, { params, headers });
    return res.data;
  }

  async post<T = any>(url: string, data?: any, conversationId?: string): Promise<T> {
    const headers: Record<string, string> = {};
    if (conversationId) {
      headers["x-correlation-id"] = conversationId;
      headers["x-conversation-id"] = conversationId;
    }
    const res = await this.client.post<T>(url, data, { headers });
    return res.data;
  }

  async patch<T = any>(url: string, data?: any, conversationId?: string): Promise<T> {
    const headers: Record<string, string> = {};
    if (conversationId) {
      headers["x-correlation-id"] = conversationId;
      headers["x-conversation-id"] = conversationId;
    }
    const res = await this.client.patch<T>(url, data, { headers });
    return res.data;
  }

  async delete<T = any>(url: string, conversationId?: string): Promise<T> {
    const headers: Record<string, string> = {};
    if (conversationId) {
      headers["x-correlation-id"] = conversationId;
      headers["x-conversation-id"] = conversationId;
    }
    const res = await this.client.delete<T>(url, { headers });
    return res.data;
  }
}

export const backendClient = new BackendClient();
