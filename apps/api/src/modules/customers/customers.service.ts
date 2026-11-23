import { Injectable, NotFoundException, ConflictException, BadRequestException, Logger } from "@nestjs/common";
import { CustomersRepository } from "./customers.repository";
import { TwilioService } from "./twilio.service";
import { RedisService } from "../../infrastructure/redis/redis.service";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";
import { createPaginatedResponse } from "../../common/pagination/paginated-response";
import { CreateCustomerDto } from "./dto/create-customer.dto";
import { UpdateCustomerDto } from "./dto/update-customer.dto";
import { SendBulkSmsDto } from "./dto/send-bulk-sms.dto";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { normalizePhone as sharedNormalizePhone, isSmsCapable } from "../../common/utils/phone";

const CUSTOMER_PHONE_CACHE_PREFIX = "cache:customer:phone:";
const CUSTOMER_CACHE_TTL = 86400; // 24 hours

/**
 * Uses the shared normaliser rather than a local one.
 *
 * This module had its own copy that disagreed with common/utils/phone.ts: for a
 * number with the trunk prefix dropped — "412345678", exactly what a caller
 * reads aloud — it produced "+412345678" instead of "+61412345678". Orders
 * (which use the shared version) and customer records therefore keyed the same
 * person differently, splitting them across rows and losing their loyalty.
 *
 * It also returned "" for junk rather than null, so an unparseable value was
 * stored as an empty phone instead of being rejected.
 */
function normalizePhone(rawPhone: string): string {
  return sharedNormalizePhone(rawPhone) ?? "";
}

@Injectable()
export class CustomersService {
  private readonly logger = new Logger(CustomersService.name);

  constructor(
    private repository: CustomersRepository,
    private twilioService: TwilioService,
    private redis: RedisService,
    private prisma: PrismaService,
  ) {}

  async create(dto: CreateCustomerDto) {
    const phone = normalizePhone(dto.phone);
    const existing = await this.repository.findByPhone(phone);
    if (existing) {
      throw new ConflictException("Customer with this phone number already exists");
    }
    const customer = await this.repository.create({ ...dto, phone });
    await this.redis.set(`${CUSTOMER_PHONE_CACHE_PREFIX}${phone}`, customer, CUSTOMER_CACHE_TTL);
    return customer;
  }

  async findById(id: string) {
    const customer = await this.repository.findById(id);
    if (!customer) {
      throw new NotFoundException("Customer not found");
    }
    return customer;
  }

  async findByPhone(rawPhone: string) {
    const phone = normalizePhone(rawPhone);
    const cacheKey = `${CUSTOMER_PHONE_CACHE_PREFIX}${phone}`;
    const cached = await this.redis.get<any>(cacheKey);
    if (cached) {
      this.logger.log(`[Cache HIT] Voice agent caller ID customer lookup for phone ${phone}`);
      return cached;
    }

    const customer = await this.repository.findByPhone(phone);
    if (!customer) {
      throw new NotFoundException("Customer not found");
    }

    await this.redis.set(cacheKey, customer, CUSTOMER_CACHE_TTL);
    this.logger.log(`[Cache MISS] Loaded customer from database for phone ${phone} and cached in Redis`);

    return customer;
  }

  async findByPhoneOrNull(phone: string) {
    const cacheKey = `${CUSTOMER_PHONE_CACHE_PREFIX}${phone}`;
    const cached = await this.redis.get<any>(cacheKey);
    if (cached) return cached;

    const customer = await this.repository.findByPhone(phone);
    if (customer) {
      await this.redis.set(cacheKey, customer, CUSTOMER_CACHE_TTL);
    }
    return customer;
  }

  async findAll(query: PaginationQueryDto) {
    const { data, total } = await this.repository.findAll(query.page, query.limit);
    return createPaginatedResponse(data, total, query.page, query.limit);
  }

  async update(id: string, dto: UpdateCustomerDto) {
    const current = await this.findById(id);
    if (dto.phone) {
      const existing = await this.repository.findByPhone(dto.phone);
      if (existing && existing.id !== id) {
        throw new ConflictException("Phone number already in use by another customer");
      }
      // Invalidate old phone cache key
      if (current.phone !== dto.phone) {
        await this.redis.del(`${CUSTOMER_PHONE_CACHE_PREFIX}${current.phone}`);
      }
    }

    const updated = await this.repository.update(id, dto);
    await this.redis.set(`${CUSTOMER_PHONE_CACHE_PREFIX}${updated.phone}`, updated, CUSTOMER_CACHE_TTL);
    return updated;
  }

