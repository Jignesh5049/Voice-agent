import { z } from "zod";
import { createHash } from "node:crypto";
import { backendClient } from "../clients/backend";
import { config } from "../config";
import { normalizePhone, formatForSpeech } from "../utils/phone";
import { TtlCache } from "../utils/ttlCache";
import { eventStreamClient } from "../clients/socket";
import { sessionManager, modifierFingerprint, type CartModifier } from "../session/cartStore";
import { MCPError, MCPErrorCode } from "../utils/errors";
import { logger } from "../utils/logger";

/**
 * Cache TTLs are ADAPTIVE, and that is the whole design.
 *
 * The API now emits `menu.changed` and `settings.changed` over the socket this
 * server already holds, and we drop the cache on both — plus on every reconnect,
 * since anything could have changed while we were disconnected.
 *
 * While that channel is live, the cache cannot go stale for longer than it
 * takes an event to arrive, so a long TTL is safe and a caller adding three
 * items costs zero backend fetches instead of three.
 *
 * When the socket is DOWN we are blind: nothing will tell us an item sold out.
 * Falling back to a short TTL trades latency for correctness in exactly the
 * situation where correctness is at risk. A fixed long TTL would mean a socket
 * outage silently becomes an hour of stale menu — the failure mode this project
 * keeps finding, where a mechanism looks fine and quietly stops working.
 */
const MENU_TTL_LIVE_MS = parseInt(process.env.MCP_MENU_CACHE_MS || "3600000", 10);
const MENU_TTL_BLIND_MS = parseInt(process.env.MCP_MENU_CACHE_BLIND_MS || "20000", 10);

/**
 * Settings, used by the checkStoreOpen() gate inside cart tools. Shorter than
 * the menu even when live: this decides whether we are trading at all.
 * The `get_store_status` TOOL never reads this cache — see below.
 */
const SETTINGS_TTL_LIVE_MS = parseInt(process.env.MCP_SETTINGS_CACHE_MS || "300000", 10);
const SETTINGS_TTL_BLIND_MS = parseInt(process.env.MCP_SETTINGS_CACHE_BLIND_MS || "5000", 10);

export const backendCache = new TtlCache(MENU_TTL_BLIND_MS);

export function menuTtl(): number {
  return eventStreamClient.isLive() ? MENU_TTL_LIVE_MS : MENU_TTL_BLIND_MS;
}

export function settingsTtl(): number {
  return eventStreamClient.isLive() ? SETTINGS_TTL_LIVE_MS : SETTINGS_TTL_BLIND_MS;
}

// Registered here rather than inside the socket client, which must not import
// this module — it would be a cycle.
eventStreamClient.onInvalidate((reason) => {
  backendCache.invalidate("menu");
  backendCache.invalidate("settings");
  logger.info({ reason }, "Backend cache invalidated");
});

export async function getLiveMenu() {
  try {
    return await backendCache.get(
      "menu",
      async () => {
        const menu = await backendClient.get("/menu");
        return Array.isArray(menu) ? menu : (menu?.categories || menu?.data || []);
      },
      menuTtl(),
    );
  } catch (err: any) {
    if (err instanceof MCPError) throw err;
    logger.error({ error: err.message || err }, "Failed to fetch live menu from backend");
    throw new MCPError(
      MCPErrorCode.BACKEND_UNAVAILABLE,
      "Menu is currently unavailable. Please try again shortly."
    );
  }
}

/**
 * @param forceFresh bypass the cache entirely.
 *
 * The `get_store_status` tool passes true. It is the single source of truth for
 * whether we are open — the agent's S0 gate, the knowledge base, and every
 * refusal message hang off it — so it must never answer from a cached value,
 * however briefly. The cache exists only for the repeated internal gate checks
 * inside cart tools, where a few seconds of staleness is acceptable and three
 * /settings fetches per sentence is not.
 */
export async function checkStoreOpen(forceFresh = false) {
  let storeSettings: any = null;
  try {
    storeSettings = forceFresh
      ? await backendClient.get("/settings")
      : await backendCache.get("settings", () => backendClient.get("/settings"), settingsTtl());
  } catch (err: any) {
    logger.error({ error: err.message || err }, "Failed to fetch store settings from backend");
    throw new MCPError(
      MCPErrorCode.BACKEND_UNAVAILABLE,
      "Unable to verify store status. Please try again shortly."
    );
  }

  const isOpen = storeSettings?.isOpen ?? true;
  const acceptingOrders = storeSettings?.acceptingOrders ?? storeSettings?.isAutoAccept ?? isOpen;

  if (!isOpen || !acceptingOrders) {
    const opensAt = storeSettings?.opensAt || "09:00";
    const message = storeSettings?.message || `We are currently closed and will reopen at ${opensAt}.`;
    throw new MCPError(MCPErrorCode.STORE_CLOSED, message, {
      isOpen: false,
      acceptingOrders: false,
      opensAt,
    });
  }
}

/**
 * Placeholder names the old code used to invent when identity was missing.
 * An order under "Guest" is an order the kitchen cannot call out and the
 * customer cannot be texted about, so these are rejected rather than stored.
 */
const PLACEHOLDER_NAMES = new Set([
  "guest",
  "anonymous",
  "customer",
  "unknown",
  "caller",
  "n/a",
  "na",
  "none",
  "null",
  "undefined",
  "test",
]);

/** A usable human name: at least two letters, not a placeholder, not a template. */
export function isRealCustomerName(name: string | null | undefined): boolean {
  if (!name) return false;
  const s = String(name).trim();
  if (s.length < 2) return false;
  if (s.includes("{{") || s.includes("}}")) return false;
  if (PLACEHOLDER_NAMES.has(s.toLowerCase())) return false;
  // Must contain letters — a name transcribed as pure digits is an ASR error.
  return /\p{L}{2,}/u.test(s);
}

/**
 * Single source of truth for cart totals & decimal rounding across MCP
 */
export function calculateCartTotals(items: Array<{ price: number; quantity: number }>) {
  let subtotal = 0;
  for (const item of items) {
    const lineTotal = Math.round((item.price || 0) * item.quantity * 100) / 100;
    subtotal += lineTotal;
  }
  const roundedSubtotal = Math.round(subtotal * 100) / 100;
  return {
    subtotal: roundedSubtotal,
    formattedSubtotal: `$${roundedSubtotal.toFixed(2)}`,
  };
}

/**
 * Word pairs a caller is as likely to say as the menu's own spelling.
 *
 * gyros/yiros: a real customer asked for "a charcoal gyros" and was told it
 * is not on the menu; we sell six Yiros. Two letters apart, not a prefix swap.
 *
 * chili/chilli: the menu spells it the Australian way ("Sweet Chilli Tender
 * Strip"), but a caller — and most speech-to-text training data — defaults to
 * the single-L spelling.
 *
 * chiko/chicko: "Chiko Roll" is the actual national snack-food name; this
 * shop's own POS spells the menu item "Chicko Roll". A caller will say the
 * name they know.
 *
 * dim sum/dim sim: dim sum (the Chinese dish) is the far more common phrase,
 * and speech-to-text reaches for it over "dim sim", the item we actually sell.
 *
 * Additive, never a rename: swapping the menu's own spelling would just move
 * the same failure onto whichever caller uses that spelling instead. Every
 * variant is searched and the results merged, so a caller gets offered
 * everything that could be meant rather than having the tool choose.
 */
