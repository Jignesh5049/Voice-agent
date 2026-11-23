import axios from "axios";
import { config } from "../config";
import { logger } from "../utils/logger";
import { MCPError, MCPErrorCode } from "../utils/errors";

export class AuthManager {
  private accessToken: string | null = null;
  private tokenExpiry: number = 0;
  /**
   * Set when the backend issues one. Access tokens are now ~15 minutes, so
   * without this the MCP would re-run the full credential login roughly four
   * times an hour — straight into the 5-per-minute limit on /auth/login the
   * moment more than one instance runs, or a restart coincides with a refresh.
   * Refreshing costs one call against a far more generous limit.
   */
  private refreshTokenValue: string | null = null;

  async getToken(): Promise<string | null> {
    if (this.accessToken && Date.now() < this.tokenExpiry - 60000) {
      return this.accessToken;
    }
    return this.refreshToken();
  }

  /**
   * Attempt to re-authenticate silently (called by getToken on expiry or by
   * the backend client after a 401). Returns the new token or null.
   * Unlike the startup `login()`, this does NOT throw on failure —
   * the caller decides how to handle a null return.
   */
  async refreshToken(): Promise<string | null> {
    // Prefer the refresh grant. Falling straight back to a credential login
    // every 15 minutes is what exhausts the login rate limit.
    if (this.refreshTokenValue) {
      try {
        const refreshUrl = `${config.apiBaseUrl}/auth/refresh`;
        const response = await axios.post(refreshUrl, { refreshToken: this.refreshTokenValue });
        this.applyTokens(response.data);
        logger.info("MCP auth token refreshed via refresh grant");
        return this.accessToken;
      } catch (error: any) {
        // The refresh token is rotated on every use, so a failure here means
        // it is spent, revoked, or expired. Drop it and fall through to a
        // credential login rather than retrying a token that cannot work.
        logger.warn(
          { status: error.response?.status },
          "Refresh grant failed; falling back to credential login"
        );
        this.refreshTokenValue = null;
      }
    }

    const loginUrl = `${config.apiBaseUrl}/auth/login`;
    try {
      logger.info({ email: config.jwtEmail, url: loginUrl }, "Refreshing MCP auth token...");
      const response = await axios.post(loginUrl, {
        email: config.jwtEmail,
        password: config.jwtPassword,
      });

      this.applyTokens(response.data);
      logger.info("MCP auth token refreshed successfully");
      return this.accessToken;
    } catch (error: any) {
      const status = error.response?.status;
      const responseData = error.response?.data;
      logger.error(
        { url: loginUrl, status, responseData, error: error.message },
        "MCP auth token refresh failed"
      );
      this.clearToken();
      return null;
    }
  }

