import { describe, it } from "node:test";
import { z } from "zod";
import assert from "node:assert/strict";
import axios from "axios";
import { getLiveMenu, allTools, isRealCustomerName, backendCache, resolveChoices, calculateCartTotals } from "./index";
import { normalizePhone, isUsablePhoneInput, formatForSpeech } from "../utils/phone";
import { backendClient } from "../clients/backend";
import { authManager } from "../auth";
import { sessionManager, modifierFingerprint } from "../session/cartStore";
import { MCPError, MCPErrorCode } from "../utils/errors";
import { RESOURCES } from "../resources";

describe("getLiveMenu empty vs error handling", () => {
  it("returns [] when backend succeeds with 200 and empty array", async () => {
    backendCache.clear();
    const originalGet = backendClient.get;
    try {
      backendClient.get = (async (url: string) => {
        if (url === "/menu") return [];
        return null;
      }) as any;

      const result = await getLiveMenu();
      assert.deepEqual(result, []);
    } finally {
      backendClient.get = originalGet;
    }
  });

  it("returns [] when backend succeeds with 200 and empty categories wrapper", async () => {
    backendCache.clear();
    const originalGet = backendClient.get;
    try {
      backendClient.get = (async (url: string) => {
        if (url === "/menu") return { categories: [] };
        return null;
      }) as any;

      const result = await getLiveMenu();
      assert.deepEqual(result, []);
    } finally {
      backendClient.get = originalGet;
    }
  });

  it("throws MCPError(BACKEND_UNAVAILABLE) on network failure or backend outage", async () => {
    backendCache.clear();
    const originalGet = backendClient.get;
    try {
      backendClient.get = (async (url: string) => {
        if (url === "/menu") {
          const networkError: any = new Error("connect ECONNREFUSED 127.0.0.1:3000");
          networkError.code = "ECONNREFUSED";
          throw networkError;
        }
        return null;
      }) as any;

      await assert.rejects(
        async () => {
          await getLiveMenu();
        },
        (err: any) => {
          assert.ok(err instanceof MCPError, "Should throw an MCPError instance");
          assert.equal(err.errorCode, MCPErrorCode.BACKEND_UNAVAILABLE);
          assert.match(err.message, /Menu is currently unavailable/);
          return true;
        }
      );
    } finally {
      backendClient.get = originalGet;
    }
  });
});

describe("Resources error wrapping", () => {
  it("restaurant://settings resource wraps network failure in MCPError(BACKEND_UNAVAILABLE)", async () => {
    backendCache.clear();
    const originalGet = backendClient.get;
    const settingsResource = RESOURCES.find((r) => r.uri === "restaurant://settings");
    assert.ok(settingsResource, "restaurant://settings resource should exist");

    try {
      backendClient.get = (async (url: string) => {
        if (url === "/settings") {
          throw new Error("Timeout contacting backend /settings");
        }
        return null;
      }) as any;

      await assert.rejects(
        async () => {
          await settingsResource.handler();
        },
        (err: any) => {
          assert.ok(err instanceof MCPError, "Should wrap in MCPError");
          assert.equal(err.errorCode, MCPErrorCode.BACKEND_UNAVAILABLE);
          return true;
        }
      );
    } finally {
      backendClient.get = originalGet;
    }
  });

  it("menu://available resource wraps network failure in MCPError(BACKEND_UNAVAILABLE)", async () => {
    backendCache.clear();
    const originalGet = backendClient.get;
    const menuResource = RESOURCES.find((r) => r.uri === "menu://available");
    assert.ok(menuResource, "menu://available resource should exist");

    try {
      backendClient.get = (async (url: string) => {
        if (url === "/menu") {
          throw new Error("Network error contacting /menu");
        }
        return null;
      }) as any;

      await assert.rejects(
        async () => {
          await menuResource.handler();
        },
        (err: any) => {
          assert.ok(err instanceof MCPError, "Should wrap in MCPError");
          assert.equal(err.errorCode, MCPErrorCode.BACKEND_UNAVAILABLE);
          return true;
        }
      );
    } finally {
      backendClient.get = originalGet;
    }
  });
});

describe("AuthManager startup retries and error handling", () => {
  it("retries on cold start failure before succeeding", async () => {
    const originalPost = axios.post;
    let attempts = 0;

    try {
      axios.post = (async () => {
        attempts++;
        if (attempts < 3) {
          throw new Error("Connection refused - API starting up");
        }
        return { data: { accessToken: "test-jwt-token-xyz", expiresIn: 3600 } };
      }) as any;

      authManager.clearToken();
      const token = await authManager.login(3, 10);
      assert.equal(token, "test-jwt-token-xyz");
      assert.equal(attempts, 3);
      assert.equal(authManager.hasToken(), true);
    } finally {
      axios.post = originalPost;
    }
  });

  it("throws fatal MCPError(AUTH_FAILED) when all retries are exhausted", async () => {
    const originalPost = axios.post;
    try {
      axios.post = (async () => {
        // No response object: a connection-level failure, which IS transient
        // and should exhaust the retry budget.
        throw new Error("connect ECONNREFUSED");
      }) as any;

      authManager.clearToken();
      await assert.rejects(
        async () => {
          await authManager.login(2, 10);
        },
        (err: any) => {
          assert.ok(err instanceof MCPError, "Should throw MCPError");
          assert.equal(err.errorCode, MCPErrorCode.AUTH_FAILED);
          assert.match(err.message, /MCP startup authentication failed after 2 attempts/);
          return true;
        }
      );
    } finally {
      axios.post = originalPost;
    }
  });

  it("does not retry rejected credentials — one attempt, then fatal", async () => {
    const originalPost = axios.post;
    let attempts = 0;
    try {
      axios.post = (async () => {
        attempts++;
        const err: any = new Error("Request failed with status code 401");
        err.response = { status: 401, data: { message: "Invalid credentials" } };
        throw err;
      }) as any;

      authManager.clearToken();
      await assert.rejects(
        async () => {
          await authManager.login(5, 10);
        },
        (err: any) => {
          assert.equal(err.errorCode, MCPErrorCode.AUTH_FAILED);
          assert.match(err.message, /Backend rejected the MCP credentials/);
          return true;
        }
      );
      // Retrying a wrong password cannot succeed, and each attempt spends the
      // /auth/login rate-limit budget the next container start needs.
      assert.equal(attempts, 1, `expected 1 login attempt on 401, got ${attempts}`);
    } finally {
      axios.post = originalPost;
    }
  });

  it("does not retry into an exhausted rate limit — one attempt on 429", async () => {
    const originalPost = axios.post;
    let attempts = 0;
    try {
      axios.post = (async () => {
        attempts++;
        const err: any = new Error("Request failed with status code 429");
        err.response = {
          status: 429,
          headers: { "retry-after": "42" },
          data: { error: { code: "TOO_MANY_REQUESTS" } },
        };
        throw err;
      }) as any;

      authManager.clearToken();
      await assert.rejects(
        async () => {
          await authManager.login(5, 10);
        },
        (err: any) => {
          assert.equal(err.errorCode, MCPErrorCode.AUTH_FAILED);
          assert.match(err.message, /rate limiting this client/);
          assert.match(err.message, /Retry after 42s/);
          return true;
        }
      );
      assert.equal(attempts, 1, `expected 1 login attempt on 429, got ${attempts}`);
    } finally {
      axios.post = originalPost;
    }
  });

  it("stays within the backend login rate limit budget by default", async () => {
    const originalPost = axios.post;
    let attempts = 0;
    try {
      axios.post = (async () => {
        attempts++;
        throw new Error("connect ECONNREFUSED");
      }) as any;

      authManager.clearToken();
      await assert.rejects(async () => {
        await authManager.login(undefined, 1);
      });
      // apps/api rate limits POST /auth/login to 5 points / 60s. A single
      // startup cycle must not consume the whole window, or the next container
      // restart starts already 429'd.
      assert.ok(attempts < 5, `default login attempts (${attempts}) must stay under the API's 5/60s budget`);
    } finally {
      axios.post = originalPost;
    }
  });
});

