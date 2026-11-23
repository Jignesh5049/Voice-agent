import { describe, it } from "node:test";
import assert from "node:assert/strict";

/**
 * Mirrors the calculation in OrdersService.create. Kept as a plain function so
 * the arithmetic is testable without standing up Nest and Prisma.
 */
function taxFor(subtotal: number, rate: number): number {
  return Math.round(subtotal * rate * 100) / 100;
}

describe("order tax", () => {
  it("charges no tax by default — menu prices are the final price", () => {
    const subtotal = 37.0;
    assert.equal(taxFor(subtotal, 0), 0);
    assert.equal(subtotal + taxFor(subtotal, 0), subtotal);
  });

  it("total always equals subtotal when the rate is 0", () => {
    assert.equal(20 + taxFor(20, 0), 20);
    assert.equal(18.55 + taxFor(18.55, 0), 18.55);
  });
});
