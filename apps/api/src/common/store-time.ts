/** All trading reports use the shop's calendar, independent of host/browser TZ. */
export const STORE_TZ = "Australia/Adelaide";
export type Timeframe = "today" | "7d" | "30d" | "12m";
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: STORE_TZ, year: "numeric", month: "2-digit", day: "2-digit",
});

export function storeDate(at = new Date()): string {
  const parts = dateFormatter.formatToParts(at);
  const get = (type: string) => parts.find(p => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function storeMidnight(day: string): Date {
  const naive = Date.parse(`${day}T00:00:00Z`);
  let instant = naive;
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: STORE_TZ, hourCycle: "h23", year: "numeric", month: "2-digit",
      day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(instant));
    const get = (type: string) => Number(parts.find(p => p.type === type)!.value);
    const local = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    instant += naive - local;
  }
  return new Date(instant);
}

export function storeDayBounds(day = storeDate()) {
  return { start: storeMidnight(day), end: storeMidnight(shiftDay(day, 1)) };
}

export function reportRange(timeframe: Timeframe, now = new Date()) {
  const today = storeDate(now);
  let first = today;
  if (timeframe === "12m") {
    const date = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - 11);
    first = date.toISOString().slice(0, 10);
  } else if (timeframe !== "today") {
    first = shiftDay(today, -(timeframe === "30d" ? 29 : 6));
  }
  return { start: storeMidnight(first), end: storeDayBounds(today).end };
}

export function previousReportRange(timeframe: Timeframe, now = new Date()) {
  const end = reportRange(timeframe, now).start;
  const endDay = storeDate(end);
  if (timeframe === "12m") {
    const date = new Date(`${endDay}T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - 12);
    return { start: storeMidnight(date.toISOString().slice(0, 10)), end };
  }
  const days = timeframe === "30d" ? 30 : timeframe === "7d" ? 7 : 1;
  return { start: storeMidnight(shiftDay(endDay, -days)), end };
}
