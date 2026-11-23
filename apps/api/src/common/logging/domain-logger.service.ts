import { Injectable } from "@nestjs/common";
import { PinoLogger } from "nestjs-pino";

@Injectable()
export class DomainLogger {
  constructor(private readonly logger: PinoLogger) {
    this.logger.setContext(DomainLogger.name);
  }

  log(event: string, payload: Record<string, unknown> = {}) {
    this.logger.info({ event, ...payload }, event);
  }
}
