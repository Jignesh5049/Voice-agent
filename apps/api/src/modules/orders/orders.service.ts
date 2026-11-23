import { storeDayBounds } from "../../common/store-time";
import { Injectable, NotFoundException, BadRequestException, ConflictException } from "@nestjs/common";
import { OrderStatus, PaymentStatus, OrderSource, EventType, OrderPriority } from "@prisma/client";
import { PrismaService } from "../../infrastructure/database/prisma.service";
import { CustomersService } from "../customers/customers.service";
import { MenuService } from "../menu/menu.service";
import { LoyaltyService } from "../loyalty/loyalty.service";
import { DomainLogger } from "../../common/logging/domain-logger.service";
import { OrdersQueryDto } from "./dto/orders-query.dto";
import { createPaginatedResponse } from "../../common/pagination/paginated-response";
import { OrdersRepository } from "./orders.repository";
import { OrderEventsRepository } from "./order-events.repository";
import { CreateOrderDto } from "./dto/create-order.dto";
import { EventsGateway } from "../events/events.gateway";
import { SmsService } from "../sms/sms.service";
import { PrintingService } from "../printing/printing.service";
import { normalizePhone } from "../../common/utils/phone";

/**
 * Shop decision: no tax is added on top of the menu price. Menu prices are
 * the final price the caller pays.
 */
const TAX_RATE = Number(process.env.ORDER_TAX_RATE ?? 0);

@Injectable()
export class OrdersService {
  constructor(
    private repository: OrdersRepository,
    private menuService: MenuService,
    private customersService: CustomersService,
    private orderEventsRepository: OrderEventsRepository,
    private loyaltyService: LoyaltyService,
    private domainLogger: DomainLogger,
    private prisma: PrismaService,
    private eventsGateway: EventsGateway,
    private smsService: SmsService,
    private printingService: PrintingService,
  ) {}