  async delete(id: string) {
    const customer = await this.findById(id);
    await this.redis.del(`${CUSTOMER_PHONE_CACHE_PREFIX}${customer.phone}`);
    return this.repository.delete(id);
  }

  /**
   * Full customer view for the SMS screen, looked up by phone number only.
   *
   * Deliberately keyed on an exact phone number rather than browsable.
   * The dashboard used to list every customer with their number visible, which
   * means an operator idly clicking around is reading personal data for people
   * they have no reason to look at. Requiring the full number means a lookup
   * has to be intentional — you can only see someone you already know.
   */
  async lookupForSms(rawPhone: string) {
    const phone = normalizePhone(rawPhone);
    if (!phone) {
      throw new BadRequestException(
        "Enter the full mobile number including country code, e.g. +61412345678",
      );
    }

    const customer = await this.repository.findByPhone(phone);
    if (!customer) {
      throw new NotFoundException("No customer with that number");
    }

    const [loyalty, orderCount] = await Promise.all([
      this.prisma.loyaltyAccount.findUnique({ where: { customerId: customer.id } }),
      this.prisma.order.count({ where: { customerId: customer.id } }),
    ]);

    return {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      createdAt: customer.createdAt,
      orderCount,
      // null, not 0. An account that does not exist is unknown, not empty —
      // the same distinction the voice agent is required to make out loud.
      loyaltyPoints: loyalty ? Number(loyalty.currentBalance) : null,
      smsOptOut: customer.smsOptOut,
      smsOptOutAt: customer.smsOptOutAt,
      /** Why they can or cannot be texted, in words the operator can act on. */
      smsStatus: customer.smsOptOut
        ? "Opted out — replied STOP. Cannot be messaged."
        : isSmsCapable(customer.phone)
          ? "Can receive SMS"
          : "Not a mobile number — SMS will not deliver",
    };
  }

  /**
   * How many customers match a loyalty-point filter, WITHOUT returning them.
   *
   * The bulk screen needs an audience size to make a decision; it does not need
   * names and phone numbers on screen to do that. Returning a count keeps the
   * personal data out of the browser entirely.
   */
  async audienceByLoyalty(filter: { minPoints?: number; maxPoints?: number }) {
    const accounts = await this.prisma.loyaltyAccount.findMany({
      select: { customerId: true, currentBalance: true },
    });

    const inRange = accounts.filter((a) => {
      const pts = Number(a.currentBalance);
      if (filter.minPoints !== undefined && pts < filter.minPoints) return false;
      if (filter.maxPoints !== undefined && pts > filter.maxPoints) return false;
      return true;
    });

    const ids = inRange.map((a) => a.customerId);
    if (ids.length === 0) return { matched: 0, reachable: 0, optedOut: 0, recipientIds: [] };

    const customers = await this.prisma.customer.findMany({
      where: { id: { in: ids } },
      select: { id: true, phone: true, smsOptOut: true },
    });

    const optedOut = customers.filter((c) => c.smsOptOut);
    const reachable = customers.filter((c) => !c.smsOptOut && isSmsCapable(c.phone));

    return {
      matched: customers.length,
      reachable: reachable.length,
      optedOut: optedOut.length,
      /** Ids only — no names, no numbers. Enough to send, not enough to browse. */
      recipientIds: reachable.map((c) => c.id),
    };
  }

  async sendBulkSms(dto: SendBulkSmsDto) {
    const customers = await this.repository.findByIds(dto.recipientIds);
    if (!customers || customers.length === 0) {
      throw new NotFoundException("No valid customer recipients found");
    }

    // Opt-out is enforced HERE, not left to the caller.
    //
    // This previously texted every id it was handed, including customers who
    // had replied STOP. Marketing is exactly the category people opt out of,
    // and continuing to send after a STOP is the compliance failure, not a
    // nicety. The suppression list is useless if the one bulk path skips it.
    const suppressed = customers.filter((c) => c.smsOptOut);
    const sendable = customers.filter((c) => !c.smsOptOut);

    if (suppressed.length > 0) {
      this.logger.log(
        `Bulk SMS: suppressed ${suppressed.length} of ${customers.length} recipient(s) who opted out`,
      );
    }

    if (sendable.length === 0) {
      return {
        total: customers.length,
        successful: 0,
        failed: 0,
        suppressed: suppressed.length,
        details: [],
      };
    }

    const recipients = sendable.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      points: 100,
    }));

    const result = await this.twilioService.sendBulkSms(recipients, dto.message);

    // Report suppressions so the operator sees why the number sent is lower
    // than the number selected, rather than assuming a delivery failure.
    return { ...result, total: customers.length, suppressed: suppressed.length };
  }
}
