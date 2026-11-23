import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SmsService } from "./sms.service";

/**
 * willSend answers "could this text ever arrive", without contacting Twilio.
 *
 * The voice agent used to end every call with "I've sent you a confirmation
 * text" whether or not one was attempted.
 */
function makeService(opts: {
  twilioSid?: string;
  optedOut?: boolean;
}): SmsService {
  const prisma: any = {
    customer: {
      findUnique: async () => (opts.optedOut ? { smsOptOut: true } : null),
    },
  };
  const twilio: any = {};
  const config: any = { get: (k: string) => (k === "TWILIO_ACCOUNT_SID" ? opts.twilioSid : undefined) };
  return new SmsService(prisma, twilio, config);
}

describe("willSend — whether a confirmation text can reach the caller", () => {
  it("says no for an overseas number", async () => {
    // The live call gave +91 9725258283. isSmsCapable matches +614######## only,
    // so the send was declined — and the caller was told it had gone out.
    const svc = makeService({ twilioSid: "AC_test" });
    const r = await svc.willSend("+919725258283");
    assert.equal(r.ok, false);
    assert.equal(r.reason, "not_mobile");
  });

  it("says yes for an Australian mobile when Twilio is configured", async () => {
    const svc = makeService({ twilioSid: "AC_test" });
    const r = await svc.willSend("0412345678");
    assert.equal(r.ok, true, `expected sendable, got ${r.reason}`);
  });

  it("says no when Twilio is not configured", async () => {
    const svc = makeService({});
    const r = await svc.willSend("0412345678");
    assert.equal(r.ok, false);
    assert.equal(r.reason, "twilio_not_configured");
  });

  it("says no for a customer who replied STOP", async () => {
    const svc = makeService({ twilioSid: "AC_test", optedOut: true });
    const r = await svc.willSend("0412345678");
    assert.equal(r.ok, false);
    assert.equal(r.reason, "opted_out");
  });

  it("says no when there is no usable number at all", async () => {
    const svc = makeService({ twilioSid: "AC_test" });
    assert.equal((await svc.willSend(null)).reason, "no_valid_phone");
    assert.equal((await svc.willSend("not a phone")).reason, "no_valid_phone");
  });
});