describe("caller ID / phone normalisation", () => {
  it("rejects an unresolved dynamic-variable template as a phone number", () => {
    // If ElevenLabs cannot resolve the variable it passes the literal through.
    // Without this guard the template becomes someone's phone number — the same
    // failure as the old call_abc123 placeholder.
    assert.equal(normalizePhone("{{system__caller_id}}"), null);
    assert.equal(isUsablePhoneInput("{{system__caller_id}}"), false);

    // These are the cases that actually exercise the `{{` check. The bare
    // sentinel above has no digits, so it would be rejected by the digit test
    // even with the template guard removed — it does not prove the guard works.
    assert.equal(normalizePhone("{{caller_id_1}}"), null);
    assert.equal(normalizePhone("+61{{phone_suffix}}"), null);
    assert.equal(normalizePhone("{{var}}0412345678"), null);
  });

  it("rejects withheld-number sentinels", () => {
    for (const v of ["anonymous", "Anonymous", "unknown", "private", "restricted", "blocked", ""]) {
      assert.equal(normalizePhone(v), null, `expected ${JSON.stringify(v)} to normalise to null`);
    }
  });

  it("maps carrier caller ID and spoken digits to the same key", () => {
    // The carrier gives E.164; the caller says it without the trunk prefix.
    // If these diverged, lookup_customer would miss an existing customer.
    assert.equal(normalizePhone("+61412345678"), "+61412345678");
    assert.equal(normalizePhone("0412345678"), "+61412345678");
    assert.equal(normalizePhone("412345678"), "+61412345678");
    assert.equal(normalizePhone("0412 345 678"), "+61412345678");
  });

  it("formats a number for readback", () => {
    assert.equal(formatForSpeech("+61412345678"), "0412 345 678");
  });
});

describe("identity gates", () => {
  it("rejects placeholder names that the old code used to invent", () => {
    // checkout previously fell back to "Guest" when identity was missing,
    // producing an order the kitchen cannot call out and nobody can text.
    for (const n of ["Guest", "guest", "Anonymous", "Unknown", "Customer", "N/A", "", "  ", "x"]) {
      assert.equal(isRealCustomerName(n), false, `expected ${JSON.stringify(n)} to be rejected`);
    }
    // A name transcribed as pure digits is an ASR failure, not a name.
    assert.equal(isRealCustomerName("0412345678"), false);
    assert.equal(isRealCustomerName("{{caller_name}}"), false);
  });

  it("accepts real names, including non-Latin scripts", () => {
    for (const n of ["Mihir", "Mihir Patel", "Ng", "Zoë", "अनिल", "李明"]) {
      assert.equal(isRealCustomerName(n), true, `expected ${JSON.stringify(n)} to be accepted`);
    }
  });

  it("refuses checkout with no phone on the session or args", async () => {
    backendCache.clear();
    const originalGet = backendClient.get;
    const convId = "test-nophone-" + Date.now();
    try {
      backendClient.get = (async (url: string) => {
        if (url === "/settings") return { isOpen: true, acceptingOrders: true };
        if (url === "/menu") {
          return [{ id: "c1", name: "Burgers", items: [{ id: "item-1", name: "Veg Burger", price: 10, modifierGroups: [] }] }];
        }
        return null;
      }) as any;

      // Session created without a phone — caller ID withheld.
      await sessionManager.getOrCreateSession(convId);
      await sessionManager.addToCart(convId, "item-1", 1);

      const checkout = allTools.find((t) => t.name === "checkout");
      await assert.rejects(
        async () => checkout!.handler({ conversationId: convId, name: "Mihir" }),
        (err: any) => {
          assert.equal(err.errorCode, MCPErrorCode.PHONE_REQUIRED);
          return true;
        }
      );
    } finally {
      backendClient.get = originalGet;
      await sessionManager.clearSession(convId);
    }
  });

  it("refuses checkout with a placeholder name", async () => {
    backendCache.clear();
    const originalGet = backendClient.get;
    const convId = "test-noname-" + Date.now();
    try {
      backendClient.get = (async (url: string) => {
        if (url === "/settings") return { isOpen: true, acceptingOrders: true };
        if (url === "/menu") {
          return [{ id: "c1", name: "Burgers", items: [{ id: "item-1", name: "Veg Burger", price: 10, modifierGroups: [] }] }];
        }
        return null;
      }) as any;

      await sessionManager.getOrCreateSession(convId, "+61412345678");
      await sessionManager.addToCart(convId, "item-1", 1);

      const checkout = allTools.find((t) => t.name === "checkout");
      await assert.rejects(
        async () => checkout!.handler({ conversationId: convId, name: "Guest" }),
        (err: any) => {
          assert.equal(err.errorCode, MCPErrorCode.VALIDATION_ERROR);
          return true;
        }
      );
    } finally {
      backendClient.get = originalGet;
      await sessionManager.clearSession(convId);
    }
  });

  it("refuses create_customer without explicit consent", async () => {
    const create = allTools.find((t) => t.name === "create_customer");
    assert.ok(create);

    for (const consent of [undefined, false, "yes", 1]) {
      await assert.rejects(
        async () => create.handler({ phone: "0412345678", name: "Mihir", consentGiven: consent }),
        (err: any) => {
          assert.equal(err.errorCode, MCPErrorCode.VALIDATION_ERROR);
          assert.match(err.message, /consent/i);
          return true;
        },
        `expected consentGiven=${JSON.stringify(consent)} to be rejected`
      );
    }
  });
});

