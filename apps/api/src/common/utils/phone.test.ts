import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, isSmsCapable, formatForSpeech } from "./phone";

describe("normalizePhone", () => {
  it("normalises the shapes a caller actually says", () => {
    // The exact number from the first live call — 9 digits, trunk prefix dropped.
    assert.equal(normalizePhone("972525883"), "+61972525883");
    assert.equal(normalizePhone("0412345678"), "+61412345678");
    assert.equal(normalizePhone("0412 345 678"), "+61412345678");
    assert.equal(normalizePhone("(08) 8327 1534"), "+61883271534");
    assert.equal(normalizePhone("+61412345678"), "+61412345678");
    assert.equal(normalizePhone("61412345678"), "+61412345678");
  });

  it("maps every format of one number to a single key", () => {
    // Customer.phone is unique — if these diverged, one person would end up as
    // several records and lose their loyalty history.
    const forms = ["0412345678", "0412 345 678", "+61412345678", "61412345678", "412345678"];
    const normalised = new Set(forms.map(normalizePhone));
    assert.equal(normalised.size, 1);
    assert.equal([...normalised][0], "+61412345678");
  });

  it("returns null rather than guessing", () => {
    // Null means "don't store, don't text". Falling back to the raw string
    // would let an unusable value into a unique column.
    assert.equal(normalizePhone(""), null);
    assert.equal(normalizePhone(null), null);
    assert.equal(normalizePhone(undefined), null);
    assert.equal(normalizePhone("12345"), null);
    assert.equal(normalizePhone("not a phone"), null);
    assert.equal(normalizePhone("+1"), null);
  });
});

describe("isSmsCapable", () => {
  it("accepts AU mobiles and rejects landlines", () => {
    assert.equal(isSmsCapable("+61412345678"), true);
    // The operator line is a landline — texting it would fail at Twilio.
    assert.equal(isSmsCapable("+61883271534"), false);
    assert.equal(isSmsCapable(null), false);
  });
});

describe("formatForSpeech", () => {
  it("renders a number the agent can read back", () => {
    assert.equal(formatForSpeech("+61412345678"), "0412 345 678");
  });
});