  async create(dto: CreateOrderDto) {
    // Idempotency: a client that retried after a timeout gets the original
    // order back rather than a second one. Checked before any work so a retry
    // is cheap, and enforced again by the unique index below in case two
    // retries race.
    if (dto.idempotencyKey) {
      const existing = await this.prisma.order.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
      });
      if (existing) {
        this.domainLogger.log("ORDER_CREATE_DEDUPED", {
          orderId: existing.id,
          orderNumber: existing.orderNumber,
          idempotencyKey: dto.idempotencyKey,
        });
        return this.repository.findById(existing.id);
      }
    }

    // A caller reading their number aloud drops the trunk prefix; the dashboard
    // stores it with one. Normalising here keeps Customer.phone (unique) from
    // splitting one person across several records — and an un-normalised number
    // cannot receive the confirmation SMS at all.
    const normalizedPhone = normalizePhone(dto.customerPhone);

    const MAX_ITEM_QUANTITY = 50;
    for (const item of dto.items) {
      if (item.quantity > MAX_ITEM_QUANTITY) {
        throw new BadRequestException(
          `Quantity ${item.quantity} exceeds the maximum of ${MAX_ITEM_QUANTITY} per item. ` +
            `Please call the store directly for bulk orders.`,
        );
      }
    }

    // Resolve customer (outside transaction — acceptable side-effect)
    let customerId: string | undefined;
    let customerName = dto.customerName;
    let customerPhone = normalizedPhone ?? dto.customerPhone;

    if (normalizedPhone) {
      let customer = await this.customersService.findByPhoneOrNull(normalizedPhone);
      if (!customer) {
        try {
          customer = await this.customersService.create({
            name: dto.customerName,
            phone: normalizedPhone,
          });
        } catch (err) {
          if (err instanceof ConflictException) {
            customer = await this.customersService.findByPhoneOrNull(normalizedPhone);
          } else {
            throw err;
          }
        }
      }
      if (customer) {
        customerId = customer.id;
        customerName = customer.name;
        customerPhone = customer.phone;
      }
    }

    // Process order items with menu validation
    const processedItems = await Promise.all(
      dto.items.map(async (itemDto) => {
        const menuItem = await this.menuService.getMenuItem(itemDto.menuItemId);

        if (!menuItem.isAvailable) {
          throw new BadRequestException(`Menu item ${menuItem.name} is not available`);
        }

        const modifierMap = new Map<
          string,
          { name: string; priceAdjustment: number; groupId: string; isAvailable: boolean }
        >();
        const groupMap = new Map<
          string,
          { id: string; name: string; required: boolean; minSelections: number; maxSelections: number }
        >();

        for (const mg of menuItem.modifierGroups) {
          const group = mg.modifierGroup;
          groupMap.set(group.id, {
            id: group.id,
            name: group.name,
            required: group.required,
            minSelections: group.minSelections,
            maxSelections: group.maxSelections,
          });
          for (const mod of group.modifiers) {
            modifierMap.set(mod.id, {
              name: mod.name,
              priceAdjustment: Number(mod.priceAdjustment),
              groupId: group.id,
              isAvailable: mod.isAvailable,
            });
          }
        }

        const selectionByGroup = new Map<string, number>();
        const modifierSnapshots: Array<{
          modifierId: string;
          modifierName: string;
          priceAdjustment: number;
          quantity: number;
        }> = [];

        for (const sel of itemDto.modifierSelections ?? []) {
          const modifier = modifierMap.get(sel.modifierId);
          if (!modifier) {
            throw new BadRequestException(
              `Modifier ${sel.modifierId} does not belong to menu item ${menuItem.name}`,
            );
          }
          if (!modifier.isAvailable) {
            throw new BadRequestException(
              `Modifier ${modifier.name} is not available`,
            );
          }

          selectionByGroup.set(
            modifier.groupId,
            (selectionByGroup.get(modifier.groupId) ?? 0) + sel.quantity,
          );

          modifierSnapshots.push({
            modifierId: sel.modifierId,
            modifierName: modifier.name,
            priceAdjustment: modifier.priceAdjustment,
            quantity: sel.quantity,
          });
        }

        for (const [groupId, group] of groupMap) {
          const qty = selectionByGroup.get(groupId) ?? 0;
          if (group.required && qty < group.minSelections) {
            throw new BadRequestException(
              `Modifier group "${group.name}" requires at least ${group.minSelections} selections`,
            );
          }
          if (qty > group.maxSelections) {
            throw new BadRequestException(
              `Modifier group "${group.name}" allows at most ${group.maxSelections} selections`,
            );
          }
        }

        const basePrice = Number(menuItem.price);
        const modifierAdjustment = modifierSnapshots.reduce(
          (sum, m) => sum + m.priceAdjustment * m.quantity,
          0,
        );
        const unitPrice = basePrice + modifierAdjustment;
        const totalPrice = unitPrice * itemDto.quantity;

        return {
          menuItemId: menuItem.id,
          menuItemName: menuItem.name,
          unitPrice,
          quantity: itemDto.quantity,
          totalPrice,
          notes: itemDto.notes,
          modifiers: modifierSnapshots,
        };
      }),
    );

    const subtotal = processedItems.reduce((sum, item) => sum + item.totalPrice, 0);
    const tax = Math.round(subtotal * TAX_RATE * 100) / 100;
    const total = subtotal + tax;

    // Atomic order creation + event
    const result = await this.prisma.$transaction(async (tx) => {
      const order = await this.repository.create({
        customerId,
        customerName,
        customerPhone,
        type: dto.type,
        status: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.UNPAID,
        source: dto.source ?? OrderSource.CASHIER,
        priority: dto.priority ?? OrderPriority.NORMAL,
        estimatedPrepMinutes: dto.estimatedPrepMinutes ?? 15,
        subtotal,
        tax,
        total,
        notes: dto.notes,
        idempotencyKey: dto.idempotencyKey,
        items: {
          create: processedItems.map((item) => ({
            menuItemId: item.menuItemId,
            menuItemName: item.menuItemName,
            unitPrice: item.unitPrice,
            quantity: item.quantity,
            totalPrice: item.totalPrice,
            notes: item.notes,
            modifiers: {
              create: item.modifiers,
            },
          })),
        },
      }, tx);

      await this.orderEventsRepository.create(
        {
          orderId: order.id,
          type: EventType.ORDER_CREATED,
          newValue: OrderStatus.PENDING,
          actor: "system",
        },
        tx,
      );

      this.domainLogger.log("ORDER_CREATED", {
        orderId: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        total: order.total,
      });

      return order;
    });

    this.eventsGateway.emitOrderCreated(result as unknown as Record<string, unknown>);

    // Fire-and-forget: the order is committed and in the kitchen. A carrier
    // outage must not surface as a failed order to a caller who is about to
    // hang up. sendOrderConfirmation never throws, but catch anyway so an
    // unhandled rejection can't take the process down.
    // Decided before the send so the caller can be told the truth. The send
    // itself stays fire-and-forget below; this only answers "could it ever
    // arrive", which is knowable without touching Twilio.
    const smsOutlook = await this.smsService
      .willSend(result.customerPhone)
      .catch(() => ({ ok: false, reason: "check_failed" as string | undefined }));

    void this.smsService
      .sendOrderConfirmation({
        phone: result.customerPhone,
        customerName: result.customerName,
        orderNumber: result.orderNumber,
        total: String(result.total),
        estimatedPrepMinutes: result.estimatedPrepMinutes,
        type: result.type,
      })
      .catch(() => undefined);

    // Kitchen ticket, same fire-and-forget contract as the SMS. A printer that
    // is unplugged or out of paper becomes a retryable PENDING job the kitchen
    // can see, never a failed order.
    void this.printingService.queueOrderTicket(result.id).catch(() => undefined);

    return {
      ...result,
      smsWillSend: smsOutlook.ok,
      smsSkippedReason: smsOutlook.ok ? undefined : smsOutlook.reason,
    };
  }

  async findById(id: string) {
    const order = await this.repository.findById(id);
    if (!order) {
      throw new NotFoundException("Order not found");
    }
    return order;
  }

  async findAll(query: OrdersQueryDto) {
    const day = query.period === "today" ? storeDayBounds() : undefined;
    const { data, total } = await this.repository.findAll(query.page, query.limit, {
      search: query.search,
      status: query.status,
      type: query.type,
      from: day?.start ?? (query.from ? new Date(query.from) : undefined),
      to: day ? new Date(day.end.getTime() - 1) : (query.to ? new Date(query.to) : undefined),
    });
    return createPaginatedResponse(data, total, query.page, query.limit);
  }

  /**
   * Public order lookup for the customer-facing tracking link. The phone
   * number is the only credential — it must match the number the order was
   * placed under, not just be a valid phone. Same NotFoundException either
   * way so a wrong guess can't be used to confirm an order number exists.
   */
  async trackOrder(orderNumber: string, phone: string) {
    const order = await this.repository.findByOrderNumber(orderNumber.trim().toUpperCase());
    const givenPhone = normalizePhone(phone);
    const orderPhone = normalizePhone(order?.customerPhone ?? null);

    if (!order || !givenPhone || !orderPhone || givenPhone !== orderPhone) {
      throw new NotFoundException("We couldn't find that order. Check your order number and phone number.");
    }

    const events = await this.orderEventsRepository.findByOrderId(order.id);

    return {
      order,
      events,
      canDownloadReceipt: order.status === OrderStatus.COMPLETED,
    };
  }

  async updateStatus(id: string, dto: { status: OrderStatus; expectedVersion?: number }) {
    const order = await this.findById(id);
    const previousStatus = order.status;

    this.assertStatusTransition(previousStatus, dto.status);

    const targetVersion = dto.expectedVersion ?? order.version;

    const result = await this.prisma.$transaction(async (tx) => {
      let updated = await this.repository.updateStatus(id, dto.status, targetVersion, tx);
      if (!updated) {
        updated = await this.repository.updateStatus(id, dto.status, order.version, tx);
      }
      if (!updated) {
        throw new ConflictException("Order version conflict");
      }
      await this.orderEventsRepository.create(
        {
          orderId: id,
          type: EventType.STATUS_CHANGED,
          previousValue: previousStatus,
          newValue: dto.status,
          actor: "system",
        },
        tx,
      );
      this.domainLogger.log("ORDER_STATUS_CHANGED", {
        orderId: id,
        previousStatus,
        newStatus: dto.status,
        version: updated.version,
      });

      if (
        dto.status === OrderStatus.COMPLETED &&
        updated.paymentStatus === PaymentStatus.PAID &&
        updated.customerId
      ) {
        await this.loyaltyService.processOrderCompletion(updated, tx);
      }
      return updated;
    });

    this.eventsGateway.emitOrderStatusChanged({
      orderId: id,
      orderNumber: result.orderNumber,
      previousStatus,
      newStatus: dto.status,
    });
    return result;
  }

  async updatePaymentStatus(id: string, dto: { status: PaymentStatus; expectedVersion?: number }) {
    const order = await this.findById(id);
    const previousPaymentStatus = order.paymentStatus;
    const eventType = EventType.PAYMENT_STATUS_CHANGED;

    const targetVersion = dto.expectedVersion ?? order.version;

    const result = await this.prisma.$transaction(async (tx) => {
      let updated = await this.repository.updatePaymentStatus(id, dto.status, targetVersion, tx);
      if (!updated) {
        updated = await this.repository.updatePaymentStatus(id, dto.status, order.version, tx);
      }
      if (!updated) {
        throw new ConflictException("Order version conflict");
      }
      await this.orderEventsRepository.create(
        {
          orderId: id,
          type: eventType,
          previousValue: previousPaymentStatus,
          newValue: dto.status,
          actor: "system",
        },
        tx,
      );
      this.domainLogger.log("PAYMENT_STATUS_CHANGED", {
        orderId: id,
        previousPaymentStatus,
        newPaymentStatus: dto.status,
        version: updated.version,
      });

      if (
        dto.status === PaymentStatus.PAID &&
        updated.status === OrderStatus.COMPLETED &&
        updated.customerId
      ) {
        await this.loyaltyService.processOrderCompletion(updated, tx);
      }
      return updated;
    });

    this.eventsGateway.emitPaymentStatusChanged({
      orderId: id,
      orderNumber: result.orderNumber,
      previousStatus: previousPaymentStatus,
      newStatus: dto.status,
    });
    return result;
  }

  async cancel(id: string) {
    const order = await this.findById(id);
    const previousStatus = order.status;

    return this.prisma.$transaction(async (tx) => {
      if (order.status === OrderStatus.COMPLETED) {
        throw new ConflictException("Completed orders cannot be cancelled");
      }
      if (order.status === OrderStatus.CANCELLED) {
        return order;
      }

      const updated = await this.repository.updateStatus(id, OrderStatus.CANCELLED, order.version, tx);
      if (!updated) {
        throw new ConflictException("Order version conflict");
      }
      await this.orderEventsRepository.create(
        {
          orderId: id,
          type: EventType.ORDER_CANCELLED,
          previousValue: previousStatus,
          newValue: OrderStatus.CANCELLED,
          actor: "system",
        },
        tx,
      );
      this.domainLogger.log("ORDER_CANCELLED", {
        orderId: id,
        previousStatus,
        version: updated.version,
      });

      return updated;
    });
  }

  private assertStatusTransition(current: OrderStatus, next: OrderStatus) {
    if (current === next) {
      return;
    }

    const validStatuses = Object.values(OrderStatus);
    if (!validStatuses.includes(next)) {
      throw new ConflictException(`Invalid order status transition: ${current} -> ${next}`);
    }
  }
}