describe("checkout backend round trips", () => {
  it("fetches the menu exactly once per checkout", async () => {
    backendCache.clear();
    const originalGet = backendClient.get;
    const originalPost = backendClient.post;
    const testConvId = "test-checkout-fetches-" + Date.now();
    let menuFetches = 0;

    try {
      backendClient.get = (async (url: string) => {
        if (url === "/settings") return { isOpen: true, acceptingOrders: true };
        if (url === "/menu") {
          menuFetches++;
          return [
            {
              id: "cat-1",
              name: "Yiros",
              items: [{ id: "item-123", name: "Lamb Yiros", price: 12.5, modifierGroups: [] }],
            },
          ];
        }
        if (url.startsWith("/customers/phone/")) return { name: "Test Caller", phone: "0412345678" };
        return null;
      }) as any;

      backendClient.post = (async (url: string) => {
        if (url === "/orders") {
          return { id: "ord-1", orderNumber: "ORD-501", status: "Pending", totalAmount: 25 };
        }
        return null;
      }) as any;

      await sessionManager.getOrCreateSession(testConvId, "0412345678");
      await sessionManager.addToCart(testConvId, "item-123", 2);

      const checkout = allTools.find((t) => t.name === "checkout");
      assert.ok(checkout, "checkout tool should be registered");

      // Name and phone are required now — checkout refuses to place an order
      // that the kitchen cannot call out and nobody can be texted about.
      const result = await checkout.handler({ conversationId: testConvId, name: "Test Caller" });
      const payload = JSON.parse(result.content[0].text);

      assert.equal(payload.success, true);
      assert.equal(payload.orderNumber, "ORD-501");
      // Previously two: once to price the cart, once to resolve modifiers.
      assert.equal(menuFetches, 1, `expected 1 menu fetch during checkout, got ${menuFetches}`);
    } finally {
      backendClient.get = originalGet;
      backendClient.post = originalPost;
      await sessionManager.clearSession(testConvId);
    }
  });

  it("does not leak the menu item map into cart tool responses", async () => {
    backendCache.clear();
    const originalGet = backendClient.get;
    const testConvId = "test-cart-noleak-" + Date.now();

    try {
      backendClient.get = (async (url: string) => {
        if (url === "/menu") {
          return [
            {
              id: "cat-1",
              name: "Yiros",
              items: [{ id: "item-123", name: "Lamb Yiros", price: 12.5, modifierGroups: [] }],
            },
          ];
        }
        return null;
      }) as any;

      await sessionManager.getOrCreateSession(testConvId, "0412345678");
      await sessionManager.addToCart(testConvId, "item-123", 1);

      const viewCart = allTools.find((t) => t.name === "view_cart");
      assert.ok(viewCart, "view_cart tool should be registered");

      const result = await viewCart.handler({ conversationId: testConvId });
      const payload = JSON.parse(result.content[0].text);

      // view_cart serializes the summary wholesale, so the menu map must stay
      // off it — otherwise every cart reply carries the entire menu.
      assert.equal(payload.menuItemMap, undefined);
      assert.equal(payload.itemsCount, 1);
    } finally {
      backendClient.get = originalGet;
      await sessionManager.clearSession(testConvId);
    }
  });
});

describe("SessionManager cart store resilience", () => {
  it("persists items in session across add, update, and clear operations", async () => {
    const testConvId = "test-call-session-" + Date.now();
    const session = await sessionManager.getOrCreateSession(testConvId, "0412345678");
    assert.equal(session.conversationId, testConvId);
    assert.equal(session.phone, "0412345678");

    // Add item
    await sessionManager.addToCart(testConvId, "item-123", 2, "extra spicy");
    let currentSession = await sessionManager.getSession(testConvId);
    assert.equal(currentSession?.cart.length, 1);
    assert.equal(currentSession?.cart[0].menuItemId, "item-123");
    assert.equal(currentSession?.cart[0].quantity, 2);

    // Update quantity
    await sessionManager.updateCart(testConvId, "item-123", 4);
    currentSession = await sessionManager.getSession(testConvId);
    assert.equal(currentSession?.cart[0].quantity, 4);

    // Clear session
    await sessionManager.clearSession(testConvId);
    currentSession = await sessionManager.getSession(testConvId);
    assert.equal(currentSession, undefined);
  });
});

