import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { TwilioService } from "../customers/twilio.service";
import { normalizePhone, isSmsCapable } from "../../common/utils/phone";

/**
 * Keywords Twilio itself recognises for opt-out/opt-in. We mirror them so our
 * own suppression list stays in sync with Twilio's — relying on Twilio alone
 * means our DB thinks a customer is reachable when they are not.
 */
const STOP_WORDS = new Set(["stop", "stopall", "unsubscribe", "cancel", "end", "quit", "revoke", "optout"]);
const START_WORDS = new Set(["start", "yes", "unstop", "optin"]);

export type OptOutAction = "opted_out" | "opted_in" | "ignored";

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly twilio: TwilioService,
    private readonly config: ConfigService,
  ) {}

  /** Every outbound message must carry an opt-out instruction. */
  private withOptOutFooter(body: string): string {
    return `${body}\n\nReply STOP to opt out.`;
  }

  async getBrandContext(): Promise<{ name: string; appUrl: string }> {
    const fallbackUrl = (this.config.get<string>("CUSTOMER_APP_URL") || "http://localhost:3001").replace(/\/+$/, "");
    try {
      const restaurant: any = await (this.prisma as any)?.restaurant?.findFirst?.({
        include: { branding: { select: { businessName: true, customDomain: true } } },
      });
      const name = restaurant?.branding?.businessName || restaurant?.name || "our store";
      const customDomain = restaurant?.branding?.customDomain;
      const appUrl = customDomain
        ? `https://${String(customDomain).replace(/^https?:\/\//, "").replace(/\/+$/, "")}`
        : fallbackUrl;
      return { name, appUrl };
    } catch {
      return { name: "our store", appUrl: fallbackUrl };
    }
  }

  async getBrandName(): Promise<string> {
    const ctx = await this.getBrandContext();
    return ctx.name;
  }

  /**
   * True if we are allowed to text this number right now.
   * An unknown number (no customer record) is allowed — they have not opted out.
   */
  async canSend(e164: string): Promise<boolean> {
    const customer = await this.prisma.customer.findUnique({
      where: { phone: e164 },
      select: { smsOptOut: true },
    });
    return !customer?.smsOptOut;
  }

  /**
   * Whether a confirmation text can possibly reach this number, decided without
   * contacting Twilio.
   *
   * The actual send is fire-and-forget, so at checkout time nobody knows whether
   * the carrier accepted it — but these four cases are knowable immediately and
   * cover every "it was never going to arrive" outcome. The voice agent needs
   * that, because it used to promise "I've sent you a confirmation text" on
   * every order. An overseas number is the easiest way to see it: isSmsCapable
   * only matches +614########, so a caller giving a +91 mobile was told a text
   * was on its way that the code had already declined to send.
   */
  async willSend(phone: string | null | undefined): Promise<{ ok: boolean; reason?: string }> {
    const e164 = normalizePhone(phone);
    if (!e164) return { ok: false, reason: "no_valid_phone" };
    if (!isSmsCapable(e164)) return { ok: false, reason: "not_mobile" };
    if (!this.config.get<string>("TWILIO_ACCOUNT_SID")) {
      return { ok: false, reason: "twilio_not_configured" };
    }
    if (!(await this.canSend(e164))) return { ok: false, reason: "opted_out" };
    return { ok: true };
  }

  /**
   * Sends the order confirmation. Never throws — an SMS failure must not roll
   * back or fail an order that is already in the kitchen.
   */
  async sendOrderConfirmation(input: {
    phone: string | null | undefined;
    customerName: string;
    orderNumber: string;
    total: number | string;
    estimatedPrepMinutes: number;
    type: string;
  }): Promise<{ sent: boolean; reason?: string }> {
    try {
      const e164 = normalizePhone(input.phone);
      if (!e164) return { sent: false, reason: "no_valid_phone" };
      if (!isSmsCapable(e164)) return { sent: false, reason: "not_mobile" };

      if (!this.config.get<string>("TWILIO_ACCOUNT_SID")) {
        return { sent: false, reason: "twilio_not_configured" };
      }

      if (!(await this.canSend(e164))) {
        this.logger.log(`Suppressed order SMS to ${e164} — customer opted out`);
        return { sent: false, reason: "opted_out" };
      }

      const total = typeof input.total === "string" ? input.total : input.total.toFixed(2);
      const verb = input.type === "DELIVERY" ? "Delivery" : "Pickup";
      const { name: brandName, appUrl } = await this.getBrandContext();
      const trackingUrl = `${appUrl}/track/${encodeURIComponent(input.orderNumber)}`;
      const body = this.withOptOutFooter(
        `${brandName}: thanks ${input.customerName}! Order ${input.orderNumber} confirmed. ` +
          `Total $${total}. ${verb} in about ${input.estimatedPrepMinutes} minutes. ` +
          `Track it: ${trackingUrl}`,
      );

      const result = await this.twilio.sendSingleSms(e164, body, input.customerName);
      if (result.status !== "sent") {
        this.logger.warn(`Order SMS failed for ${input.orderNumber}: ${result.error}`);
        return { sent: false, reason: result.error };
      }
      return { sent: true };
    } catch (err: any) {
      // Deliberately swallowed: the order is real regardless of the text.
      this.logger.error(`Order SMS threw for ${input.orderNumber}: ${err?.message}`, err?.stack);
      return { sent: false, reason: err?.message ?? "exception" };
    }
  }

  /**
   * Applies an inbound keyword. Returns what happened so the webhook can reply
   * with the right confirmation — the opt-in confirmation is the one message a
   * carrier still expects you to send after a STOP.
   */
  async handleInboundKeyword(fromRaw: string, bodyRaw: string): Promise<OptOutAction> {
    const e164 = normalizePhone(fromRaw);
    if (!e164) return "ignored";

    const keyword = (bodyRaw ?? "").trim().toLowerCase().replace(/[^a-z]/g, "");

    if (STOP_WORDS.has(keyword)) {
      await this.prisma.customer.updateMany({
        where: { phone: e164 },
        data: { smsOptOut: true, smsOptOutAt: new Date() },
      });
      this.logger.log(`SMS opt-out recorded for ${e164}`);
      return "opted_out";
    }

    if (START_WORDS.has(keyword)) {
      await this.prisma.customer.updateMany({
        where: { phone: e164 },
        data: { smsOptOut: false, smsOptOutAt: null },
      });
      this.logger.log(`SMS opt-in recorded for ${e164}`);
      return "opted_in";
    }

    return "ignored";
  }
}
