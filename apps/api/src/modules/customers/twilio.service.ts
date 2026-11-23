import { Injectable, Logger, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

export interface SmsSendResult {
  phone: string;
  name: string;
  status: "sent" | "failed";
  sid?: string;
  error?: string;
}

@Injectable()
export class TwilioService {
  private readonly logger = new Logger(TwilioService.name);

  constructor(private configService: ConfigService) {}

  private getTwilioConfig() {
    const accountSid = this.configService.get<string>("TWILIO_ACCOUNT_SID");
    const authToken = this.configService.get<string>("TWILIO_AUTH_TOKEN");
    const fromNumber = this.configService.get<string>("TWILIO_PHONE_NUMBER");

    if (!accountSid || !authToken || !fromNumber) {
      throw new BadRequestException(
        "Twilio credentials missing. Please configure TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER in apps/api/.env",
      );
    }

    return { accountSid, authToken, fromNumber };
  }

  async sendSingleSms(to: string, body: string, name = "Customer"): Promise<SmsSendResult> {
    const { accountSid, authToken, fromNumber } = this.getTwilioConfig();

    try {
      const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
      const credentials = Buffer.from(`${accountSid}:${authToken}`).toString("base64");

      const params = new URLSearchParams();
      params.append("To", to);
      params.append("From", fromNumber);
      params.append("Body", body);

      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Basic ${credentials}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      });

      const data = await response.json();

      if (!response.ok) {
        this.logger.error(`[Twilio Error] Failed to send SMS to ${to}: ${data.message || response.statusText}`);
        return {
          phone: to,
          name,
          status: "failed",
          error: data.message || `HTTP ${response.status}: ${response.statusText}`,
        };
      }

      this.logger.log(`[Twilio SMS Sent] SID: ${data.sid} to ${to}`);
      return {
        phone: to,
        name,
        status: "sent",
        sid: data.sid,
      };
    } catch (err: any) {
      this.logger.error(`[Twilio Exception] ${err.message}`, err.stack);
      return {
        phone: to,
        name,
        status: "failed",
        error: err.message || "Network exception during Twilio request",
      };
    }
  }

  async sendBulkSms(
    recipients: Array<{ id: string; name: string; phone: string; points?: number }>,
    messageTemplate: string,
  ) {
    // Validate config up front
    this.getTwilioConfig();

    const results: SmsSendResult[] = [];

    for (const recipient of recipients) {
      const personalizedBody = messageTemplate
        .replace(/\{name\}/g, recipient.name || "Customer")
        .replace(/\{points\}/g, String(recipient.points ?? 0));

      const res = await this.sendSingleSms(recipient.phone, personalizedBody, recipient.name);
      results.push(res);
    }

    const successful = results.filter((r) => r.status === "sent").length;
    const failed = results.filter((r) => r.status === "failed").length;

    return {
      total: recipients.length,
      successful,
      failed,
      details: results,
    };
  }
}