describe("required choices (chicken or lamb) are asked, never guessed", () => {
  // Shapes copied from the live /menu payload for Charcoal Yiros and Gyros Meal.
  const yiros = {
    name: "Charcoal Yiros",
    price: 18.5,
    modifierGroups: [
      {
        name: "Yiros Meat",
        required: true,
        minSelections: 1,
        modifiers: [
          { id: "mod_chicken", name: "Chicken", priceAdjustment: 0 },
          { id: "mod_lamb", name: "Lamb", priceAdjustment: 0 },
        ],
      },
    ],
  };

  it("refuses the add when the meat has not been chosen, and names both options", () => {
    // The live call bug: the agent added a Charcoal Yiros with no meat and
    // checkout silently made it chicken.
    assert.throws(
      () => resolveChoices(yiros, []),
      (err: MCPError) => {
        assert.equal(err.errorCode, MCPErrorCode.CHOICE_REQUIRED);
        // The agent has to be able to ask the question from the error alone.
        assert.match(err.message, /Yiros Meat/);
        assert.match(err.message, /Chicken or Lamb/);
        return true;
      }
    );
  });

  it("resolves the caller's actual meat rather than the first option", () => {
    const chosen = resolveChoices(yiros, ["lamb"]);
    assert.equal(chosen.length, 1);
    assert.equal(chosen[0].modifierId, "mod_lamb");
    assert.equal(chosen[0].groupName, "Yiros Meat");
  });

  it("rejects a choice that is not on the item", () => {
    assert.throws(
      () => resolveChoices(yiros, ["beef"]),
      (err: MCPError) => {
        assert.equal(err.errorCode, MCPErrorCode.VALIDATION_ERROR);
        assert.match(err.message, /Chicken, Lamb/);
        return true;
      }
    );
  });

  it("does not let 'Coke' be swallowed by 'Coke Zero'", () => {
    // Substring matching alone picks whichever option happens to sort first,
    // which is the same class of bug as auto-selecting modifiers[0].
    const drink = {
      name: "600mL Drink",
      price: 4,
      modifierGroups: [
        {
          name: "600mL Flavour",
          required: true,
          minSelections: 1,
          modifiers: [
            { id: "mod_coke_zero", name: "Coke Zero", priceAdjustment: 0 },
            { id: "mod_coke", name: "Coke", priceAdjustment: 0 },
          ],
        },
      ],
    };
    assert.equal(resolveChoices(drink, ["Coke"])[0].modifierId, "mod_coke");
    assert.equal(resolveChoices(drink, ["Coke Zero"])[0].modifierId, "mod_coke_zero");
  });

  it("asks only for the group still missing when one of two is answered", () => {
    const gyrosMeal = {
      name: "Gyros Meal",
      price: 22,
      modifierGroups: [
        {
          name: "Gyros Filling",
          required: true,
          minSelections: 1,
          modifiers: [
            { id: "mod_g_chicken", name: "Chicken", priceAdjustment: 0 },
            { id: "mod_g_lamb", name: "Lamb", priceAdjustment: 0 },
          ],
        },
        {
          name: "Gyros Sauce",
          required: true,
          minSelections: 1,
          modifiers: [
            { id: "mod_tzatziki", name: "Tzatziki", priceAdjustment: 0 },
            { id: "mod_bbq", name: "BBQ", priceAdjustment: 0 },
          ],
        },
      ],
    };

    assert.throws(
      () => resolveChoices(gyrosMeal, ["lamb"]),
      (err: MCPError) => {
        assert.match(err.message, /Gyros Sauce/);
        assert.doesNotMatch(err.message, /Gyros Filling/);
        return true;
      }
    );

    const both = resolveChoices(gyrosMeal, ["lamb", "tzatziki"]);
    assert.deepEqual(
      both.map((c) => c.modifierId).sort(),
      ["mod_g_lamb", "mod_tzatziki"]
    );
  });

  it("leaves an optional group alone when the caller says nothing", () => {
    const chips = {
      name: "Chips",
      price: 6,
      modifierGroups: [
        {
          name: "Extra Sauce",
          required: false,
          minSelections: 0,
          modifiers: [{ id: "mod_gravy", name: "Gravy", priceAdjustment: 0.7 }],
        },
      ],
    };
    assert.deepEqual(resolveChoices(chips, []), []);
    assert.equal(resolveChoices(chips, ["gravy"])[0].priceAdjustment, 0.7);
  });

  it("keeps chicken and lamb as separate cart lines", async () => {
    const conversationId = `test-choices-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await sessionManager.addToCart(conversationId, "item_yiros", 1, undefined, [
      { groupName: "Yiros Meat", modifierId: "mod_chicken", modifierName: "Chicken", priceAdjustment: 0 },
    ]);
    await sessionManager.addToCart(conversationId, "item_yiros", 1, undefined, [
      { groupName: "Yiros Meat", modifierId: "mod_lamb", modifierName: "Lamb", priceAdjustment: 0 },
    ]);

    const session = await sessionManager.getSession(conversationId);
    // Same menu item, different meat: two lines, not a quantity of two chicken.
    assert.equal(session!.cart.length, 2);
    assert.equal(session!.cart[0].modifiers![0].modifierName, "Chicken");
    assert.equal(session!.cart[1].modifiers![0].modifierName, "Lamb");

    await sessionManager.addToCart(conversationId, "item_yiros", 1, undefined, [
      { groupName: "Yiros Meat", modifierId: "mod_lamb", modifierName: "Lamb", priceAdjustment: 0 },
    ]);
    const merged = await sessionManager.getSession(conversationId);
    assert.equal(merged!.cart.length, 2, "same meat should merge, not add a third line");
    assert.equal(merged!.cart[1].quantity, 2);

    await sessionManager.clearSession(conversationId);
  });
});

describe("removing one of two lines for the same dish", () => {
  const lamb = [
    { groupName: "Yiros Meat", modifierId: "mod_lamb", modifierName: "Lamb", priceAdjustment: 0 },
  ];
  const chicken = [
    { groupName: "Yiros Meat", modifierId: "mod_chicken", modifierName: "Chicken", priceAdjustment: 0 },
  ];

  it("removes only the line whose choices match", async () => {
    const conversationId = `test-remove-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await sessionManager.addToCart(conversationId, "item_yiros", 1, undefined, chicken);
    await sessionManager.addToCart(conversationId, "item_yiros", 1, undefined, lamb);

    // The fingerprint is what stops "remove the yiros" taking both lines.
    await sessionManager.removeFromCart(
      conversationId,
      "item_yiros",
      modifierFingerprint(lamb)
    );

    const session = await sessionManager.getSession(conversationId);
    assert.equal(session!.cart.length, 1);
    assert.equal(session!.cart[0].modifiers![0].modifierName, "Chicken");
    await sessionManager.clearSession(conversationId);
  });

  it("still clears every line when no choices are given", async () => {
    const conversationId = `test-remove-all-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await sessionManager.addToCart(conversationId, "item_chips", 2);
    await sessionManager.removeFromCart(conversationId, "item_chips");
    const session = await sessionManager.getSession(conversationId);
    assert.equal(session!.cart.length, 0);
    await sessionManager.clearSession(conversationId);
  });
});

describe("Decimal-as-string prices from the API", () => {
  it("adds a priced modifier numerically instead of concatenating it", () => {
    // The backend serializes Prisma Decimals as strings. "18.5" + "0.70" is
    // "18.500.70" in JS, and Math.round on that is NaN — a subtotal the caller
    // hears as "your total is NaN dollars".
    const chips = {
      name: "Chips",
      price: "6.00",
      modifierGroups: [
        {
          name: "Extra Sauce",
          required: false,
          minSelections: 0,
          modifiers: [{ id: "mod_gravy", name: "Gravy", priceAdjustment: "0.70" }],
        },
      ],
    };
    const chosen = resolveChoices(chips, ["gravy"]);
    assert.equal(typeof chosen[0].priceAdjustment, "number");
    assert.equal(chosen[0].priceAdjustment, 0.7);

    const unitPrice = (Number(chips.price) || 0) + chosen[0].priceAdjustment;
    assert.equal(unitPrice, 6.7);
    assert.equal(calculateCartTotals([{ price: unitPrice, quantity: 2 }]).subtotal, 13.4);
  });
});

describe("remove_from_cart names which line it removed", () => {
  const MENU = [
    {
      name: "Yiros",
      items: [
        {
          id: "item_yiros",
          name: "Charcoal Yiros",
          price: "18.5",
          isAvailable: true,
          modifierGroups: [
            {
              name: "Yiros Meat",
              required: true,
              minSelections: 1,
              modifiers: [
                { id: "mod_chicken", name: "Chicken", priceAdjustment: "0" },
                { id: "mod_lamb", name: "Lamb", priceAdjustment: "0" },
              ],
            },
          ],
        },
      ],
    },
  ];

  async function withMenu<T>(fn: () => Promise<T>): Promise<T> {
    backendCache.clear();
    const original = backendClient.get;
    backendClient.get = (async (url: string) => (url === "/menu" ? MENU : null)) as any;
    try {
      return await fn();
    } finally {
      backendClient.get = original;
      backendCache.clear();
    }
  }

  const removeTool = allTools.find((t) => t.name === "remove_from_cart")!;
  const addTool = allTools.find((t) => t.name === "add_to_cart")!;

  it("removes only the lamb line and says so", async () => {
    const conversationId = `test-remove-speech-${Date.now()}`;
    await sessionManager.clearSession(conversationId);

    await withMenu(async () => {
      await sessionManager.addToCart(conversationId, "item_yiros", 1, undefined, [
        { groupName: "Yiros Meat", modifierId: "mod_chicken", modifierName: "Chicken", priceAdjustment: 0 },
      ]);
      await sessionManager.addToCart(conversationId, "item_yiros", 1, undefined, [
        { groupName: "Yiros Meat", modifierId: "mod_lamb", modifierName: "Lamb", priceAdjustment: 0 },
      ]);

      const res = await removeTool.handler({
        conversationId,
        item: "Charcoal Yiros",
        choices: ["Lamb"],
      });
      const body = JSON.parse(res.content[0].text);

      // The live call said only "Removed Charcoal Yiros", which the caller
      // cannot check against a cart holding both meats.
      assert.match(body.speechConfirmation, /with Lamb/);
      assert.equal(body.cart.itemsCount, 1);
      assert.equal(body.cart.items[0].modifiers[0].modifierName, "Chicken");
    });

    await sessionManager.clearSession(conversationId);
  });

  it("refuses to guess when two lines match and no choice is given", async () => {
    const conversationId = `test-remove-ambig-${Date.now()}`;
    await sessionManager.clearSession(conversationId);

    await withMenu(async () => {
      await sessionManager.addToCart(conversationId, "item_yiros", 1, undefined, [
        { groupName: "Yiros Meat", modifierId: "mod_chicken", modifierName: "Chicken", priceAdjustment: 0 },
      ]);
      await sessionManager.addToCart(conversationId, "item_yiros", 1, undefined, [
        { groupName: "Yiros Meat", modifierId: "mod_lamb", modifierName: "Lamb", priceAdjustment: 0 },
      ]);

      await assert.rejects(
        async () => removeTool.handler({ conversationId, item: "Charcoal Yiros" }),
        (err: MCPError) => {
          assert.equal(err.errorCode, MCPErrorCode.VALIDATION_ERROR);
          assert.match(err.message, /Chicken/);
          assert.match(err.message, /Lamb/);
          return true;
        }
      );

      // Nothing was removed while it was ambiguous.
      const session = await sessionManager.getSession(conversationId);
      assert.equal(session!.cart.length, 2);
    });

    await sessionManager.clearSession(conversationId);
  });

  it("add_to_cart end to end: refuses with no meat, succeeds with lamb", async () => {
    const conversationId = `test-add-e2e-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    const originalGet = backendClient.get;
    backendCache.clear();
    backendClient.get = (async (url: string) => {
      if (url === "/menu") return MENU;
      if (url === "/settings") return { isOpen: true, acceptingOrders: true };
      return null;
    }) as any;

    try {
      await assert.rejects(
        async () => addTool.handler({ conversationId, item: "Charcoal Yiros", quantity: 1 }),
        (err: MCPError) => {
          assert.equal(err.errorCode, MCPErrorCode.CHOICE_REQUIRED);
          return true;
        }
      );

      const res = await addTool.handler({
        conversationId,
        item: "Charcoal Yiros",
        quantity: 1,
        choices: ["Lamb"],
      });
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.success, true);
      assert.match(body.speechConfirmation, /with Lamb/);
      // Price arithmetic survives the Decimal-as-string round trip.
      assert.equal(body.cart.subtotal, 18.5);
    } finally {
      backendClient.get = originalGet;
      backendCache.clear();
      await sessionManager.clearSession(conversationId);
    }
  });
});

