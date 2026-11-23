import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { ForbiddenException } from "@nestjs/common";
import { SmsController } from "./sms.controller";

const AUTH_TOKEN = "test_auth_token_abc123";
const URL_BASE = "https://api.example.com/api/v1/sms/inbound";

/** Twilio's real algorithm: HMAC-SHA1 over url + each param sorted by key. */
function sign(url: string, params: Record<string, string>, token = AUTH_TOKEN): string {
  const payload = Object.keys(params)
    .sort()
    .reduce((acc, k) => acc + k + params[k], url);
  return createHmac("sha1", token).update(Buffer.from(payload, "utf-8")).digest("base64");
}

function makeController(opts: { authToken?: string | undefined } = {}) {
  const actions: Array<{ from: string; body: string }> = [];
  const smsService: any = {
    handleInboundKeyword: async (from: string, body: string) => {
      actions.push({ from, body });
      const k = (body ?? "").trim().toLowerCase();
      if (["stop", "unsubscribe", "cancel"].includes(k)) return "opted_out";
      if (["start", "unstop"].includes(k)) return "opted_in";
      return "ignored";
    },
  };
  const config: any = {
    get: (key: string) =>
      key === "TWILIO_AUTH_TOKEN"
        ? ("authToken" in opts ? opts.authToken : AUTH_TOKEN)
        : undefined,
  };
  return { controller: new SmsController(smsService, config), actions };
}

/** A request shaped the way it arrives behind the reverse proxy. */
function req(params: Record<string, string>) {
  return {
    headers: {
      "x-forwarded-proto": "https",
      "x-forwarded-host": "api.example.com",
      host: "internal:3000",
    },
    protocol: "http",
    url: "/api/v1/sms/inbound",
  } as any;
}

describe("SmsController inbound webhook", () => {
  it("records an opt-out for a correctly signed STOP", async () => {
    const { controller, actions } = makeController();
    const body = { From: "+61412345678", Body: "STOP", MessageSid: "SM1" };
    const res = await controller.inbound(req(body), sign(URL_BASE, body), body);

    assert.equal(actions.length, 1);
    assert.equal(actions[0].body, "STOP");
    assert.match(res, /unsubscribed/i);
    assert.match(res, /^<\?xml/, "Twilio expects TwiML");
  });

  it("rejects a request with no signature", async () => {
    const { controller, actions } = makeController();
    const body = { From: "+61412345678", Body: "STOP" };
    await assert.rejects(
      () => controller.inbound(req(body), undefined as any, body),
      (e: any) => e instanceof ForbiddenException,
    );
    assert.equal(actions.length, 0, "an unsigned request must not mutate anything");
  });

  it("rejects a signature computed with the wrong auth token", async () => {
    // i.e. somebody who found the URL and guessed at the algorithm.
    const { controller, actions } = makeController();
    const body = { From: "+61412345678", Body: "STOP" };
    await assert.rejects(
      () => controller.inbound(req(body), sign(URL_BASE, body, "not_the_real_token"), body),
      (e: any) => e instanceof ForbiddenException,
    );
    assert.equal(actions.length, 0);
  });

  it("rejects a tampered body even with a valid signature for different params", async () => {
    // Signature is valid for the ORIGINAL params; the delivered body differs.
    // Without this, an attacker could replay a legitimate signature against a
    // substituted phone number and opt out anyone they liked.
    const { controller, actions } = makeController();
    const original = { From: "+61412345678", Body: "STOP" };
    const tampered = { From: "+61499999999", Body: "STOP" };
    await assert.rejects(
      () => controller.inbound(req(tampered), sign(URL_BASE, original), tampered),
      (e: any) => e instanceof ForbiddenException,
    );
    assert.equal(actions.length, 0);
  });

  it("fails closed when TWILIO_AUTH_TOKEN is not configured", async () => {
    // No token means no way to verify. Accepting the request would let anyone
    // who found the URL opt customers in or out.
    const { controller, actions } = makeController({ authToken: undefined });
    const body = { From: "+61412345678", Body: "STOP" };
    await assert.rejects(
      () => controller.inbound(req(body), sign(URL_BASE, body), body),
      (e: any) => e instanceof ForbiddenException,
    );
    assert.equal(actions.length, 0);
  });

  it("confirms an opt-in on START", async () => {
    const { controller } = makeController();
    const body = { From: "+61412345678", Body: "START" };
    const res = await controller.inbound(req(body), sign(URL_BASE, body), body);
    assert.match(res, /resubscribed/i);
  });

  it("stays silent for an ordinary reply", async () => {
    // Auto-replying to every inbound message would be spam.
    const { controller } = makeController();
    const body = { From: "+61412345678", Body: "is my order ready?" };
    const res = await controller.inbound(req(body), sign(URL_BASE, body), body);
    assert.match(res, /<Response><\/Response>/);
  });
});
