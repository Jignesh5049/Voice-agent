/**
 * Trading hours evaluation. Pure, so it can be tested at any time of day
 * without mocking the system clock.
 *
 * The rule this encodes: unknown hours are NOT the same as being open. The old
 * behaviour defaulted to open on a cache miss, which meant the voice agent took
 * orders for a closed shop.
 */

/** One day's schedule. Matches the dashboard's OpeningHour type exactly. */
export interface OpeningHour {
  /** Full English weekday name, e.g. "Monday". */
  day: string;
  /** "HH:mm" local. */
  open: string;
  close: string;
  /** Closed all day, regardless of open/close. */
  isClosed: boolean;
}

export interface TradingHoursInput {
  /** Manual master switch. */
  isOpen: boolean;
  /** OPEN | CLOSED | BUSY | TEMPORARILY_CLOSED */
  currentStatus: string;
  /**
   * Per-day schedule. When present this decides the day's hours; opensAt and
   * closesAt below are then ignored as inputs and recomputed as outputs.
   */
  openingHours?: OpeningHour[] | null;
  /** Legacy single pair, still honoured when no per-day schedule is set. */
  opensAt: string | null;
  closesAt: string | null;
  timezone: string;
  /** Auto-accept toggle — a shop can be open but not taking phone orders. */
  isAutoAccept: boolean;
  statusMessage?: string | null;
}

export interface TradingHoursResult {
  isOpen: boolean;
  acceptingOrders: boolean;
  currentStatus: string;
  /** Why, in words a caller can be told directly. */
  message: string;
  opensAt: string | null;
  closesAt: string | null;
  withinTradingHours: boolean | null;
  localTime: string;
}

/** Minutes since local midnight, or null if the value isn't "HH:mm". */
export function parseHhMm(value: string | null | undefined): number | null {
  if (!value) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Current local time as minutes since midnight in the given IANA timezone. */
export function localMinutes(timezone: string, now = new Date()): number {
  // en-GB gives 24h "HH:mm", avoiding AM/PM parsing.
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  return parseHhMm(formatted) ?? 0;
}

export function localTimeString(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
}

/**
 * True if `now` falls inside the window. Handles windows that cross midnight
 * (17:00–02:00), which a late-night takeaway actually has — treating that as an
 * empty range would close the shop during its busiest hours.
 */
export function isWithinWindow(
  openMin: number,
  closeMin: number,
  nowMin: number,
): boolean {
  if (openMin === closeMin) return true; // 24 hours
  if (openMin < closeMin) return nowMin >= openMin && nowMin < closeMin;
  return nowMin >= openMin || nowMin < closeMin; // crosses midnight
}

/** Full weekday name in the store's timezone — not the server's. */
export function localWeekday(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-AU", { timeZone: timezone, weekday: "long" }).format(now);
}

/**
 * Today's entry from a per-day schedule.
 *
 * Case-insensitive on the day name: the dashboard writes "Monday", but a
 * hand-edited row or a different locale could differ, and silently failing to
 * match would report the shop closed all day.
 */
export function todaysHours(
  openingHours: OpeningHour[] | null | undefined,
  timezone: string,
  now = new Date(),
): OpeningHour | null {
  if (!Array.isArray(openingHours) || openingHours.length === 0) return null;
  const today = localWeekday(timezone, now).toLowerCase();
  return openingHours.find((h) => String(h?.day ?? "").toLowerCase() === today) ?? null;
}

export function evaluateTradingHours(
  input: TradingHoursInput,
  now = new Date(),
): TradingHoursResult {
  const timezone = input.timezone || "Australia/Adelaide";
  const localTime = localTimeString(timezone, now);

  // Per-day schedule wins when present. opensAt/closesAt then become derived
  // OUTPUTS for today, so the MCP and the agent keep seeing one pair.
  const today = todaysHours(input.openingHours, timezone, now);

  let effectiveOpensAt = input.opensAt;
  let effectiveClosesAt = input.closesAt;
  let closedAllDay = false;

  if (today) {
    closedAllDay = today.isClosed === true;
    effectiveOpensAt = closedAllDay ? null : today.open ?? null;
    effectiveClosesAt = closedAllDay ? null : today.close ?? null;
  }

  // "Closed today" is a definite answer, unlike unknown hours.
  if (closedAllDay) {
    return {
      isOpen: false,
      acceptingOrders: false,
      currentStatus: "CLOSED",
      message: input.statusMessage || "We're closed today.",
      opensAt: null,
      closesAt: null,
      withinTradingHours: false,
      localTime,
    };
  }

  const openMin = parseHhMm(effectiveOpensAt);
  const closeMin = parseHhMm(effectiveClosesAt);
  const hoursKnown = openMin !== null && closeMin !== null;

  const withinTradingHours = hoursKnown
    ? isWithinWindow(openMin, closeMin, localMinutes(timezone, now))
    : null;

  const status = (input.currentStatus || "OPEN").toUpperCase();
  const manuallyClosed = status === "CLOSED" || status === "TEMPORARILY_CLOSED";

  // Manual switch wins. A staff member closing early must not be overridden by
  // the schedule still saying it is trading hours.
  if (!input.isOpen || manuallyClosed) {
    return {
      isOpen: false,
      acceptingOrders: false,
      currentStatus: manuallyClosed ? status : "CLOSED",
      message:
        input.statusMessage ||
        (effectiveOpensAt
          ? `We're closed at the moment. We reopen at ${effectiveOpensAt}.`
          : "We're closed at the moment."),
      opensAt: effectiveOpensAt,
      closesAt: effectiveClosesAt,
      withinTradingHours,
      localTime,
    };
  }

  // Outside the schedule.
  if (withinTradingHours === false) {
    return {
      isOpen: false,
      acceptingOrders: false,
      currentStatus: "CLOSED",
      message:
        input.statusMessage ||
        `We're closed right now. We open at ${effectiveOpensAt} and close at ${effectiveClosesAt}.`,
      opensAt: effectiveOpensAt,
      closesAt: effectiveClosesAt,
      withinTradingHours,
      localTime,
    };
  }

  // Open, but not necessarily taking orders.
  const acceptingOrders = input.isAutoAccept;
  return {
    isOpen: true,
    acceptingOrders,
    currentStatus: status === "BUSY" ? "BUSY" : "OPEN",
    message: acceptingOrders
      ? status === "BUSY"
        ? "We're open but very busy, so orders may take a little longer."
        : "We're open and accepting orders."
      : "We're open but not taking phone orders at the moment.",
    opensAt: effectiveOpensAt,
    closesAt: effectiveClosesAt,
    withinTradingHours,
    localTime,
  };
}