describe("callers name the meat as part of the dish", () => {
  // Six yiros, none of them called "Chicken Yiros" — the meat is a modifier.
  const MENU = [
    {
      name: "Yiros",
      items: ["Charcoal", "Euro", "Firestarter", "Fish", "Falafel", "Veggie"].map((p, n) => ({
        id: `item_${p.toLowerCase()}`,
        name: `${p} Yiros`,
        price: "18.5",
        isAvailable: true,
        modifierGroups: [
          {
            name: "Yiros Meat",
            required: true,
            minSelections: 1,
            modifiers: [
              { id: `mod_chicken_${n}`, name: "Chicken", priceAdjustment: "0" },
              { id: `mod_lamb_${n}`, name: "Lamb", priceAdjustment: "0" },
            ],
          },
        ],
      })),
    },
  ];

  const addTool = allTools.find((t) => t.name === "add_to_cart")!;

  async function withMenu<T>(fn: () => Promise<T>): Promise<T> {
    backendCache.clear();
    const original = backendClient.get;
    backendClient.get = (async (url: string) => {
      if (url === "/menu") return MENU;
      if (url === "/settings") return { isOpen: true, acceptingOrders: true };
      return null;
    }) as any;
    try {
      return await fn();
    } finally {
      backendClient.get = original;
      backendCache.clear();
    }
  }

  it("does not tell the caller we have no chicken yiros", async () => {
    // The live call: "A chicken yiros." -> "Sorry, we don't seem to have
    // chicken yiros on the menu right now." We sell six of them.
    const conversationId = `test-implied-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      await assert.rejects(
        async () => addTool.handler({ conversationId, item: "chicken yiros", quantity: 1 }),
        (err: MCPError) => {
          assert.notEqual(
            err.errorCode,
            MCPErrorCode.ITEM_UNAVAILABLE,
            "must not claim the item does not exist"
          );
          // Offers the real yiros instead of guessing one.
          assert.match(err.message, /Charcoal Yiros/);
          assert.match(err.message, /Veggie Yiros/);
          return true;
        }
      );
    });
    await sessionManager.clearSession(conversationId);
  });

  it("adds it in one step when the dish is unambiguous", async () => {
    const conversationId = `test-implied-ok-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      // "A chicken charcoal yiros" names both the dish and the meat.
      const res = await addTool.handler({
        conversationId,
        item: "chicken charcoal yiros",
        quantity: 1,
      });
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Charcoal Yiros");
      assert.equal(body.choices[0].choice, "Chicken");
      // No second question: the caller already said chicken.
      assert.match(body.speechConfirmation, /with Chicken/);
    });
    await sessionManager.clearSession(conversationId);
  });

  it("still asks for the meat when only the dish is named", async () => {
    const conversationId = `test-implied-ask-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      await assert.rejects(
        async () => addTool.handler({ conversationId, item: "Charcoal Yiros", quantity: 1 }),
        (err: MCPError) => {
          assert.equal(err.errorCode, MCPErrorCode.CHOICE_REQUIRED);
          return true;
        }
      );
    });
    await sessionManager.clearSession(conversationId);
  });

  it("does not strip a dish whose own name is a modifier option", async () => {
    // "Charcoal Yiros" is itself an option on the combo groups. Stripping it
    // would leave an empty query and resolve to something arbitrary.
    const conversationId = `test-implied-guard-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler({
        conversationId,
        item: "Charcoal Yiros",
        quantity: 1,
        choices: ["Lamb"],
      });
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Charcoal Yiros");
    });
    await sessionManager.clearSession(conversationId);
  });
});

