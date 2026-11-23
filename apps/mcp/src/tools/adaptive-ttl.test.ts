import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { menuTtl, settingsTtl } from "./index";
import { eventStreamClient } from "../clients/socket";

/**
 * The property that makes a long cache safe.
 *
 * A long TTL is only correct while the backend can tell us the menu changed.
 * When the socket is down nothing can, so the cache must shorten itself — a
 * fixed long TTL would turn a socket outage into an hour of stale menu, which
 * is the exact shape of failure this repo keeps producing: a mechanism that
 * looks correct and has quietly stopped working.
 *
 * These call the real menuTtl()/settingsTtl(), not a copy of their logic.
 */
function withLiveness<T>(isLive: boolean, fn: () => T): T {
  const original = eventStreamClient.isLive;
  (eventStreamClient as any).isLive = () => isLive;
  try {
    return fn();
  } finally {
    (eventStreamClient as any).isLive = original;
  }
}

describe("adaptive cache TTL", () => {
  it("uses a long menu TTL while invalidation is live", () => {
    const live = withLiveness(true, menuTtl);
    const blind = withLiveness(false, menuTtl);
    assert.ok(live > blind, `expected live (${live}) > blind (${blind})`);
  });

  it("shortens the menu TTL when the socket is down", () => {
    // Bounded so stale data cannot outlive a single phone call when nothing
    // can correct it.
    assert.ok(withLiveness(false, menuTtl) <= 60_000);
  });

  it("keeps settings tighter than the menu in both states", () => {
    // Trading status decides whether we take orders at all.
    assert.ok(withLiveness(true, settingsTtl) < withLiveness(true, menuTtl));
    assert.ok(withLiveness(false, settingsTtl) <= withLiveness(false, menuTtl));
  });
});
