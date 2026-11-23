import { Body, Controller, Header, Headers, Post, Req, ForbiddenException, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiTags, ApiOperation, ApiExcludeEndpoint } from "@nestjs/swagger";
import { createHmac } from "node:crypto";
import { Public } from "../../common/decorators/public.decorator";
import { SmsService } from "./sms.service";

/**
 * Only the parts of the request the signature check needs. `fastify` is a
 * transitive dep of @nestjs/platform-fastify rather than a direct one, so a
 * structural type avoids adding a dependency just for a type import.
 */
interface SignedRequest {
  headers: Record<string, string | string[] | undefined>;
  protocol: string;
  url: string;
}

@ApiTags("SMS")
@Controller("sms")
export class SmsController {
  private readonly logger = new Logger(SmsController.name);

  constructor(
    private readonly smsService: SmsService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Verifies Twilio's request signature.
   *
   * This endpoint is public — it has to be, Twilio can't hold a JWT — and it
   * mutates a customer's contactability. Without signature checking, anyone who
   * finds the URL can opt any customer out of their order confirmations, or
   * opt a customer back IN after they asked to stop, which is the compliance
   * problem rather than just a nuisance.
   *
   * Algorithm: HMAC-SHA1 over (full URL + each POST param sorted by key,
   * concatenated as key+value), keyed by the Twilio auth token, base64.
   */
  private verifySignature(
    req: SignedRequest,
    signature: string | undefined,
    params: Record<string, string>,
  ): boolean {
    const authToken = this.config.get<string>("TWILIO_AUTH_TOKEN");
    if (!authToken) return false;
    if (!signature) return false;

    // Behind a reverse proxy the protocol/host on the socket is wrong; Twilio
    // signed the public URL, so rebuild it from the forwarded headers.
    const proto = (req.headers["x-forwarded-proto"] as string) ?? req.protocol;
    const host = (req.headers["x-forwarded-host"] as string) ?? req.headers.host as string;
    const url = `${proto}://${host}${req.url}`;

    const payload = Object.keys(params)
      .sort()
      .reduce((acc, key) => acc + key + params[key], url);

    const expected = createHmac("sha1", authToken).update(Buffer.from(payload, "utf-8")).digest("base64");

    // Length-safe comparison without leaking timing on the common path.
    if (expected.length !== signature.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    return diff === 0;
  }

  @Public()
  @Post("inbound")
  @ApiExcludeEndpoint()
  @ApiOperation({ summary: "Twilio inbound SMS webhook — handles STOP/START keywords" })
  // TwiML is XML. Without this Nest serialises the string as JSON and Twilio
  // logs a content-type error on every inbound message.
  @Header("Content-Type", "text/xml")
  async inbound(
    @Req() req: SignedRequest,
    @Headers("x-twilio-signature") signature: string,
    @Body() body: Record<string, string>,
  ) {
    if (!this.verifySignature(req, signature, body ?? {})) {
      this.logger.warn("Rejected inbound SMS webhook with an invalid Twilio signature");
      throw new ForbiddenException("Invalid Twilio signature");
    }

    const action = await this.smsService.handleInboundKeyword(body.From, body.Body);
    const brandName = (await this.smsService.getBrandName?.()) || "our store";

    // Twilio expects TwiML. An opt-out confirmation is the one message you are
    // still expected to send after STOP; anything else stays silent.
    const reply =
      action === "opted_out"
        ? `You've been unsubscribed from ${brandName} messages. Reply START to resubscribe.`
        : action === "opted_in"
          ? `You're resubscribed to ${brandName} order updates. Reply STOP to opt out.`
          : null;

    return reply
      ? `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${reply}</Message></Response>`
      : `<?xml version="1.0" encoding="UTF-8"?><Response></Response>`;
  }
}