describe("ambiguous dish names are asked about, not picked", () => {
  // Mirrors the live menu: seven items contain the word "yiros", and the combo
  // sorts first, so the old first-hit substring match always chose it.
  const MENU = [
    {
      name: "Yiros",
      items: [
        {
          id: "item_combo",
          name: "Yiros Combo",
          price: "24.0",
          isAvailable: true,
          modifierGroups: [
            {
              name: "Yiros Combo Choice",
              required: true,
              minSelections: 1,
              modifiers: [
                { id: "mod_cc", name: "Charcoal Yiros", priceAdjustment: "0" },
                { id: "mod_eu", name: "Euro Yiros", priceAdjustment: "0" },
              ],
            },
          ],
        },
        ...["Charcoal", "Euro", "Firestarter", "Fish"].map((p, n) => ({
          id: `item_${p.toLowerCase()}`,
          name: `${p} Yiros`,
          price: "18.5",
          isAvailable: true,
          modifierGroups: [
            {
              name: "Yiros Meat",
              required: true,
              minSelections: 1,
              modifiers: [
                { id: `mod_ch_${n}`, name: "Chicken", priceAdjustment: "0" },
                { id: `mod_lb_${n}`, name: "Lamb", priceAdjustment: "0" },
              ],
            },
          ],
        })),
      ],
    },
  ];

  const addTool = allTools.find((t) => t.name === "add_to_cart")!;

  async function withMenu<T>(fn: () => Promise<T>): Promise<T> {
    backendCache.clear();
    const original = backendClient.get;
    backendClient.get = (async (url: string) => {
      if (url === "/menu") return MENU;
      if (url === "/settings") return { isOpen: true, acceptingOrders: true };
      return null;
    }) as any;
    try {
      return await fn();
    } finally {
      backendClient.get = original;
      backendCache.clear();
    }
  }

  it("does not resolve bare 'Yiros' to the combo", async () => {
    // The live failure: add_to_cart{item:"Yiros", choices:["Chicken"]} resolved
    // to Yiros Combo and told the caller chicken was not a valid combo option,
    // which ended the call with "I'm having trouble with our system".
    const conversationId = `test-ambig-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      await assert.rejects(
        async () =>
          addTool.handler({ conversationId, item: "Yiros", quantity: 1, choices: ["Chicken"] }),
        (err: MCPError) => {
          assert.doesNotMatch(
            err.message,
            /not an option for Yiros Combo/,
            "must not silently resolve to the combo"
          );
          assert.match(err.message, /Charcoal Yiros/);
          assert.match(err.message, /Fish Yiros/);
          return true;
        }
      );
    });
    await sessionManager.clearSession(conversationId);
  });

  it("still resolves an exact name that is a prefix of others", async () => {
    // "Charcoal Yiros" is also an option name on the combo group, and a
    // substring of nothing else — the exact-match branch must still win.
    const conversationId = `test-exact-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler({
        conversationId,
        item: "Charcoal Yiros",
        quantity: 1,
        choices: ["Chicken"],
      });
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Charcoal Yiros");
    });
    await sessionManager.clearSession(conversationId);
  });

  it("resolves a substring that matches exactly one item", async () => {
    const conversationId = `test-one-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler({
        conversationId,
        item: "Firestarter",
        quantity: 1,
        choices: ["Lamb"],
      });
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Firestarter Yiros");
    });
    await sessionManager.clearSession(conversationId);
  });
});

describe("a tool call with quantity omitted, exactly as the agent sends it", () => {
  const MENU = [
    {
      name: "Yiros",
      items: [
        {
          id: "item_charcoal",
          name: "Charcoal Yiros",
          price: "18.5",
          isAvailable: true,
          modifierGroups: [
            {
              name: "Yiros Meat",
              required: true,
              minSelections: 1,
              modifiers: [
                { id: "mod_chicken", name: "Chicken", priceAdjustment: "0" },
                { id: "mod_lamb", name: "Lamb", priceAdjustment: "0" },
              ],
            },
          ],
        },
      ],
    },
  ];

  const addTool = allTools.find((t) => t.name === "add_to_cart")!;

  async function withMenu<T>(fn: () => Promise<T>): Promise<T> {
    backendCache.clear();
    const original = backendClient.get;
    backendClient.get = (async (url: string) => {
      if (url === "/menu") return MENU;
      if (url === "/settings") return { isOpen: true, acceptingOrders: true };
      return null;
    }) as any;
    try {
      return await fn();
    } finally {
      backendClient.get = original;
      backendCache.clear();
    }
  }

  /** What the transport does now: parse against the tool's own schema first. */
  function parseArgs(tool: any, args: Record<string, unknown>) {
    return z.object(tool.schema).parse(args);
  }

  it("defaults quantity to 1 instead of dropping the item", async () => {
    // The live call sent exactly this — no quantity key at all:
    //   {"conversationId": "...", "item": "Charcoal Yiros", "choices": ["Chicken"]}
    // The cart stayed empty, subtotal $0.00, and the tool still said success.
    const conversationId = `test-noqty-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const args = parseArgs(addTool, {
        conversationId,
        item: "Charcoal Yiros",
        choices: ["Chicken"],
      });
      assert.equal((args as any).quantity, 1, "schema default must be applied");

      const res = await addTool.handler(args);
      const body = JSON.parse(res.content[0].text);

      assert.equal(body.cart.itemsCount, 1, "the item must actually be in the cart");
      assert.equal(body.cart.subtotal, 18.5, "subtotal must not be $0.00");
      assert.doesNotMatch(body.speechConfirmation, /undefined/);
    });
    await sessionManager.clearSession(conversationId);
  });

  it("keeps two meats as two lines when neither call sends a quantity", async () => {
    // The rest of the call: both adds silently dropped, so "take the lamb one
    // off" emptied a cart that had never held anything.
    const conversationId = `test-noqty2-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      for (const meat of ["Chicken", "Lamb"]) {
        await addTool.handler(
          parseArgs(addTool, { conversationId, item: "Charcoal Yiros", choices: [meat] })
        );
      }
      const session = await sessionManager.getSession(conversationId);
      assert.equal(session!.cart.length, 2);
      assert.equal(session!.cart[0].quantity, 1);
      assert.equal(session!.cart[1].quantity, 1);
    });
    await sessionManager.clearSession(conversationId);
  });

  it("refuses a non-numeric quantity rather than quietly adding nothing", async () => {
    // Defence in depth: even if the transport ever skips parsing again, the
    // store must not accept an add it is going to ignore.
    const conversationId = `test-noqty3-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await assert.rejects(
      async () =>
        sessionManager.addToCart(conversationId, "item_charcoal", undefined as any, undefined, []),
      /non-numeric quantity/
    );
    const session = await sessionManager.getSession(conversationId);
    assert.equal((session?.cart ?? []).length, 0);
    await sessionManager.clearSession(conversationId);
  });

  it("still rejects a quantity over the spoken-order ceiling", async () => {
    // .max(50) lived only in the JSON Schema before; nothing enforced it.
    assert.throws(() =>
      parseArgs(addTool, { conversationId: "c", item: "Charcoal Yiros", quantity: 500 })
    );
  });
});

