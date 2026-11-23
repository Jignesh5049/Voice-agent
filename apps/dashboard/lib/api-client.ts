const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000/api/v1";

export class ApiError extends Error {
  constructor(
    public status: number,
    public message: string,
    public data?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const AUTH_TOKEN_KEY = "app_auth_token";
const LEGACY_AUTH_TOKEN_KEY = "yc_auth_token";

/**
 * Broadcast name fired whenever the session ends — either an explicit logout
 * or the api-client clearing a rejected token on a 401. The app shell listens
 * for this so in-memory auth state (the Zustand `currentUser`) is reset in the
 * same tick as the token, instead of lingering until the next hard reload.
 */
export const AUTH_LOGOUT_EVENT = "app:auth-logout";

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  const current = localStorage.getItem(AUTH_TOKEN_KEY);
  if (current) return current;
  const legacy = localStorage.getItem(LEGACY_AUTH_TOKEN_KEY);
  if (legacy) {
    localStorage.setItem(AUTH_TOKEN_KEY, legacy);
    localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
    return legacy;
  }
  return null;
}

export function setAuthToken(token: string | null): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
  if (token) {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(AUTH_TOKEN_KEY);
  }
}

/**
 * Clear the token AND tell the rest of the app the session is gone. Use this
 * for any end-of-session path; `setAuthToken(null)` alone only touches storage
 * and leaves the in-memory `currentUser` stale.
 */
export function clearSession(): void {
  if (typeof window === "undefined") return;
  setAuthToken(null);
  window.dispatchEvent(new CustomEvent(AUTH_LOGOUT_EVENT));
}

/**
 * Single-flight refresh. When many requests 401 at once (a whole dashboard of
 * queries firing after the 15-minute access token expired), they must not each
 * POST /auth/refresh — the refresh token rotates on every use, so the first
 * call invalidates the token the rest are about to send, which the backend
 * reads as token reuse and nukes every session. So the first 401 starts one
 * refresh and everyone else awaits the same promise.
 */
let refreshInFlight: Promise<boolean> | null = null;

async function performRefresh(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE_URL}/auth/refresh`, {
      method: "POST",
      // The refresh token is the httpOnly cookie; it rides along on this call
      // and the browser never exposes it to JS.
      credentials: "include",
    });
    if (!res.ok) return false;
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (data?.accessToken) {
      setAuthToken(data.accessToken);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * De-duplicated refresh: concurrent callers share one in-flight request.
 */
export function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = performRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

function buildHeaders(options: RequestInit): Record<string, string> {
  const headers: Record<string, string> = {
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...(options.headers as Record<string, string>),
  };
  const token = getAuthToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const url = endpoint.startsWith("http") ? endpoint : `${BASE_URL}${endpoint.startsWith("/") ? "" : "/"}${endpoint}`;

  // Never try to refresh-and-retry the auth endpoints themselves — a 401 from
  // /auth/refresh IS the signal that the session is truly gone, and retrying
  // it would loop.
  const isAuthEndpoint =
    endpoint.includes("/auth/refresh") || endpoint.includes("/auth/login");

  const doFetch = () =>
    fetch(url, {
      ...options,
      headers: buildHeaders(options),
      // Send the httpOnly refresh cookie on every call so a mid-session refresh
      // Just Works without the app ever touching the token.
      credentials: "include",
    });

  let response = await doFetch();

  // Access token expired (or rejected) but we may still hold a valid refresh
  // cookie. Try exactly one silent refresh, then replay the original request.
  if (response.status === 401 && !isAuthEndpoint && typeof window !== "undefined") {
    const refreshed = await refreshSession();
    if (refreshed) {
      response = await doFetch();
    }
  }

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    const obj = data && typeof data === "object" ? (data as { message?: string; error?: { message?: string } }) : null;
    const errorMessage =
      obj?.message ||
      obj?.error?.message ||
      (typeof data === "string" ? data : `HTTP ${response.status} Error`);

    if (response.status === 401 && typeof window !== "undefined") {
      // Still 401 after a refresh attempt — the refresh token is revoked,
      // expired, or absent. The session is genuinely dead: clear the access
      // token AND broadcast the logout so the app shell drops `currentUser`
      // immediately instead of rendering admin chrome over empty, 401-ing data.
      clearSession();
    }

    throw new ApiError(response.status, Array.isArray(errorMessage) ? errorMessage.join("; ") : errorMessage, data);
  }

  return data as T;
}

export const apiClient = {
  get: <T>(endpoint: string, options?: RequestInit) =>
    request<T>(endpoint, { ...options, method: "GET" }),

  post: <T>(endpoint: string, body?: unknown, options?: RequestInit) =>
    request<T>(endpoint, {
      ...options,
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    }),

  patch: <T>(endpoint: string, body?: unknown, options?: RequestInit) =>
    request<T>(endpoint, {
      ...options,
      method: "PATCH",
      body: body ? JSON.stringify(body) : undefined,
    }),

  delete: <T>(endpoint: string, options?: RequestInit) =>
    request<T>(endpoint, { ...options, method: "DELETE" }),
};
