export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

type Tokens = { accessToken: string; refreshToken: string };
export type Profile = {
  id: string;
  email: string;
  name: string | null;
  role: string;
};
type Method = 'GET' | 'POST' | 'PATCH';
type Fetch = typeof fetch;

export function createApi(
  base: string,
  expired: () => void,
  transport: Fetch = fetch,
) {
  let tokens: Tokens | null = null;
  let refresh: Promise<void> | null = null;
  let generation = 0;

  async function send<T>(
    path: string,
    method: Method = 'GET',
    body?: object,
    access?: string,
  ): Promise<T> {
    if (!base)
      throw new ApiError(0, 'Set the trusted API URL before building the app.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await transport(base + path, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(access ? { Authorization: 'Bearer ' + access } : {}),
        },
        credentials: 'omit',
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const messages = data?.message;
        const message = Array.isArray(messages)
          ? messages.join(' · ')
          : messages;
        throw new ApiError(
          response.status,
          typeof message === 'string'
            ? message
            : 'Request failed (' + response.status + ').',
        );
      }
      if (data === null && response.status !== 204)
        throw new ApiError(
          502,
          'The server did not return JSON. Check the API URL.',
        );
      return data as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        0,
        'Could not reach the restaurant server. Check your connection and try again.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  function checked(pair: Tokens) {
    if (!pair?.accessToken || !pair.refreshToken)
      throw new ApiError(
        502,
        'The server did not return a native app session.',
      );
    return pair;
  }

  async function renew() {
    if (!tokens) throw new ApiError(401, 'Sign in again to continue.');
    if (!refresh) {
      const session = generation;
      refresh = send<Tokens>('/auth/refresh', 'POST', {
        refreshToken: tokens.refreshToken,
      })
        .then(pair => {
          if (generation === session) tokens = checked(pair);
        })
        .catch(error => {
          if (
            generation === session &&
            error instanceof ApiError &&
            error.status === 401
          ) {
            tokens = null;
            expired();
          }
          throw error;
        })
        .finally(() => {
          refresh = null;
        });
    }
    return refresh;
  }

  async function authenticated<T>(
    path: string,
    method: Method = 'GET',
    body?: object,
  ) {
    if (!tokens) throw new ApiError(401, 'Sign in again to continue.');
    const session = generation;
    const access = tokens.accessToken;
    try {
      return await send<T>(path, method, body, access);
    } catch (error) {
      if (
        !(error instanceof ApiError) ||
        error.status !== 401 ||
        generation !== session ||
        !tokens
      )
        throw error;
      if (tokens.accessToken === access) await renew();
      if (generation !== session || !tokens)
        throw new ApiError(401, 'Sign in again to continue.');
      return send<T>(path, method, body, tokens.accessToken);
    }
  }

  return {
    async login(email: string, password: string): Promise<Profile> {
      generation++;
      tokens = checked(
        await send<Tokens>('/auth/login', 'POST', { email, password }),
      );
      try {
        return await authenticated<Profile>('/auth/me');
      } catch (error) {
        tokens = null;
        throw error;
      }
    },
    async logout() {
      // Wait for a rotating token before revoking it; always drop local credentials.
      if (refresh) await refresh.catch(() => undefined);
      const token = tokens?.refreshToken;
      generation++;
      tokens = null;
      if (token) await send('/auth/logout', 'POST', { refreshToken: token });
    },
    get: <T>(path: string) => authenticated<T>(path),
    post: <T>(path: string, body: object) =>
      authenticated<T>(path, 'POST', body),
    patch: <T>(path: string, body: object) =>
      authenticated<T>(path, 'PATCH', body),
  };
}

export type Api = ReturnType<typeof createApi>;
export type Status =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'READY'
  | 'COMPLETED'
  | 'CANCELLED';
export type Order = {
  id: string;
  orderNumber: string;
  status: Status;
  paymentStatus: string;
  type: string;
  source: string;
  total: string | number;
  createdAt: string;
  version: number;
  customerName: string;
  customerPhone?: string | null;
  notes?: string | null;
  items?: {
    id: string;
    menuItemName: string;
    quantity: number;
    notes?: string | null;
    modifiers?: { id: string; modifierName: string; quantity: number }[];
  }[];
};
export type Page<T> = {
  data: T[];
  meta: { page: number; totalPages: number; total: number };
};
export type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price: number | string;
  isAvailable: boolean;
};
export type Category = { id: string; name: string; items: MenuItem[] };
export type Summary = {
  generatedAt?: string;
  timeZone?: string;
  range?: { from: string; to: string };
  stats: {
    todayRevenue: number;
    todayOrders: number;
    activeOrders: number;
    averageOrderValue: number;
    todayRevenueDiff?: number | null;
    todayOrdersDiff?: number | null;
    averageOrderValueDiff?: number | null;
  };
  periodStats: {
    revenue: number;
    orders: number;
    averageOrderValue: number;
    revenueDiff?: number | null;
    ordersDiff?: number | null;
    averageOrderValueDiff?: number | null;
  };
  revenueTrend?: { date: string; revenue: number; orders: number }[];
  topItems?: {
    name: string;
    salesCount: number;
    revenue: number;
    category: string;
  }[];
  categorySales?: { name: string; value: number; revenue: number }[];
  peakHours?: { hour: string; orders: number }[];
};
export type OpeningHour = {
  day: string;
  open: string;
  close: string;
  isClosed: boolean;
};
export type StoreStatus = 'OPEN' | 'CLOSED' | 'BUSY' | 'TEMPORARILY_CLOSED';
export type StoreSettings = {
  restaurantId?: string;
  name?: string;
  isOpen?: boolean;
  acceptingOrders?: boolean;
  currentStatus?: StoreStatus;
  openingHours?: OpeningHour[];
  opensAt?: string | null;
  closesAt?: string | null;
  withinTradingHours?: boolean | null;
  localTime?: string;
  timezone?: string;
  isAutoAccept?: boolean;
  message?: string;
  printerEnabled?: boolean;
  printerIp?: string | null;
  printerPort?: number;
  printerType?: string;
  printerWidth?: number;
};
export type UpdateSettingsPayload = {
  name?: string;
  timezone?: string;
  isAutoAccept?: boolean;
  isOpen?: boolean;
  currentStatus?: StoreStatus;
  openingHours?: OpeningHour[];
  message?: string;
  printerEnabled?: boolean;
  printerIp?: string | null;
  printerPort?: number;
  printerType?: string;
  printerWidth?: number;
};
export type FailedPrintJob = {
  id: string;
  orderId: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  order?: { orderNumber: string; customerName: string; createdAt: string };
};
export type PrinterTestResult = {
  ok: boolean;
  error?: string;
};
export type Customer = {
  name: string | null;
  orderCount: number;
  loyaltyPoints: number | null;
  smsStatus: string;
};

export const label = (value: string) =>
  value
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^./, c => c.toUpperCase());
export const price = (value: string | number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(
    Number(value),
  );

export function orderPath(page: number, status: Status | 'ALL', search = '') {
  return (
    '/orders?page=' +
    page +
    '&limit=20' +
    (status === 'ALL' ? '' : '&status=' + status) +
    (search.trim() ? '&search=' + encodeURIComponent(search.trim()) : '')
  );
}

export const nextStatus: Partial<Record<Status, Status>> = {
  PENDING: 'CONFIRMED',
  CONFIRMED: 'PREPARING',
  PREPARING: 'READY',
  READY: 'COMPLETED',
};