describe("gyros and yiros are the same word to a caller", () => {
  // The shop sells BOTH: six Yiros wraps, and items genuinely called Gyros.
  const MENU = [
    {
      name: "Yiros",
      items: [
        { id: "item_charcoal", name: "Charcoal Yiros", price: "18.5", isAvailable: true, modifierGroups: [] },
        { id: "item_euro", name: "Euro Yiros", price: "18.5", isAvailable: true, modifierGroups: [] },
      ],
    },
    {
      name: "Gyros Meals",
      items: [
        { id: "item_gyros_lg", name: "Gyros & Chips Meal Large", price: "24", isAvailable: true, modifierGroups: [] },
        { id: "item_gyros_md", name: "Gyros & Chips Meal Medium", price: "22", isAvailable: true, modifierGroups: [] },
      ],
    },
  ];

  const addTool = allTools.find((t) => t.name === "add_to_cart")!;

  async function withMenu<T>(fn: () => Promise<T>): Promise<T> {
    backendCache.clear();
    const original = backendClient.get;
    backendClient.get = (async (url: string) => {
      if (url === "/menu") return MENU;
      if (url === "/settings") return { isOpen: true, acceptingOrders: true };
      return null;
    }) as any;
    try {
      return await fn();
    } finally {
      backendClient.get = original;
      backendCache.clear();
    }
  }

  it("resolves 'charcoal gyros' to the Charcoal Yiros", async () => {
    // A real customer asked for this and was told it is not on the menu.
    const conversationId = `test-gyros-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler(
        z.object(addTool.schema as any).parse({ conversationId, item: "charcoal gyros" })
      );
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Charcoal Yiros");
    });
    await sessionManager.clearSession(conversationId);
  });

  it("does not break the items actually named Gyros", async () => {
    // The reason this is a union and not a rename.
    const conversationId = `test-gyros2-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler(
        z.object(addTool.schema as any).parse({ conversationId, item: "Gyros & Chips Meal Large" })
      );
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Gyros & Chips Meal Large");
    });
    await sessionManager.clearSession(conversationId);
  });

  it("offers both spellings when the caller says only 'gyros'", async () => {
    const conversationId = `test-gyros3-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      await assert.rejects(
        async () =>
          addTool.handler(z.object(addTool.schema as any).parse({ conversationId, item: "gyros" })),
        (err: MCPError) => {
          // Everything that could plausibly be meant, so the caller picks.
          assert.match(err.message, /Charcoal Yiros/);
          assert.match(err.message, /Gyros & Chips Meal Large/);
          return true;
        }
      );
    });
    await sessionManager.clearSession(conversationId);
  });

  it("works the other way too, for a caller who says yiros meal", async () => {
    const conversationId = `test-gyros4-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler(
        z.object(addTool.schema as any).parse({ conversationId, item: "Yiros & Chips Meal Medium" })
      );
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Gyros & Chips Meal Medium");
    });
    await sessionManager.clearSession(conversationId);
  });
});

