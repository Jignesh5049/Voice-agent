import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TtlCache } from "./ttlCache";

describe("TtlCache", () => {
  it("serves a hit without re-running the loader", async () => {
    const cache = new TtlCache(1000);
    let calls = 0;
    const load = async () => {
      calls++;
      return "value";
    };

    assert.equal(await cache.get("k", load), "value");
    assert.equal(await cache.get("k", load), "value");
    assert.equal(calls, 1);
  });

  it("re-fetches once the TTL has passed", async () => {
    const cache = new TtlCache(20);
    let calls = 0;
    const load = async () => {
      calls++;
      return calls;
    };

    assert.equal(await cache.get("k", load), 1);
    await new Promise((r) => setTimeout(r, 35));
    assert.equal(await cache.get("k", load), 2, "expired entries must not be served");
  });

  it("NEVER caches a failure", async () => {
    // An outage cached as a result would be replayed for the whole TTL, and
    // getLiveMenu relies on BACKEND_UNAVAILABLE being distinguishable from an
    // empty menu. A cached error breaks that distinction.
    const cache = new TtlCache(10_000);
    let calls = 0;

    await assert.rejects(
      cache.get("k", async () => {
        calls++;
        throw new Error("backend down");
      }),
    );

    // Backend recovers — the next call must reach it, not replay the error.
    const value = await cache.get("k", async () => {
      calls++;
      return "recovered";
    });

    assert.equal(value, "recovered");
    assert.equal(calls, 2);
  });

  it("collapses concurrent misses into one request", async () => {
    // Three tool calls arriving together used to mean three identical /menu
    // fetches. Without this, the cache moves load around rather than removing it.
    const cache = new TtlCache(1000);
    let calls = 0;
    const load = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 20));
      return "shared";
    };

    const results = await Promise.all([
      cache.get("k", load),
      cache.get("k", load),
      cache.get("k", load),
    ]);

    assert.deepEqual(results, ["shared", "shared", "shared"]);
    assert.equal(calls, 1, `expected a single in-flight request, got ${calls}`);
  });

  it("lets a failed in-flight request be retried immediately", async () => {
    const cache = new TtlCache(1000);
    let calls = 0;
    const failing = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 10));
      throw new Error("nope");
    };

    await Promise.allSettled([cache.get("k", failing), cache.get("k", failing)]);
    // Both share one in-flight attempt...
    assert.equal(calls, 1);

    // ...but the slot must be released, or the key is poisoned forever.
    await assert.rejects(cache.get("k", failing));
    assert.equal(calls, 2);
  });

  it("invalidate forces the next read to the backend", async () => {
    const cache = new TtlCache(10_000);
    let calls = 0;
    const load = async () => {
      calls++;
      return calls;
    };

    assert.equal(await cache.get("k", load), 1);
    cache.invalidate("k");
    assert.equal(await cache.get("k", load), 2);
  });

  it("keys are independent", async () => {
    const cache = new TtlCache(1000);
    assert.equal(await cache.get("a", async () => "A"), "A");
    assert.equal(await cache.get("b", async () => "B"), "B");
    assert.equal(await cache.get("a", async () => "changed"), "A");
  });
});
