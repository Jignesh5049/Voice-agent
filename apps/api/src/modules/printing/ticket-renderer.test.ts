import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { renderTicket, looksLikeAllergy, wrap, TicketOrder } from "./ticket-renderer";

const baseOrder: TicketOrder = {
  orderNumber: "ORD-000042",
  type: "TAKEAWAY",
  source: "AI",
  customerName: "Mihir Patel",
  customerPhone: "+61412345678",
  createdAt: new Date("2026-08-23T06:30:00Z"),
  estimatedPrepMinutes: 15,
  subtotal: "10.00",
  tax: "0.80",
  total: "10.80",
  items: [{ menuItemName: "Veg Burger", quantity: 2 }],
};

describe("renderTicket", () => {
  it("puts the order number and items on the ticket", () => {
    const t = renderTicket(baseOrder);
    assert.match(t, /ORD-000042/);
    assert.match(t, /2 x Veg Burger/);
    assert.match(t, /Mihir Patel/);
    assert.match(t, /TAKEAWAY/);
  });

  it("shows subtotal, tax and total separately", () => {
    // The voice agent used to read "$10 subtotal" then "$10.80 total" with no
    // explanation. The kitchen copy must show where the difference comes from.
    const t = renderTicket(baseOrder);
    assert.match(t, /Subtotal\s+Rs\.10\.00/);
    assert.match(t, /Tax\s+Rs\.0\.80/);
    assert.match(t, /TOTAL\s+Rs\.10\.80/);
  });

  it("never exceeds the configured paper width", () => {
    // Overflow wraps at the printer and silently mangles the layout, which is
    // how an allergy line ends up split across two lines and missed.
    const long: TicketOrder = {
      ...baseOrder,
      customerName: "Bartholomew Fitzwilliam-Montgomery the Third",
      items: [
        { menuItemName: "Extra Large Charcoal Chicken Yiros with Everything On It", quantity: 12 },
      ],
      notes: "Please make sure there is absolutely no garlic sauce anywhere near this order at all",
    };
    // Both note branches must be covered: allergy notes and ordinary notes are
    // wrapped by separate code paths, so testing one leaves the other unguarded.
    const longAllergy: TicketOrder = {
      ...long,
      notes:
        "Severe peanut allergy and also anaphylactic to shellfish so please keep everything " +
        "completely separate from the fryer used for prawns",
    };

    for (const order of [long, longAllergy]) {
      for (const width of [32, 48]) {
        for (const l of renderTicket(order, width).split("\n")) {
          assert.ok(l.length <= width, `line exceeded ${width}: ${JSON.stringify(l)}`);
        }
      }
    }
  });

  it("renders modifiers and per-item notes under their item", () => {
    const t = renderTicket({
      ...baseOrder,
      items: [
        {
          menuItemName: "Veg Burger",
          quantity: 1,
          notes: "no onions",
          modifiers: [
            { modifierName: "Extra cheese", quantity: 1 },
            { modifierName: "Chips", quantity: 2 },
          ],
        },
      ],
    });
    assert.match(t, /\+ Extra cheese/);
    assert.match(t, /\+ 2x Chips/);
    // Upper-cased so a cook scanning the ticket sees it.
    assert.match(t, />> NO ONIONS/);
  });

  it("boxes and shouts allergy notes", () => {
    const t = renderTicket({ ...baseOrder, notes: "Severe peanut allergy - epipen carrier" });
    assert.match(t, /ALLERGY \/ SAFETY/);
    assert.match(t, /SEVERE PEANUT ALLERGY/);
  });

  it("does not shout ordinary notes", () => {
    const t = renderTicket({ ...baseOrder, notes: "Please leave at the front counter" });
    assert.doesNotMatch(t, /ALLERGY \/ SAFETY/);
    assert.match(t, /NOTES:/);
  });

  it("marks voice orders so the kitchen knows nobody proofread it", () => {
    assert.match(renderTicket(baseOrder), /PHONE \(voice\)/);
    assert.match(renderTicket({ ...baseOrder, source: "CASHIER" }), /CASHIER/);
  });

  it("survives missing optional fields", () => {
    const sparse: TicketOrder = {
      orderNumber: "ORD-1",
      type: "TAKEAWAY",
      customerName: "Guest",
      createdAt: "not-a-date",
      estimatedPrepMinutes: 15,
      subtotal: "0",
      tax: "0",
      total: "0",
      items: [],
    };
    const t = renderTicket(sparse);
    assert.match(t, /ORD-1/);
    // A bad date must not produce "Invalid Date" on a kitchen ticket.
    assert.doesNotMatch(t, /Invalid Date/);
    assert.doesNotMatch(t, /NaN/);
  });
});

describe("looksLikeAllergy", () => {
  it("catches the phrasings callers actually use", () => {
    for (const n of [
      "severe peanut allergy",
      "I'm allergic to shellfish",
      "coeliac - gluten free please",
      "lactose intolerant",
      "no sesame, anaphylaxis risk",
      "carries an EpiPen",
    ]) {
      assert.equal(looksLikeAllergy(n), true, `expected allergy: ${n}`);
    }
  });

  it("does not flag ordinary requests", () => {
    for (const n of ["extra crispy", "no onions please", "leave at door", "", null, undefined]) {
      assert.equal(looksLikeAllergy(n), false, `did not expect allergy: ${n}`);
    }
  });
});

describe("wrap", () => {
  it("breaks on spaces and hard-splits words longer than the line", () => {
    assert.deepEqual(wrap("aaa bbb ccc", 7), ["aaa bbb", "ccc"]);
    assert.deepEqual(wrap("abcdefghij", 4), ["abcd", "efgh", "ij"]);
    assert.deepEqual(wrap("", 10), []);
  });
});