describe("more caller spellings than the menu's own", () => {
  // Real Hot Snacks items, real spelling the shop uses in its own POS.
  const MENU = [
    {
      name: "Hot Snacks",
      items: [
        { id: "item_dimsim", name: "Dim Sim", price: "2", isAvailable: true, modifierGroups: [] },
        { id: "item_chiko", name: "Chicko Roll", price: "3.5", isAvailable: true, modifierGroups: [] },
        { id: "item_prawn", name: "Prawn (single)", price: "2", isAvailable: true, modifierGroups: [] },
        { id: "item_calamari", name: "Calamari (single)", price: "1.5", isAvailable: true, modifierGroups: [] },
      ],
    },
    {
      name: "Rolls & Wraps",
      items: [
        { id: "item_strip", name: "Sweet Chilli Tender Strip", price: "2", isAvailable: true, modifierGroups: [] },
      ],
    },
  ];

  const addTool = allTools.find((t) => t.name === "add_to_cart")!;

  async function withMenu<T>(fn: () => Promise<T>): Promise<T> {
    backendCache.clear();
    const original = backendClient.get;
    backendClient.get = (async (url: string) => {
      if (url === "/menu") return MENU;
      if (url === "/settings") return { isOpen: true, acceptingOrders: true };
      return null;
    }) as any;
    try {
      return await fn();
    } finally {
      backendClient.get = original;
      backendCache.clear();
    }
  }

  it("resolves 'dim sum' to the Dim Sim the shop actually sells", async () => {
    // Dim sum (the dish) is what speech-to-text reaches for over dim sim.
    const conversationId = `test-dimsum-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler(
        z.object(addTool.schema as any).parse({ conversationId, item: "dim sum" })
      );
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Dim Sim");
    });
    await sessionManager.clearSession(conversationId);
  });

  it("resolves 'Chiko Roll' even though the menu spells it Chicko Roll", async () => {
    // Chiko Roll is the real national snack name; this shop's own POS spells
    // the menu item "Chicko Roll".
    const conversationId = `test-chiko-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler(
        z.object(addTool.schema as any).parse({ conversationId, item: "Chiko Roll" })
      );
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Chicko Roll");
    });
    await sessionManager.clearSession(conversationId);
  });

  it("resolves 'sweet chili tender strip' against the menu's double-L spelling", async () => {
    const conversationId = `test-chili-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler(
        z.object(addTool.schema as any).parse({ conversationId, item: "sweet chili tender strip" })
      );
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Sweet Chilli Tender Strip");
    });
    await sessionManager.clearSession(conversationId);
  });

  it("strips a leading article so 'the calamari' resolves like 'calamari'", async () => {
    const conversationId = `test-filler1-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler(
        z.object(addTool.schema as any).parse({ conversationId, item: "the calamari" })
      );
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Calamari (single)");
    });
    await sessionManager.clearSession(conversationId);
  });

  it("strips a leading quantity word that leaked into the item name", async () => {
    // The quantity belongs in the `quantity` field; this is a safety net for
    // when it leaks into `item` instead, e.g. "one prawn and one seafood stick"
    // handled as two separate add_to_cart calls.
    const conversationId = `test-filler2-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler(
        z.object(addTool.schema as any).parse({ conversationId, item: "one prawn" })
      );
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Prawn (single)");
    });
    await sessionManager.clearSession(conversationId);
  });
});

describe("a caller names the container and the flavour in one breath", () => {
  // Real live bug: "I want a can of coke" was told unavailable, but asking
  // "what do you have in drinks" then answering "coke" worked — same lookup,
  // the only difference was that the agent supplied the exact item name on
  // the second call instead of the caller's raw sentence on the first.
  const MENU = [
    {
      name: "Drinks",
      items: [
        {
          id: "item_can",
          name: "Can (375mL)",
          price: "3",
          isAvailable: true,
          modifierGroups: [
            {
              name: "Can Flavour",
              required: true,
              minSelections: 1,
              modifiers: [
                { id: "mod_coke", name: "Coke", priceAdjustment: "0" },
                { id: "mod_cokez", name: "Coke Zero", priceAdjustment: "0" },
                { id: "mod_fanta", name: "Fanta", priceAdjustment: "0" },
              ],
            },
          ],
        },
        {
          id: "item_600",
          name: "600mL Bottle",
          price: "4.5",
          isAvailable: true,
          modifierGroups: [
            {
              name: "600mL Flavour",
              required: true,
              minSelections: 1,
              modifiers: [{ id: "mod_600_coke", name: "Coke", priceAdjustment: "0" }],
            },
          ],
        },
        {
          id: "item_125",
          name: "1.25L Bottle",
          price: "5",
          isAvailable: true,
          modifierGroups: [
            {
              name: "1.25L Flavour",
              required: true,
              minSelections: 1,
              modifiers: [{ id: "mod_125_coke", name: "Coke", priceAdjustment: "0" }],
            },
          ],
        },
      ],
    },
  ];

  const addTool = allTools.find((t) => t.name === "add_to_cart")!;

  async function withMenu<T>(fn: () => Promise<T>): Promise<T> {
    backendCache.clear();
    const original = backendClient.get;
    backendClient.get = (async (url: string) => {
      if (url === "/menu") return MENU;
      if (url === "/settings") return { isOpen: true, acceptingOrders: true };
      return null;
    }) as any;
    try {
      return await fn();
    } finally {
      backendClient.get = original;
      backendCache.clear();
    }
  }

  it("resolves 'a can of coke' to the can, with Coke as the chosen flavour", async () => {
    const conversationId = `test-canofcoke-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler(
        z.object(addTool.schema as any).parse({ conversationId, item: "a can of coke" })
      );
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Can (375mL)");
      assert.ok(body.choices.some((c: any) => c.choice === "Coke"));
    });
    await sessionManager.clearSession(conversationId);
  });

  it("asks which bottle size for 'a bottle of coke' instead of failing outright", async () => {
    const conversationId = `test-bottleofcoke-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      await assert.rejects(
        async () =>
          addTool.handler(
            z.object(addTool.schema as any).parse({ conversationId, item: "a bottle of coke" })
          ),
        (err: MCPError) => {
          assert.match(err.message, /600mL Bottle/);
          assert.match(err.message, /1\.25L Bottle/);
          return true;
        }
      );
    });
    await sessionManager.clearSession(conversationId);
  });

  // Real live bug: "Coke Zero" alone (the flavour, with no container word at
  // all) was told unavailable. Only the Can offers Coke Zero, so naming the
  // flavour should be enough to resolve it without the caller ever saying
  // "can".
  it("resolves 'Coke Zero' alone to the only container that offers it", async () => {
    const conversationId = `test-cokezeroalone-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler(
        z.object(addTool.schema as any).parse({ conversationId, item: "Coke Zero" })
      );
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Can (375mL)");
      assert.ok(body.choices.some((c: any) => c.choice === "Coke Zero"));
    });
    await sessionManager.clearSession(conversationId);
  });

  // Flavour-first phrasing, mirroring the transcript this was caught from:
  // "Coke Zero can of 375 milliliter" — the container word comes AFTER the
  // flavour, and the size is spoken out ("375 milliliter") rather than
  // written the menu's way ("375mL").
  it("resolves 'Coke Zero can of 375 milliliter' despite flavour-first phrasing and spoken units", async () => {
    const conversationId = `test-cokezerofirst-${Date.now()}`;
    await sessionManager.clearSession(conversationId);
    await withMenu(async () => {
      const res = await addTool.handler(
        z.object(addTool.schema as any).parse({
          conversationId,
          item: "Coke Zero can of 375 milliliter",
        })
      );
      const body = JSON.parse(res.content[0].text);
      assert.equal(body.addedItem, "Can (375mL)");
      assert.ok(body.choices.some((c: any) => c.choice === "Coke Zero"));
    });
    await sessionManager.clearSession(conversationId);
  });

  it("search_menu finds the Can by flavour name even though 'Coke Zero' isn't in any item name", async () => {
    const searchTool = allTools.find((t) => t.name === "search_menu")!;
    await withMenu(async () => {
      const res = await searchTool.handler(z.object(searchTool.schema as any).parse({ query: "Coke Zero" }));
      const body = JSON.parse(res.content[0].text);
      assert.ok(body.items.some((i: any) => i.name === "Can (375mL)"));
    });
  });

  it("search_menu finds 'Can (375mL)' for the spoken size 'can 375 milliliter'", async () => {
    const searchTool = allTools.find((t) => t.name === "search_menu")!;
    await withMenu(async () => {
      const res = await searchTool.handler(
        z.object(searchTool.schema as any).parse({ query: "can 375 milliliter" })
      );
      const body = JSON.parse(res.content[0].text);
      assert.ok(body.items.some((i: any) => i.name === "Can (375mL)"));
    });
  });
});