const PHONETIC_ALIASES: Array<[string, string]> = [
  ["gyros", "yiros"],
  ["chili", "chilli"],
  ["chiko", "chicko"],
  ["dim sum", "dim sim"],
];

/**
 * Normalizes size/unit wording so "375 milliliter" and the menu's own
 * "(375mL)" compare equal. A caller says sizes out loud ("three seventy five
 * milliliter"); the menu spells them compactly. Without this, a container
 * name that substring-matches perfectly in spirit never matches in text, and
 * "can 375 milliliter" was rejected against "Can (375mL)" for that reason
 * alone — the item existed, only the punctuation didn't line up.
 */
function normalizeMenuText(s: string): string {
  return s
    .toLowerCase()
    .replace(/millilit(?:er|re)s?/g, "ml")
    .replace(/\blit(?:er|re)s?\b/g, "l")
    .replace(/[().,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactMenuText(s: string): string {
  return normalizeMenuText(s).replace(/\s+/g, "");
}

function findMenuMatches(allItems: any[], query: string): any[] {
  const matchesFor = (q: string) => {
    const nq = normalizeMenuText(q);
    const cq = compactMenuText(q);
    return allItems.filter((i) => {
      const name = i.name.toLowerCase();
      if (name.includes(q) || q.includes(name)) return true;
      const ni = normalizeMenuText(i.name);
      const ci = compactMenuText(i.name);
      return ni.includes(nq) || nq.includes(ni) || ci.includes(cq) || cq.includes(ci);
    });
  };

  // Whole words only, so "Gyros & Chips" is not mangled mid-token.
  const variants = new Set<string>([query]);
  for (const [a, b] of PHONETIC_ALIASES) {
    for (const variant of [...variants]) {
      const reA = new RegExp(`\\b${a}\\b`, "gi");
      const reB = new RegExp(`\\b${b}\\b`, "gi");
      if (reA.test(variant)) variants.add(variant.replace(reA, b));
      if (reB.test(variant)) variants.add(variant.replace(reB, a));
    }
  }

  const seen = new Set<string>();
  const results: any[] = [];
  for (const variant of variants) {
    for (const item of matchesFor(variant)) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        results.push(item);
      }
    }
  }
  return results;
}

/**
 * Strips a leading filler word before matching — "the calamari" or "one
 * prawn" resolve the same as "calamari" or "prawn". These words should
 * usually already be pulled into `quantity`, but when they leak into `item`
 * this is a safety net, not a smarter matcher: it only ever removes words up
 * front, never guesses a different item.
 */
const LEADING_FILLER =
  /^(a|an|the|some|please|one|two|three|four|five|six|seven|eight|nine|ten)\s+/i;

function stripLeadingFiller(query: string): string {
  let q = query;
  let m = LEADING_FILLER.exec(q);
  while (m) {
    q = q.slice(m[0].length);
    m = LEADING_FILLER.exec(q);
  }
  return q.trim();
}

/**
 * Strips connector words from anywhere in the remainder, not just the front.
 * Used only in the implied-choices fallback below, after the raw phrase has
 * already failed both exact and substring matching.
 *
 * "a can of coke" strips "coke" as an implied flavour choice, leaving
 * "a can of" — without this, "of" sits between "can" and nothing, and that
 * never substring-matches the menu's "Can (375mL)". A caller who names the
 * container and the flavour together in one sentence got told the drink was
 * unavailable, when asking "what do you have" first and answering "coke"
 * second worked fine — same lookup, only the leftover text differed.
 */
const CONNECTOR_WORDS = /\b(of|please)\b/gi;

function stripConnectors(query: string): string {
  return stripLeadingFiller(query.replace(CONNECTOR_WORDS, " ").replace(/\s+/g, " ").trim());
}

/**
 * Deterministic helper to match human dish names or IDs against current backend menu
 */
async function resolveDish(itemNameOrId: string) {
  const categories = await getLiveMenu();

  const allItems: any[] = [];
  categories.forEach((cat: any) => {
    (cat.items || []).forEach((i: any) => {
      if (i.isAvailable !== false) {
        allItems.push({ ...i, categoryName: cat.name });
      }
    });
  });

  const query = stripLeadingFiller(itemNameOrId.trim().toLowerCase());

  // 1. Direct ID match
  let match = allItems.find((i) => i.id === itemNameOrId);

  // 2. Exact name match
  if (!match) {
    match = allItems.find((i) => i.name.toLowerCase() === query);
  }

  // 3. Substring match.
  //
  // This USED to take the first hit, which is how "Yiros" became "Yiros Combo"
  // on a live call: seven items contain the word, and the caller who said
  // "a chicken yiros" was told chicken is not a valid combo choice. Picking one
  // of several arbitrarily is the same mistake as auto-selecting modifiers[0] —
  // so when the word is ambiguous, say so and let the agent ask.
  if (!match) {
    const candidates = findMenuMatches(allItems, query);

    if (candidates.length > 1) {
      throw new MCPError(
        MCPErrorCode.VALIDATION_ERROR,
        `We have several: ${candidates.map((i) => i.name).join(", ")}. Ask the caller which one they want and call add_to_cart again with that exact name.`,
        { candidates: candidates.map((i) => i.name) }
      );
    }
    match = candidates[0];
  }

  if (!match) {
    throw new MCPError(
      MCPErrorCode.ITEM_UNAVAILABLE,
      `Item '${itemNameOrId}' is currently unavailable or not found on the menu.`
    );
  }

  return match;
}

/**
 * Resolves what the caller actually said, which is not how the menu is
 * organised.
 *
 * "A chicken yiros" is the most natural way to order, and it used to fail
 * outright — the agent replied "we don't have chicken yiros on the menu",
 * because the meat is a MODIFIER and every dish is called "Charcoal Yiros",
 * "Euro Yiros" and so on. Nothing on the menu is named "Chicken Yiros".
 *
 * So when the plain lookup misses, strip the words that are real modifier
 * options and try again, carrying those words through as the caller's choices.
 *
 * The stripped retry never picks for them. "Chicken yiros" narrows to six
 * different yiros, and choosing one would be the same mistake as auto-selecting
 * modifiers[0] — instead it lists them and lets the agent ask.
 */
async function resolveDishWithImpliedChoices(
  itemNameOrId: string
): Promise<{ dish: any; impliedChoices: string[] }> {
  try {
    const dish = await resolveDish(itemNameOrId);

    // The dish resolved, but the caller may have said more than its name:
    // "chicken charcoal yiros" matches Charcoal Yiros on a substring and would
    // drop the "chicken", then ask which meat they wanted — a question they had
    // already answered. Harvest the leftover against THIS dish's own options.
    const leftover = itemNameOrId
      .toLowerCase()
      .replace(dish.name.toLowerCase(), " ")
      .replace(/\s+/g, " ")
      .trim();

    const implied: string[] = [];
    if (leftover) {
      const own: string[] = (dish.modifierGroups || []).flatMap((g: any) =>
        (g.modifiers || []).map((o: any) => String(o.name).toLowerCase())
      );
      for (const opt of own.sort((a, b) => b.length - a.length)) {
        const re = new RegExp(`\\b${opt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
        if (re.test(leftover) && !implied.includes(opt)) implied.push(opt);
      }
    }

    return { dish, impliedChoices: implied };
  } catch (err) {
    if (!(err instanceof MCPError) || err.errorCode !== MCPErrorCode.ITEM_UNAVAILABLE) throw err;

    const categories = await getLiveMenu();
    const allItems: any[] = [];
    const optionNames = new Set<string>();
    categories.forEach((cat: any) => {
      (cat.items || []).forEach((i: any) => {
        if (i.isAvailable !== false) allItems.push(i);
        (i.modifierGroups || []).forEach((g: any) =>
          (g.modifiers || []).forEach((o: any) => optionNames.add(String(o.name).toLowerCase()))
        );
      });
    });

    const query = stripLeadingFiller(itemNameOrId.trim().toLowerCase());
    // Longest first, so "coke zero" is taken before "coke".
    const stripped: string[] = [];
    let remainder = query;
    for (const opt of [...optionNames].sort((a, b) => b.length - a.length)) {
      const re = new RegExp(`\\b${opt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      if (re.test(remainder)) {
        const candidate = remainder.replace(re, " ").replace(/\s+/g, " ").trim();
        // A caller can say the flavour/variant alone ("Coke Zero", "Coke Zero
        // can of 375 milliliter" once the container word is also stripped
        // below) with nothing dish-shaped left over. That used to make this
        // option silently un-stripped and fall through to the generic
        // "unavailable" error even though the flavour is real — it just isn't
        // an item name on its own. Record it as stripped and resolve by which
        // items actually carry it, instead of demanding leftover text.
        remainder = candidate;
        stripped.push(opt);
      }
    }

    if (stripped.length === 0) throw err;

    remainder = stripConnectors(remainder);

    // Same gyros/yiros handling as the direct path — "a chicken gyros" strips
    // to "gyros" here, and without the swap it would offer only the Gyros Meals
    // when the caller almost certainly means a yiros.
    const candidates =
      remainder.length === 0
        ? // Nothing dish-shaped survived stripping — the whole phrase was
          // modifier text (e.g. "Coke Zero" alone). Resolve to whichever
          // items actually offer every stripped option instead of searching
          // for item-name text that was never going to be there.
          allItems.filter((item) =>
            stripped.every((opt) =>
              (item.modifierGroups || []).some((g: any) =>
                (g.modifiers || []).some((o: any) => String(o.name).toLowerCase() === opt)
              )
            )
          )
        : findMenuMatches(allItems, remainder);

    if (candidates.length === 0) throw err;

    if (candidates.length > 1) {
      const exact = candidates.filter((i) => i.name.toLowerCase() === remainder);
      if (exact.length !== 1) {
        throw new MCPError(
          MCPErrorCode.VALIDATION_ERROR,
          `We have several: ${candidates.map((i) => i.name).join(", ")}. Ask the caller which one they want, then call add_to_cart with that exact name and '${stripped.join("', '")}' in 'choices'.`,
          { candidates: candidates.map((i) => i.name), impliedChoices: stripped }
        );
      }
      return { dish: exact[0], impliedChoices: stripped };
    }

    return { dish: candidates[0], impliedChoices: stripped };
  }
}

/**
 * Turns the caller's spoken choices ("lamb", "tzatziki") into concrete modifier
 * IDs, and refuses the add when a required group is still unanswered.
 *
 * The refusal is the point. Previously nothing anywhere asked for these: the
 * agent added the item, and checkout picked `mg.modifiers[0]` for every required
 * group, so every Charcoal Yiros went to the kitchen as chicken no matter what
 * the caller said. Failing here is what makes the agent ask.
 */
export function resolveChoices(dish: any, requested: string[]): CartModifier[] {
  const groups: any[] = Array.isArray(dish.modifierGroups) ? dish.modifierGroups : [];
  if (groups.length === 0) return [];

  const remaining = requested.map((c) => c.trim().toLowerCase()).filter(Boolean);
  const selections: CartModifier[] = [];
  const unanswered: any[] = [];

  for (const group of groups) {
    const options: any[] = Array.isArray(group.modifiers) ? group.modifiers : [];
    if (options.length === 0) continue;

    // Exact name first, so "Coke" cannot be swallowed by "Coke Zero".
    let idx = remaining.findIndex((c) => options.some((o) => o.name.toLowerCase() === c));
    if (idx === -1) {
      idx = remaining.findIndex((c) => options.some((o) => o.name.toLowerCase().includes(c)));
    }

    if (idx > -1) {
      const spoken = remaining[idx];
      const option =
        options.find((o) => o.name.toLowerCase() === spoken) ||
        options.find((o) => o.name.toLowerCase().includes(spoken));
      remaining.splice(idx, 1);
      selections.push({
        groupName: group.name,
        modifierId: option.id,
        modifierName: option.name,
        // Coerced on the way in, for the same Decimal-as-string reason.
        priceAdjustment: Number(option.priceAdjustment) || 0,
      });
    } else if (group.required || group.minSelections > 0) {
      unanswered.push(group);
    }
  }

  // Unmatched words first. A caller asking for beef on a yiros leaves the meat
  // group unanswered too, and reporting that as "please choose a meat" sends the
  // agent round the same question again instead of saying we don't have beef.
  if (remaining.length > 0) {
    const offered = groups
      .flatMap((g: any) => (g.modifiers || []).map((o: any) => o.name))
      .join(", ");
    throw new MCPError(
      MCPErrorCode.VALIDATION_ERROR,
      `'${remaining.join("', '")}' is not an option for ${dish.name}. Available: ${offered || "none"}.`
    );
  }

  if (unanswered.length > 0) {
    const asks = unanswered.map((g) => ({
      choose: g.name,
      options: (g.modifiers || []).map((o: any) => o.name),
    }));
    throw new MCPError(
      MCPErrorCode.CHOICE_REQUIRED,
      `${dish.name} needs a choice before it can be added: ${asks
        .map((a) => `${a.choose} (${a.options.join(" or ")})`)
        .join("; ")}. Ask the caller, then call add_to_cart again with their answer in 'choices'.`,
      { item: dish.name, required: asks }
    );
  }

  return selections;
}

/**
 * Picks which cart line the caller means when the same dish is in the cart more
 * than once. Returns undefined when there is nothing to disambiguate.
 *
 * Without this, "take the lamb one off" removes the chicken one as well: the
 * cart is keyed by menu item id, so both lines match and both are dropped, with
 * a confirmation that names the dish and mentions neither meat.
 */
async function selectCartLine(
  conversationId: string,
  dish: any,
  spoken: string[]
): Promise<string | undefined> {
  const session = await sessionManager.getSession(conversationId);
  const lines = (session?.cart ?? []).filter((c) => c.menuItemId === dish.id);
  if (lines.length <= 1) return undefined;

  const wanted = spoken.map((s) => s.trim().toLowerCase()).filter(Boolean);
  const matches = lines.filter((l) =>
    wanted.every((w) => (l.modifiers ?? []).some((m) => m.modifierName.toLowerCase() === w))
  );

  if (wanted.length === 0 || matches.length !== 1) {
    const variants = lines.map(
      (l) => (l.modifiers ?? []).map((m) => m.modifierName).join(" and ") || "no choices"
    );
    throw new MCPError(
      MCPErrorCode.VALIDATION_ERROR,
      `There are ${lines.length} ${dish.name} lines in the cart: ${variants.join("; ")}. Ask the caller which one they mean and pass it in 'choices'.`
    );
  }

  return modifierFingerprint(matches[0].modifiers);
}

/**
 * Builds the cart summary and also hands back the menu item map it had to fetch
 * in order to price the lines.
 *
 * `checkout` needs that same map for modifier auto-selection. Reusing this one
 * saves a second full `/menu` round trip inside a single checkout — which now
 * matters, because checkout inherits the MCP server's 15s ceiling and already
 * makes four other sequential backend calls.
 *
 * The map is returned alongside the summary rather than on it, deliberately:
 * `view_cart` serializes the summary straight into its tool response and
 * `add_to_cart` embeds it as `cart`, so a map hung off the summary would push
 * the entire menu into every cart reply the model reads.
 *
 * This is request-scoped reuse within one tool call, not a cache — there is no
 * window in which an order could be priced from a stale menu.
 */
async function buildLiveCartSummaryWithMenu(conversationId: string) {
  const session = await sessionManager.getSession(conversationId);
  if (!session || session.cart.length === 0) {
    return {
      summary: {
        conversationId,
        phone: session?.phone || null,
        customerName: session?.customerName || null,
        itemsCount: 0,
        items: [],
        subtotal: 0,
        formattedSubtotal: "$0.00",
        speechSummary: "Your cart is currently empty.",
      },
      // No menu was fetched on this path. Every caller that needs the map
      // rejects an empty cart first, so it is never read.
      menuItemMap: {} as Record<string, any>,
    };
  }

  const categories = await getLiveMenu();

  const itemMap: Record<string, any> = {};
  categories.forEach((cat: any) => {
    (cat.items || []).forEach((i: any) => {
      itemMap[i.id] = i;
    });
  });

  const liveItems = session.cart.map((cartItem) => {
    const dish = itemMap[cartItem.menuItemId] || { name: "Unknown Item", price: 0 };
    // Every modifier is $0 in the current menu, but the shop can price one at
    // any time from the dashboard, and a line total that ignored it would quote
    // the caller a number the kitchen ticket disagrees with.
    // Number() is not decoration. The API serializes Prisma Decimals as STRINGS,
    // so `dish.price + adjustment` concatenates: "18.5" + "0.70" = "18.500.70",
    // and the subtotal comes out NaN. It reads correctly today only because every
    // adjustment is "0" and "18.500" still coerces to 18.5 — it would break the
    // first time the shop priced a modifier from the dashboard.
    const adjustments = (cartItem.modifiers ?? []).reduce(
      (sum, m) => sum + (Number(m.priceAdjustment) || 0),
      0
    );
    const unitPrice = (Number(dish.price) || 0) + adjustments;
    const lineTotal = Math.round(unitPrice * cartItem.quantity * 100) / 100;

    return {
      menuItemId: cartItem.menuItemId,
      name: dish.name,
      // calculateCartTotals multiplies `price` by quantity, so this must be the
      // modifier-inclusive unit price or the subtotal silently drops the extras.
      price: unitPrice,
      basePrice: dish.price,
      quantity: cartItem.quantity,
      specialInstructions: cartItem.specialInstructions,
      modifiers: cartItem.modifiers,
      lineTotal,
    };
  });

  const totals = calculateCartTotals(liveItems);
  // Read the choices back to the caller. "Two Charcoal Yiros" is not a
  // confirmation they can catch a mistake in; "two Charcoal Yiros with lamb" is.
  const itemDescriptions = liveItems.map((i) => {
    const choices = (i.modifiers ?? []).map((m) => m.modifierName).join(" and ");
    return (
      `${i.quantity} ${i.name}` +
      (choices ? ` with ${choices}` : "") +
      (i.specialInstructions ? ` (${i.specialInstructions})` : "")
    );
  });
  
  let speechSummary = "";
  if (itemDescriptions.length === 1) {
    speechSummary = `You currently have ${itemDescriptions[0]}. Your subtotal is ${totals.formattedSubtotal}.`;
  } else {
    const lastItem = itemDescriptions.pop();
    speechSummary = `You currently have ${itemDescriptions.join(", ")} and ${lastItem}. Your subtotal is ${totals.formattedSubtotal}.`;
  }

  return {
    summary: {
      conversationId,
      phone: session.phone || null,
      customerName: session.customerName || null,
      itemsCount: liveItems.reduce((sum, i) => sum + i.quantity, 0),
      items: liveItems,
      subtotal: totals.subtotal,
      formattedSubtotal: totals.formattedSubtotal,
      notes: session.notes,
      paymentMethod: session.paymentMethod,
      speechSummary,
    },
    menuItemMap: itemMap,
  };
}

/**
 * Cart summary alone, for the tools that serialize it into their response.
 */
async function buildLiveCartSummary(conversationId: string) {
  return (await buildLiveCartSummaryWithMenu(conversationId)).summary;
}

/**
 * Helper to fetch customer identity, loyalty, and preferences by phone.
 * Enrichment fields (loyalty, preferences) use null to signal "unknown" —
 * the agent must be able to tell "zero points" from "points unavailable".
 */
async function lookupCustomerInfo(phone: string) {
  let customerProfile: any = { exists: false, phone };
  try {
    const customer = await backendClient.get(`/customers/phone/${encodeURIComponent(phone)}`);
    if (customer && customer.id) {
      let loyaltyPoints: number | null = null;
      try {
        const loyalty = await backendClient.get(`/loyalty/${customer.id}`);
        loyaltyPoints = loyalty?.points ?? null;
      } catch (err: any) {
        logger.warn({ error: err.message || err, customerId: customer.id }, "Failed to fetch loyalty points — returning null");
      }

      let preferences: any = null;
      try {
        const pastOrders = await backendClient.get("/orders", { customerId: customer.id });
        const list = Array.isArray(pastOrders) ? pastOrders : [];
        preferences = { favoriteItems: [], lastOrder: null, preferredPayment: null };
        if (list.length > 0) {
          const last = list[0];
          preferences.lastOrder = `${last.orderNumber} - $${last.totalAmount}`;
          preferences.preferredPayment = last.paymentMethod || null;

          const itemCounts: Record<string, number> = {};
          list.forEach((o: any) => {
            (o.items || []).forEach((i: any) => {
              const name = i.menuItem?.name || i.name || "Item";
              itemCounts[name] = (itemCounts[name] || 0) + (i.quantity || 1);
            });
          });
          preferences.favoriteItems = Object.entries(itemCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map((e) => e[0]);
        }
      } catch (err: any) {
        logger.warn({ error: err.message || err, customerId: customer.id }, "Failed to fetch order history — returning null preferences");
      }

      customerProfile = {
        exists: true,
        customerId: customer.id,
        name: customer.name,
        phone: customer.phone,
        loyaltyPoints,
        preferences,
      };
    }
  } catch (err: any) {
    // 404 = legitimate "not found" → return exists: false
    // Any other error = backend issue → still return exists: false but log it
    if (err.response?.status !== 404) {
      logger.warn({ error: err.message || err, phone }, "Customer lookup failed (non-404) — treating as new customer");
    }
  }
  return customerProfile;
}

export const voiceTools = [
  // 1. get_store_status
  {
    name: "get_store_status",
    description:
      "The single source of truth for whether the restaurant is open and accepting orders, " +
      "with hours and any status message. Always live — never cached.",
    schema: {},
    handler: async () => {
      let storeSettings: any = null;
      try {
        // Deliberately uncached, and it also refreshes the cache the internal
        // gate reads. Whether we are trading is the one value that must never
        // be answered from a stale copy: every refusal, every S0 decision and
        // every "we reopen at" hangs off this call.
        storeSettings = await backendClient.get("/settings");
        backendCache.invalidate("settings");
      } catch (err: any) {
        logger.error({ error: err.message || err }, "Failed to fetch store settings for get_store_status");
        throw new MCPError(
          MCPErrorCode.BACKEND_UNAVAILABLE,
          "Unable to retrieve store status. Please try again shortly."
        );
      }

      const isOpen = storeSettings?.isOpen ?? true;
      const acceptingOrders = storeSettings?.acceptingOrders ?? storeSettings?.isAutoAccept ?? isOpen;
      const currentStatus = storeSettings?.currentStatus || (isOpen ? "OPEN" : "CLOSED");
      const opensAt = storeSettings?.opensAt || "09:00";
      const closesAt = storeSettings?.closesAt || "22:00";
      const message = storeSettings?.message || (isOpen ? "We're open and accepting orders." : `We're currently closed and will reopen at ${opensAt}.`);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                isOpen,
                acceptingOrders,
                currentStatus,
                opensAt,
                closesAt,
                message,
              },
              null,
              2
            ),
          },
        ],
      };
    },
  },

  // 2. start_order
  {
    name: "start_order",
    description: "Initialize a new voice ordering session for a caller. Call this at the start of a conversation before adding items to cart.",
    schema: {
      conversationId: z.string().describe("Unique conversation or call ID for session tracking"),
      customerPhone: z
        .string()
        .optional()
        .describe(
          "The caller's phone number. On inbound phone calls pass the ElevenLabs caller ID " +
            "variable so the customer is recognised without being asked. Omit it for web calls " +
            "or withheld numbers — do not pass a placeholder."
        ),
      customerName: z.string().optional().describe("Optional customer full name (e.g. 'Mihir Patel')"),
    },
    handler: async (args: any) => {
      await checkStoreOpen();

      // Caller ID is untrusted: it may be withheld ("anonymous"), absent on web
      // calls, or an unresolved "{{system__caller_id}}" template. normalizePhone
      // returns null for all of those rather than letting junk become a phone
      // number, and converts carrier formats to the same E.164 shape the API
      // stores — otherwise the lookup misses a customer who exists.
      const phone = normalizePhone(args.customerPhone) || undefined;
      if (args.customerPhone && !phone) {
        logger.warn(
          { rawLength: String(args.customerPhone).length },
          "start_order received an unusable customerPhone — continuing without caller identity"
        );
      }

      const session = await sessionManager.getOrCreateSession(args.conversationId, phone);

      let customerProfile: any = { exists: false, phone: phone || null };
      if (phone) {
        customerProfile = await lookupCustomerInfo(phone);
        if (customerProfile.exists) {
          await sessionManager.setCustomerIdentity(
            args.conversationId,
            phone,
            customerProfile.customerId,
            args.customerName || customerProfile.name
          );
        } else if (args.customerName) {
          await sessionManager.setCustomerIdentity(
            args.conversationId,
            phone,
            undefined,
            args.customerName
          );
        }
      } else if (args.customerName) {
        session.customerName = args.customerName;
        await sessionManager.saveSession(session);
      }

      const categories = await getLiveMenu();
      /**
       * Categories and counts, NOT the full menu.
       *
       * This used to return every item with its description — 255 bytes when
       * the menu was one burger, 24 KB after the real 127-item import. That
       * payload lands in the model's context on every single call, before the
       * caller has said anything, and stays there for the rest of the
       * conversation. On a phone line that is latency you can hear, and a large
       * blob of dish names is exactly the surface a model pattern-matches
       * against when it should be calling a tool.
       *
       * Nothing is lost: `search_menu` returns full detail on demand, and
       * `add_to_cart` resolves names against the live menu server-side via
       * resolveDish() — the agent never needed the catalogue in context to
       * order from it, only to know what exists.
       */
      const availableMenu = categories
        .map((cat: any) => {
          const items = (cat.items || []).filter((i: any) => i.isAvailable !== false);
          return {
            category: cat.name,
            itemCount: items.length,
            // A couple of examples so the agent can say "Burgers — the Veg
            // Burger, the Fish Burger, and nine more" without a second call.
            examples: items.slice(0, 3).map((i: any) => i.name),
          };
        })
        .filter((cat: any) => cat.itemCount > 0);

      const message =
        availableMenu.length === 0
          ? "Ordering session initialized. Note: No menu items are currently available on the menu."
          : "Ordering session initialized successfully.";

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                status: "SESSION_CREATED",
                conversationId: args.conversationId,
                sessionInitialized: true,
                requiresPhone: !session.phone,
                // Whether caller ID gave us a usable number. When true the
                // agent should CONFIRM it rather than ask blind — but must
                // still confirm, because people order from other people's
                // phones and from landlines that can't receive the text.
                callerIdRecognized: Boolean(phone),
                callerPhoneForSpeech: formatForSpeech(phone ?? null),
                customer: customerProfile,
                // Category summary only. Call search_menu for items and prices.
                menuCategories: availableMenu,
                menuNote:
                  "These are the categories, not the full menu. Use search_menu " +
                  "for items, prices and descriptions. Never name a dish that " +
                  "search_menu has not returned in this call.",
                message,
              },
              null,
              2
            ),
          },
        ],
      };
    },
  },

  // 3. search_menu
  {
    name: "search_menu",
    description: "Search available restaurant menu items by keyword, dish name, or category to answer caller questions about prices, ingredients, and dietary options.",
    schema: {
      query: z.string().optional().describe("Search keyword or category (e.g. 'burger', 'paneer', 'drinks')"),
    },
    handler: async (args: any) => {
      const categories = await getLiveMenu();
      const queryLower = (args.query || "").trim().toLowerCase();
      const nq = normalizeMenuText(queryLower);
      const cq = compactMenuText(queryLower);

      const results: any[] = [];
      categories.forEach((cat: any) => {
        (cat.items || []).forEach((item: any) => {
          if (item.isAvailable === false) return;

          const name = item.name.toLowerCase();
          const ni = normalizeMenuText(item.name);
          const ci = compactMenuText(item.name);

          // Flavour/variant names ("Coke Zero", "Sprite") live on a drink's
          // modifierGroups, not the item name — a container like
          // "Can (375mL)" is the only searchable name it has. Searching item
          // name/description alone meant asking for the flavour by name
          // returned nothing, even though it's a real, in-stock choice; the
          // caller then had to already know to ask for "can" instead.
          const matchingOptions: string[] = (item.modifierGroups || []).flatMap((g: any) =>
            (g.modifiers || [])
              .map((o: any) => String(o.name))
              .filter((optName: string) => optName.toLowerCase().includes(queryLower) || queryLower.includes(optName.toLowerCase()))
          );

          if (
            !queryLower ||
            name.includes(queryLower) ||
            queryLower.includes(name) ||
            ni.includes(nq) ||
            nq.includes(ni) ||
            ci.includes(cq) ||
            cq.includes(ci) ||
            (item.description && item.description.toLowerCase().includes(queryLower)) ||
            cat.name.toLowerCase().includes(queryLower) ||
            matchingOptions.length > 0
          ) {
            results.push({
              id: item.id,
              name: item.name,
              category: cat.name,
              price: item.price,
              description: item.description,
              isVeg: item.isVeg ?? true,
              ...(matchingOptions.length > 0 ? { matchingOptions } : {}),
            });
          }
        });
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ count: results.length, items: results }, null, 2),
          },
        ],
      };
    },
  },

  // 4. add_to_cart
  {
    name: "add_to_cart",
    description: "Add a menu item to the active voice session cart. Requires a valid session initialized via start_order.",
    schema: {
      conversationId: z.string().describe("Active conversation or call ID"),
      item: z.string().describe("Name or ID of the menu dish to add (e.g. 'Paneer Burger')"),
      quantity: z.number().int().positive().max(50).default(1).describe("Number of items to add (e.g. 1 or 2). Maximum 50."),
      notes: z.string().optional().describe("Special instructions for this dish (e.g. 'no onions', 'extra cheese')"),
      choices: z
        .array(z.string())
        .optional()
        .describe(
          "The caller's answers to this item's required choices, e.g. ['Lamb'] for a Yiros or ['Chicken','Tzatziki'] for a Gyros Meal. If you omit a required choice the call fails and tells you what to ask."
        ),
    },
    handler: async (args: any) => {
      // A misheard "fifty" for "fifteen" should not become a 500-burger ticket
      // in the kitchen. Checked BEFORE any network call — there is no point
      // spending two round trips to reject a number we can reject instantly.
      if (args.quantity > 50) {
        throw new MCPError(
          MCPErrorCode.VALIDATION_ERROR,
          `I can only add up to 50 of one item over the phone. For a larger order, please call the store directly on ${config.operatorPhone}.`
        );
      }

      // Independent: the store gate reads /settings, resolveDish reads /menu.
      // Sequentially that was two round trips before the caller heard "added".
      const [, resolved] = await Promise.all([
        checkStoreOpen(),
        resolveDishWithImpliedChoices(args.item),
      ]);
      const dish = resolved.dish;

      // "A chicken yiros" carries the meat in the dish name. Merge it in, so the
      // caller does not get asked a question they already answered.
      const requested = [...(args.choices ?? []), ...resolved.impliedChoices];

      // Throws CHOICE_REQUIRED when the caller has not picked a meat/sauce/flavour
      // yet, which is what prompts the agent to ask instead of guessing.
      const chosen = resolveChoices(dish, requested);

      await sessionManager.addToCart(
        args.conversationId,
        dish.id,
        args.quantity,
        args.notes,
        chosen
      );
      const summary = await buildLiveCartSummary(args.conversationId);

      const chosenSuffix =
        chosen.length > 0 ? ` with ${chosen.map((c) => c.modifierName).join(" and ")}` : "";

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                addedItem: dish.name,
                choices: chosen.map((c) => ({ group: c.groupName, choice: c.modifierName })),
                unitPrice: dish.price,
                quantityAdded: args.quantity,
                cart: summary,
                speechConfirmation: `Added ${args.quantity} ${dish.name}${chosenSuffix} to your cart. Cart subtotal is ${summary.formattedSubtotal}.`,
              },
              null,
              2
            ),
          },
        ],
      };
    },
  },

  // 5. update_cart
  {
    name: "update_cart",
    description: "Update the quantity or special instructions for an item already in the cart.",
    schema: {
      conversationId: z.string().describe("Active conversation or call ID"),
      item: z.string().describe("Name or ID of the menu dish in cart to update (e.g. 'Paneer Burger')"),
      quantity: z.number().int().nonnegative().describe("New quantity for the item. Set to 0 to remove (e.g. 3)"),
      notes: z.string().optional().describe("Updated item special instructions (e.g. 'extra spicy')"),
      choices: z
        .array(z.string())
        .optional()
        .describe(
          "Only needed when the same dish is in the cart twice with different choices, e.g. ['Lamb'] to change the lamb yiros and leave the chicken one."
        ),
    },
    handler: async (args: any) => {
      await checkStoreOpen();
      const resolved = await resolveDishWithImpliedChoices(args.item);
      const dish = resolved.dish;
      const fingerprint = await selectCartLine(args.conversationId, dish, [
        ...(args.choices ?? []),
        ...resolved.impliedChoices,
      ]);
      await sessionManager.updateCart(
        args.conversationId,
        dish.id,
        args.quantity,
        args.notes,
        fingerprint
      );
      const summary = await buildLiveCartSummary(args.conversationId);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                updatedItem: dish.name,
                newQuantity: args.quantity,
                cart: summary,
                speechConfirmation: args.quantity === 0
                  ? `Removed ${dish.name} from your cart. Cart subtotal is ${summary.formattedSubtotal}.`
                  : `Updated ${dish.name} quantity to ${args.quantity}. Cart subtotal is ${summary.formattedSubtotal}.`,
              },
              null,
              2
            ),
          },
        ],
      };
    },
  },

  // 6. remove_from_cart
  {
    name: "remove_from_cart",
    description: "Remove a specific item completely from the active voice session cart.",
    schema: {
      conversationId: z.string().describe("Active conversation or call ID"),
      item: z.string().describe("Name or ID of the menu item to remove (e.g. 'Paneer Burger')"),
      choices: z
        .array(z.string())
        .optional()
        .describe(
          "Only needed when the same dish is in the cart twice with different choices, e.g. ['Lamb'] to remove the lamb yiros and leave the chicken one."
        ),
    },
    handler: async (args: any) => {
      // "Take the chicken yiros off" resolves the same way as adding one.
      const resolved = await resolveDishWithImpliedChoices(args.item);
      const dish = resolved.dish;
      const fingerprint = await selectCartLine(args.conversationId, dish, [
        ...(args.choices ?? []),
        ...resolved.impliedChoices,
      ]);

      // Read the line before it goes, so the caller hears WHICH one was removed.
      // "Removed Charcoal Yiros" is not something they can check when the cart
      // holds a chicken one and a lamb one — that is the exact moment the meat
      // needs saying, and it is the only moment they can catch a wrong removal.
      const before = await sessionManager.getSession(args.conversationId);
      const removedLines = (before?.cart ?? []).filter(
        (c) =>
          c.menuItemId === dish.id &&
          (fingerprint === undefined || modifierFingerprint(c.modifiers) === fingerprint)
      );
      const removedChoices = removedLines
        .flatMap((l) => (l.modifiers ?? []).map((m) => m.modifierName))
        .join(" and ");

      await sessionManager.removeFromCart(args.conversationId, dish.id, fingerprint);
      const summary = await buildLiveCartSummary(args.conversationId);

      const removedLabel = `${dish.name}${removedChoices ? ` with ${removedChoices}` : ""}`;

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                removedItem: removedLabel,
                cart: summary,
                speechConfirmation: `Removed ${removedLabel} from your cart. Cart total is now ${summary.formattedSubtotal}.`,
              },
              null,
              2
            ),
          },
        ],
      };
    },
  },

  // 7. view_cart
  {
    name: "view_cart",
    description: "View all current items, quantities, subtotal, and speech-ready summary of the active cart.",
    schema: {
      conversationId: z.string().describe("Active conversation or call ID"),
    },
    handler: async (args: any) => {
      const summary = await buildLiveCartSummary(args.conversationId);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(summary, null, 2),
          },
        ],
      };
    },
  },

  // 8. set_order_notes
  {
    name: "set_order_notes",
    description: "Set global order instructions, allergy warnings, or pickup/delivery notes for the active order.",
    schema: {
      conversationId: z.string().describe("Active conversation or call ID"),
      notes: z.string().describe("General order notes or special requests (e.g. 'Severe allergy to peanuts', 'Leave at door')"),
    },
    handler: async (args: any) => {
      await sessionManager.setOrderNotes(args.conversationId, args.notes);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                conversationId: args.conversationId,
                notes: args.notes,
                message: "Order notes updated successfully.",
              },
              null,
              2
            ),
          },
        ],
      };
    },
  },

  // 9. lookup_customer
  {
    name: "lookup_customer",
    description: "Look up an existing customer profile, loyalty point balance, and order history by phone number.",
    schema: {
      phone: z.string().describe("Customer phone number to search (e.g. '9725258283' or '+61412345678')"),
    },
    handler: async (args: any) => {
      // Normalise before lookup or a caller who says "412 345 678" misses the
      // record the API stored as "+61412345678".
      const e164 = normalizePhone(args.phone);
      if (!e164) {
        throw new MCPError(
          MCPErrorCode.VALIDATION_ERROR,
          "That doesn't look like a valid phone number. Could you read it back to me?"
        );
      }
      const info = await lookupCustomerInfo(e164);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(info, null, 2),
          },
        ],
      };
    },
  },

  // 10. create_customer
  {
    name: "create_customer",
    description:
      "Register a new customer profile. Only call this AFTER the caller has verbally agreed to " +
      "you creating an account for them, and after lookup_customer returned not-found.",
    schema: {
      phone: z.string().describe("Customer phone number (e.g. '0412345678')"),
      name: z.string().describe("Customer full name as they gave it (e.g. 'Mihir Patel')"),
      email: z.string().optional().describe("Customer email address (e.g. 'mihir@example.com')"),
      consentGiven: z
        .boolean()
        .describe(
          "Must be true. Set only when the caller has verbally agreed to a profile being created " +
            "for them. Never set this without actually asking."
        ),
      conversationId: z
        .string()
        .optional()
        .describe("Active conversation ID, so the consent is recorded against the session"),
    },
    handler: async (args: any) => {
      // Consent is enforced here, not merely requested in the prompt. A model
      // that skips the question cannot create a profile anyway.
      if (args.consentGiven !== true) {
        throw new MCPError(
          MCPErrorCode.VALIDATION_ERROR,
          "Cannot create a customer profile without the caller's consent. Ask them first: " +
            "we need to save their name and number to place the order."
        );
      }

      const e164 = normalizePhone(args.phone);
      if (!e164) {
        throw new MCPError(
          MCPErrorCode.VALIDATION_ERROR,
          "That doesn't look like a valid phone number. Could you read it back to me?"
        );
      }

      const cleanName = String(args.name ?? "").trim();
      if (!isRealCustomerName(cleanName)) {
        throw new MCPError(
          MCPErrorCode.VALIDATION_ERROR,
          "I need the caller's actual name to create their profile — not a placeholder."
        );
      }

      if (args.conversationId) {
        await sessionManager.recordConsent(args.conversationId);
      }

      let createdCustomer: any = null;
      try {
        createdCustomer = await backendClient.post("/customers", {
          name: cleanName,
          phone: e164,
          email: args.email || undefined,
        });
      } catch (err: any) {
        logger.error({ error: err.message || err, phone: args.phone }, "Failed to create customer in backend");
        throw new MCPError(
          MCPErrorCode.BACKEND_UNAVAILABLE,
          "Unable to register customer right now. Please try again shortly."
        );
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                customerId: createdCustomer.id || createdCustomer.customerId,
                name: createdCustomer.name,
                phone: createdCustomer.phone,
                email: createdCustomer.email || null,
                message: `Customer profile created successfully for ${createdCustomer.name}.`,
              },
              null,
              2
            ),
          },
        ],
      };
    },
  },

  // 11. checkout
  {
    name: "checkout",
    description: "Complete and submit the active order to the kitchen backend for fulfillment. Refuses empty carts or closed store.",
    schema: {
      conversationId: z.string().describe("Active conversation or call ID"),
      phone: z
        .string()
        .optional()
        .describe(
          "Customer phone. Optional only because the session may already hold it from caller ID; " +
            "an order cannot be placed without one."
        ),
      name: z
        .string()
        .optional()
        .describe(
          "Customer name. Optional only because the session may already hold it; an order cannot " +
            "be placed without one. Never pass a placeholder like 'Guest'."
        ),
      // orderType and paymentMethod are intentionally absent. Yiros is takeaway
      // and pay-on-pickup, so asking is two extra questions the caller does not
      // need and two more chances for the model to stall or mishear.
    },
    handler: async (args: any) => {
      // The store check and the cart summary are independent — the summary
      // reads Redis and the menu, neither of which depends on trading status.
      // Run them together: checkout is the longest tool on the line and the
      // caller is waiting in silence for all of it.
      //
      // Promise.all rejects on the first failure, so a closed store still
      // short-circuits exactly as before.
      const [, cartResult] = await Promise.all([
        checkStoreOpen(),
        buildLiveCartSummaryWithMenu(args.conversationId),
      ]);
      const { summary: summaryBeforeCheckout, menuItemMap } = cartResult;
      if (summaryBeforeCheckout.itemsCount === 0) {
        throw new MCPError(
          MCPErrorCode.CART_EMPTY,
          "Cart is empty. Please add items to cart before checking out."
        );
      }

      const cartTotal = summaryBeforeCheckout.subtotal;
      const session = await sessionManager.getSession(args.conversationId);

      // ── Identity gate ──────────────────────────────────────────────────
      // An order with no real name and number is an order the kitchen cannot
      // call out, the customer cannot be texted about, and nobody can chase.
      // This used to fall back to "Anonymous"/"Guest", which is the same
      // invent-a-value failure the mock menus were: it produced a record that
      // looked fine and was useless. Fail loudly instead.
      //
      // session.phone is already normalised (start_order did it); args.phone
      // may be freshly spoken, so normalise before falling back.
      const phone = normalizePhone(args.phone) || session?.phone || null;
      if (!phone) {
        throw new MCPError(
          MCPErrorCode.PHONE_REQUIRED,
          "I need a contact number before I can place the order. What's the best mobile for you?"
        );
      }

      const candidateName = String(args.name ?? session?.customerName ?? "").trim();
      if (!isRealCustomerName(candidateName)) {
        throw new MCPError(
          MCPErrorCode.VALIDATION_ERROR,
          "I need a name for the order before I can place it. Who am I putting this under?"
        );
      }

      let customer: any = null;
      {
        try {
          customer = await backendClient.get(`/customers/phone/${phone}`);
        } catch (err: any) {
          const status = err.response?.status;
          if (status === 404) {
            // Genuinely new caller. We have a validated name and number, and
            // create_customer already captured consent, so proceed.
            customer = { name: candidateName, phone };
          } else {
            // Backend outage or unexpected error — do not downgrade identity
            logger.error({ error: err.message || err, phone }, "Failed to look up customer during checkout");
            throw new MCPError(
              MCPErrorCode.BACKEND_UNAVAILABLE,
              "Unable to verify customer identity. Please try again shortly."
            );
          }
        }
      }

      let order: any = null;
      try {
        // Yiros phone orders are always takeaway, pay on pickup. Fixed here
        // rather than parsed from the model's guess: the old string matching
        // classified anything containing "IN" as DINE_IN, so a caller saying
        // "pickup IN twenty minutes" could have booked a table.
        const orderTypeEnum: "TAKEAWAY" | "DINE_IN" | "DELIVERY" = "TAKEAWAY";

        const itemsPayload = summaryBeforeCheckout.items.map((i: any) => {
          const menuItemId = i.menuItemId || i.id;
          const dish = menuItemMap[menuItemId];

          // Send exactly what the caller chose. This used to auto-select
          // mg.modifiers[0] for every required group, which meant a Charcoal
          // Yiros was sent to the kitchen as Chicken whether the caller asked
          // for chicken or lamb — no warning, wrong food.
          const modifierSelections = (i.modifiers ?? []).map((m: any) => ({
            modifierId: m.modifierId,
            quantity: 1,
          }));

          // add_to_cart refuses to add an item with an unanswered required
          // group, so reaching here means a cart built before that guard existed
          // or a group added to the menu mid-call. Guessing is what caused the
          // bug; stop instead and let the agent re-ask.
          const unanswered = (dish?.modifierGroups ?? []).filter(
            (mg: any) =>
              (mg.required || mg.minSelections > 0) &&
              (mg.modifiers ?? []).length > 0 &&
              !(i.modifiers ?? []).some((m: any) => m.groupName === mg.name)
          );
          if (unanswered.length > 0) {
            throw new MCPError(
              MCPErrorCode.CHOICE_REQUIRED,
              `${i.name} still needs a choice: ${unanswered
                .map((g: any) => `${g.name} (${(g.modifiers ?? []).map((o: any) => o.name).join(" or ")})`)
                .join("; ")}. Ask the caller, remove the item and add it again with their answer.`
            );
          }

          return {
            menuItemId,
            quantity: i.quantity,
            notes: i.specialInstructions || undefined,
            modifierSelections: modifierSelections.length > 0 ? modifierSelections : undefined,
          };
        });

        // Dedupe token. A checkout that commits but whose response is lost —
        // the 15s MCP timeout firing after the write landed — gets retried by
        // the agent. Without a key that retry places a SECOND real order.
        // Derived from the conversation plus the exact cart, so a genuine
        // second order in the same call (different items) still goes through.
        const cartFingerprint = itemsPayload
          .map((i: any) => `${i.menuItemId}x${i.quantity}`)
          .sort()
          .join("|");
        const idempotencyKey = createHash("sha256")
          .update(`${args.conversationId}:${cartFingerprint}`)
          .digest("hex")
          .slice(0, 40);

        const orderPayload = {
          customerName: customer?.name || candidateName,
          customerPhone: phone,
          type: orderTypeEnum,
          source: "AI",
          notes: session?.notes || undefined,
          items: itemsPayload,
          idempotencyKey,
        };

        order = await backendClient.post("/orders", orderPayload);
      } catch (err: any) {
        if (err instanceof MCPError) throw err;
        logger.error({ error: err.response?.data || err.message }, "Order placement via checkout failed in backend");
        throw new MCPError(
          MCPErrorCode.CHECKOUT_FAILED,
          "Failed to place order with backend. Please try again shortly."
        );
      }

      await sessionManager.clearSession(args.conversationId);

      const finalTotalNum = Number(order.totalAmount || order.total || cartTotal || 0);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                orderNumber: order.orderNumber,
                orderId: order.id,
                customerName: customer?.name || candidateName,
                customerPhone: phone,
                totalAmount: finalTotalNum,
                status: order.status || "Pending",
                orderType: "TAKEAWAY",
                paymentMethod: "Cash",
                estimatedPrepTime: "15-20 minutes",
                // Only promise the text when the API says it can actually go.
                // This used to assert "I've sent you a confirmation text" on
                // every order, including the ones the SMS layer had already
                // declined — an overseas number, Twilio unconfigured, or a
                // customer who had opted out. The caller hung up expecting a
                // message that was never attempted.
                smsConfirmation: order.smsWillSend
                  ? "A confirmation text is on its way to " + phone
                  : `No confirmation text will be sent (${order.smsSkippedReason || "unavailable"}).`,
                speechReceipt:
                  `Order confirmed. Your total is $${finalTotalNum.toFixed(2)}, ` +
                  `to pay on pickup. It'll be ready in about 15 to 20 minutes` +
                  (order.smsWillSend
                    ? `, and I've sent you a confirmation text with your order number.`
                    : `. I can't text that number, so please make a note of your order number: ${order.orderNumber}.`),
              },
              null,
              2
            ),
          },
        ],
      };
    },
  },

  // 12. get_order_status
  {
    name: "get_order_status",
    description: "Check the status and prep progress of an active takeaway order by order number or customer phone number.",
    schema: {
      query: z.string().describe("Order number (e.g. 'ORD-101') or customer phone number (e.g. '9725258283')"),
    },
    handler: async (args: any) => {
      let activeOrder: any = null;
      try {
        const orders = await backendClient.get("/orders", { search: args.query });
        const list = Array.isArray(orders) ? orders : (orders?.data || []);
        activeOrder = list[0];
      } catch (err: any) {
        logger.error({ error: err.message || err, query: args.query }, "Failed to fetch order status from backend");
        throw new MCPError(
          MCPErrorCode.BACKEND_UNAVAILABLE,
          "Unable to look up order status. Please try again shortly."
        );
      }

      if (!activeOrder) {
        throw new MCPError(
          MCPErrorCode.ORDER_NOT_FOUND,
          `No active order found for query '${args.query}'`
        );
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                found: true,
                orderNumber: activeOrder.orderNumber,
                status: activeOrder.status,
                paymentStatus: activeOrder.paymentStatus,
                totalAmount: activeOrder.totalAmount || activeOrder.total,
                createdAt: activeOrder.createdAt,
              },
              null,
              2
            ),
          },
        ],
      };
    },
  },

  // 13. cancel_order
  {
    name: "cancel_order",
    description: "Cancel an active order prior to kitchen preparation.",
    schema: {
      orderId: z.string().describe("Order ID or order number to cancel (e.g. 'ORD-101')"),
      reason: z.string().optional().describe("Reason for cancellation"),
    },
    handler: async (args: any) => {
      let result;
      try {
        result = await backendClient.patch(`/orders/${args.orderId}/cancel`, {
          reason: args.reason || "Cancelled by customer request",
        });
      } catch (err: any) {
        logger.error({ error: err.message || err, orderId: args.orderId }, "Failed to cancel order in backend");
        throw new MCPError(
          MCPErrorCode.BACKEND_UNAVAILABLE,
          "Unable to cancel the order right now. Please try again or contact the restaurant directly."
        );
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ success: true, message: "Order cancelled successfully", order: result }, null, 2),
          },
        ],
      };
    },
  },

  // 14. transfer_to_human
  {
    name: "transfer_to_human",
    description:
      "Give the caller the real operator phone number so a person can help. Use when the caller " +
      "asks for a human, is distressed or abusive, has a request no other tool covers (large " +
      "catering order, complaint, refund), or when the system is down and they still need help.",
    schema: {
      reason: z
        .string()
        .optional()
        .describe("Why the transfer is needed (e.g. 'caller requested a human', 'refund request')"),
    },
    handler: async (args: any) => {
      // Deliberately has no backend dependency: this is the one tool that must
      // keep working when everything else is broken, because "everything else
      // is broken" is exactly when a caller most needs a person.
      logger.info({ reason: args.reason || "unspecified" }, "Caller escalated to human operator");

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                success: true,
                operatorPhone: config.operatorPhone,
                speechHandoff:
                  `I'll put you through to the team — you can reach them directly on ` +
                  `${config.operatorPhone.split("").join(" ")}. ` +
                  `That's ${config.operatorPhone}.`,
                instruction:
                  "Read the number back slowly, digit by digit, then repeat it once normally. " +
                  "Do not invent an extension, an email, or opening hours.",
              },
              null,
              2
            ),
          },
        ],
      };
    },
  },
];

export const allTools = voiceTools;
