import { Injectable } from "@nestjs/common";
import { OrderEventsRepository } from "./order-events.repository";

@Injectable()
export class OrderEventsService {
  constructor(private repository: OrderEventsRepository) {}

  async findByOrderId(orderId: string) {
    return this.repository.findByOrderId(orderId);
  }
}
