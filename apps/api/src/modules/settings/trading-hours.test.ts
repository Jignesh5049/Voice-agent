import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateTradingHours, isWithinWindow, parseHhMm } from "./trading-hours";

/** 2026-08-23 at the given Adelaide local hour, as a UTC Date. */
function adelaideAt(hhmm: string): Date {
  const [h, m] = hhmm.split(":").map(Number);
  // Adelaide is UTC+9:30 in August (no DST).
  const utcMinutes = h * 60 + m - (9 * 60 + 30);
  const d = new Date(Date.UTC(2026, 7, 23, 0, 0, 0));
  d.setUTCMinutes(d.getUTCMinutes() + utcMinutes);
  return d;
}

const base = {
  isOpen: true,
  currentStatus: "OPEN",
  opensAt: "09:00",
  closesAt: "21:00",
  timezone: "Australia/Adelaide",
  isAutoAccept: true,
  statusMessage: null,
};

describe("evaluateTradingHours", () => {
  it("is open inside trading hours", () => {
    const r = evaluateTradingHours(base, adelaideAt("12:00"));
    assert.equal(r.isOpen, true);
    assert.equal(r.acceptingOrders, true);
  });

  it("is closed before opening and after closing", () => {
    for (const t of ["07:30", "22:30", "03:00"]) {
      const r = evaluateTradingHours(base, adelaideAt(t));
      assert.equal(r.isOpen, false, `expected closed at ${t}`);
      assert.equal(r.acceptingOrders, false, `expected not accepting at ${t}`);
    }
  });

  it("closes exactly at closesAt, not a minute after", () => {
    assert.equal(evaluateTradingHours(base, adelaideAt("20:59")).isOpen, true);
    assert.equal(evaluateTradingHours(base, adelaideAt("21:00")).isOpen, false);
  });

  it("handles a window that crosses midnight", () => {
    // A late-night takeaway. Treating 17:00-02:00 as an empty range would close
    // the shop during its busiest hours.
    const late = { ...base, opensAt: "17:00", closesAt: "02:00" };
    assert.equal(evaluateTradingHours(late, adelaideAt("18:00")).isOpen, true);
    assert.equal(evaluateTradingHours(late, adelaideAt("23:30")).isOpen, true);
    assert.equal(evaluateTradingHours(late, adelaideAt("01:30")).isOpen, true);
    assert.equal(evaluateTradingHours(late, adelaideAt("03:00")).isOpen, false);
    assert.equal(evaluateTradingHours(late, adelaideAt("12:00")).isOpen, false);
  });

  it("lets the manual switch close the shop during trading hours", () => {
    // Staff closing early must not be overridden by the schedule.
    const r = evaluateTradingHours({ ...base, isOpen: false }, adelaideAt("12:00"));
    assert.equal(r.isOpen, false);
    assert.equal(r.acceptingOrders, false);
  });

  it("treats TEMPORARILY_CLOSED as closed even inside hours", () => {
    const r = evaluateTradingHours(
      { ...base, currentStatus: "TEMPORARILY_CLOSED" },
      adelaideAt("12:00"),
    );
    assert.equal(r.isOpen, false);
    assert.equal(r.acceptingOrders, false);
  });

  it("BUSY still accepts orders", () => {
    const r = evaluateTradingHours({ ...base, currentStatus: "BUSY" }, adelaideAt("12:00"));
    assert.equal(r.isOpen, true);
    assert.equal(r.acceptingOrders, true);
    assert.match(r.message, /busy/i);
  });

  it("can be open but not accepting phone orders", () => {
    const r = evaluateTradingHours({ ...base, isAutoAccept: false }, adelaideAt("12:00"));
    assert.equal(r.isOpen, true);
    assert.equal(r.acceptingOrders, false);
  });

  it("uses the configured status message when closed", () => {
    const r = evaluateTradingHours(
      { ...base, isOpen: false, statusMessage: "Closed for a family funeral, back Monday." },
      adelaideAt("12:00"),
    );
    assert.equal(r.message, "Closed for a family funeral, back Monday.");
  });

  it("does not treat unknown hours as a 24/7 schedule", () => {
    // The old code defaulted a cache miss to isOpen: true with 09:00-22:00
    // literals. Unknown hours must fall back to the manual switch, and
    // withinTradingHours must report null rather than true.
    const unknown = { ...base, opensAt: null, closesAt: null };

    const open = evaluateTradingHours(unknown, adelaideAt("03:00"));
    assert.equal(open.withinTradingHours, null);
    assert.equal(open.isOpen, true, "manual switch is on, so it stays open");

    const closed = evaluateTradingHours({ ...unknown, isOpen: false }, adelaideAt("12:00"));
    assert.equal(closed.isOpen, false);
  });

  it("reports the timezone's local time, not the server's", () => {
    const r = evaluateTradingHours(base, adelaideAt("12:00"));
    assert.equal(r.localTime, "12:00");
  });
});