  /**
   * Startup login — called once during server initialization.
   *
   * Retries with backoff during cold boot so transient API readiness delays
   * don't trigger crash loops, but ONLY for errors that a retry could actually
   * fix. Retrying a permanent failure is worse than useless here:
   *
   * `POST /auth/login` is rate limited to 5 requests / 60s per IP
   * (see apps/api/src/modules/auth/auth.controller.ts). This loop used to
   * default to 5 attempts inside ~8s, so a single failed startup consumed the
   * entire window. Combined with `restart: unless-stopped`, the container then
   * restarted into a budget it had already spent, got 429 on attempt 1, exited,
   * and repeated — permanently rate-limiting itself with no way back.
   *
   * So: bad credentials fail immediately (a retry cannot fix a wrong password),
   * 429 fails immediately (the budget is already gone; more attempts only push
   * the reset further out), and the default attempt count stays under the
   * server's budget so a cold-start cycle leaves room for the next one.
   */
  async login(maxRetries: number = 3, initialDelayMs: number = 1000): Promise<string> {
    const loginUrl = `${config.apiBaseUrl}/auth/login`;
    let lastError: any = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        logger.info(
          { email: config.jwtEmail, url: loginUrl, attempt, maxRetries },
          "Authenticating MCP client with NestJS backend..."
        );
        const response = await axios.post(loginUrl, {
          email: config.jwtEmail,
          password: config.jwtPassword,
        });

        const { accessToken } = response.data;
        if (!accessToken) {
          throw new Error("Backend returned a successful response but no accessToken was present");
        }

        this.applyTokens(response.data);
        logger.info({ attempt, maxRetries }, "MCP client authenticated successfully");
        return accessToken;
      } catch (error: any) {
        lastError = error;
        const status = error.response?.status;
        const responseData = error.response?.data;

        // Wrong credentials / malformed request. No number of retries fixes
        // this, and every attempt spends the login rate-limit budget that the
        // next container start will need.
        if (status === 400 || status === 401 || status === 403) {
          logger.error(
            { url: loginUrl, status, responseData, attempt, error: error.message },
            "FATAL: backend rejected the MCP credentials — not retrying, this is not a transient failure"
          );
          throw new MCPError(
            MCPErrorCode.AUTH_FAILED,
            `Backend rejected the MCP credentials (HTTP ${status}) at ${loginUrl}. ` +
            `Check MCP_AUTH_EMAIL and MCP_AUTH_PASSWORD — the account must exist in the API's database. ` +
            `Not retried: retrying a rejected login only burns the /auth/login rate limit.`,
            { url: loginUrl, status, responseData }
          );
        }

        // Already rate limited. Further attempts cannot succeed inside the
        // window and only delay its reset.
        if (status === 429) {
          const retryAfter = error.response?.headers?.["retry-after"];
          logger.error(
            { url: loginUrl, status, responseData, attempt, retryAfter },
            "FATAL: login rate limit exhausted — not retrying"
          );
          throw new MCPError(
            MCPErrorCode.AUTH_FAILED,
            `The backend login endpoint is rate limiting this client (HTTP 429) at ${loginUrl}. ` +
            `${retryAfter ? `Retry after ${retryAfter}s. ` : "The window is 60s by default. "}` +
            `If this repeats on every start, the container is crash-looping into its own rate limit: ` +
            `stop it, wait for the window to drain, then fix the underlying credential or connectivity error.`,
            { url: loginUrl, status, responseData, retryAfter }
          );
        }

        if (attempt === maxRetries) {
          logger.error(
            { url: loginUrl, status, responseData, attempt, maxRetries, error: error.message },
            "FATAL: MCP startup authentication failed after all retries — server cannot start"
          );
          break;
        }

        const delayMs = initialDelayMs * Math.pow(1.5, attempt - 1);
        logger.warn(
          {
            url: loginUrl,
            status,
            attempt,
            maxRetries,
            nextRetryInMs: Math.round(delayMs),
            error: error.message,
          },
          `MCP backend connection/auth attempt failed. Waiting ${Math.round(delayMs)}ms before retry...`
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    const status = lastError?.response?.status;
    const responseData = lastError?.response?.data;

    throw new MCPError(
      MCPErrorCode.AUTH_FAILED,
      `MCP startup authentication failed after ${maxRetries} attempts (HTTP ${status || "N/A"}): ${lastError?.message}. ` +
      `Attempted URL: ${loginUrl}. Check API_BASE_URL, MCP_AUTH_EMAIL, and MCP_AUTH_PASSWORD.`,
      { url: loginUrl, status, responseData }
    );
  }

  /**
   * Returns true if the AuthManager currently holds a token
   * (regardless of expiry — getToken handles refresh).
   */
  hasToken(): boolean {
    return this.accessToken !== null;
  }

  clearToken(): void {
    this.accessToken = null;
    this.tokenExpiry = 0;
    this.refreshTokenValue = null;
  }

  /**
   * Stores a token pair. `expiresIn` describes the ACCESS token and is now
   * accurate — the API used to return a hardcoded 3600 while the token actually
   * lived 7 days, so the refresh schedule was based on a fiction. The 60s
   * safety margin in getToken() means we renew slightly early rather than
   * discovering expiry mid tool call.
   */
  private applyTokens(data: { accessToken: string; refreshToken?: string; expiresIn?: number }): void {
    this.accessToken = data.accessToken;
    this.tokenExpiry = Date.now() + (data.expiresIn || 900) * 1000;
    if (data.refreshToken) this.refreshTokenValue = data.refreshToken;
  }
}

export const authManager = new AuthManager();