describe("isWithinWindow", () => {
  it("treats an equal open and close as 24 hours", () => {
    assert.equal(isWithinWindow(0, 0, 0), true);
    assert.equal(isWithinWindow(600, 600, 1439), true);
  });
});

describe("parseHhMm", () => {
  it("accepts valid times and rejects everything else", () => {
    assert.equal(parseHhMm("09:00"), 540);
    assert.equal(parseHhMm("9:05"), 545);
    assert.equal(parseHhMm("23:59"), 1439);
    for (const bad of ["24:00", "12:60", "noon", "", null, undefined, "9"]) {
      assert.equal(parseHhMm(bad as any), null, `expected null for ${JSON.stringify(bad)}`);
    }
  });
});

const week = (overrides: Partial<Record<string, { open: string; close: string; isClosed: boolean }>> = {}) =>
  ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day) => ({
    day,
    open: "09:00",
    close: "21:00",
    isClosed: false,
    ...(overrides[day] ?? {}),
  }));

describe("per-day opening hours", () => {
  // 2026-08-23 is a Sunday; adelaideAt() builds times on that date.
  const perDay = { ...base, opensAt: null, closesAt: null };

  it("uses today's entry, not a single global pair", () => {
    const r = evaluateTradingHours(
      { ...perDay, openingHours: week({ Sunday: { open: "11:00", close: "16:00", isClosed: false } }) },
      adelaideAt("12:00"),
    );
    assert.equal(r.isOpen, true);
    // opensAt/closesAt are derived for TODAY, so the MCP and the agent still
    // see one pair and need no changes.
    assert.equal(r.opensAt, "11:00");
    assert.equal(r.closesAt, "16:00");
  });

  it("respects a different day's hours without leaking them into today", () => {
    // Open 11-16 on Sunday. Monday's 09:00 must not make 10:00 Sunday "open".
    const r = evaluateTradingHours(
      { ...perDay, openingHours: week({ Sunday: { open: "11:00", close: "16:00", isClosed: false } }) },
      adelaideAt("10:00"),
    );
    assert.equal(r.isOpen, false);
  });

  it("treats isClosed as a definite closed, not unknown hours", () => {
    const r = evaluateTradingHours(
      { ...perDay, openingHours: week({ Sunday: { open: "09:00", close: "21:00", isClosed: true } }) },
      adelaideAt("12:00"),
    );
    assert.equal(r.isOpen, false);
    assert.equal(r.acceptingOrders, false);
    assert.equal(r.withinTradingHours, false, "closed-all-day is known, not unknown");
    assert.equal(r.opensAt, null);
  });

  it("still honours the manual switch over the schedule", () => {
    const r = evaluateTradingHours(
      { ...perDay, isOpen: false, openingHours: week() },
      adelaideAt("12:00"),
    );
    assert.equal(r.isOpen, false);
  });

  it("supports per-day midnight-crossing hours", () => {
    const late = week({ Sunday: { open: "17:00", close: "02:00", isClosed: false } });
    assert.equal(evaluateTradingHours({ ...perDay, openingHours: late }, adelaideAt("23:00")).isOpen, true);
    assert.equal(evaluateTradingHours({ ...perDay, openingHours: late }, adelaideAt("01:00")).isOpen, true);
    assert.equal(evaluateTradingHours({ ...perDay, openingHours: late }, adelaideAt("12:00")).isOpen, false);
  });

  it("falls back to the legacy pair when no per-day schedule is set", () => {
    const r = evaluateTradingHours({ ...base, openingHours: null }, adelaideAt("12:00"));
    assert.equal(r.isOpen, true);
    assert.equal(r.opensAt, "09:00");
  });

  it("matches the day name case-insensitively", () => {
    // A hand-edited row or different locale must not silently close the shop.
    const lower = week().map((h) => ({ ...h, day: h.day.toLowerCase() }));
    assert.equal(evaluateTradingHours({ ...perDay, openingHours: lower }, adelaideAt("12:00")).isOpen, true);
  });

  it("ignores an empty or malformed schedule rather than closing the shop", () => {
    assert.equal(evaluateTradingHours({ ...base, openingHours: [] }, adelaideAt("12:00")).isOpen, true);
    assert.equal(
      evaluateTradingHours({ ...base, openingHours: [{ day: "Narnia", open: "1", close: "2", isClosed: false }] }, adelaideAt("12:00")).isOpen,
      true,
      "no entry for today falls back to the legacy pair",
    );
  });
});
