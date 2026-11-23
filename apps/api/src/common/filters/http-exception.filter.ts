import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { MetricsService } from "../../modules/metrics/metrics.service";

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly metricsService?: MetricsService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    if (this.metricsService) {
      this.metricsService.incrementFailedRequests();
    }

    const ctx = host.switchToHttp();
    const request = ctx.getRequest();
    const response = ctx.getResponse();

    const status = this.getStatus(exception);
    const message = this.getMessage(exception, status);
    const code = this.getCode(exception, status, message);

    const body = {
      success: false,
      error: {
        code,
        message,
      },
      requestId: request.requestId ?? request.id,
    };

    if (typeof response.status === "function") {
      response.status(status).send(body);
      return;
    }

    response.code(status).send(body);
  }

  private getStatus(exception: unknown) {
    if (exception instanceof HttpException) {
      return exception.getStatus();
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === "P2002") return HttpStatus.CONFLICT;
      if (exception.code === "P2025") return HttpStatus.NOT_FOUND;
    }

    return HttpStatus.INTERNAL_SERVER_ERROR;
  }

  private getMessage(exception: unknown, status: number) {
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      if (typeof response === "string") return response;
      if (typeof response === "object" && response && "message" in response) {
        const message = (response as { message: string | string[] }).message;
        return Array.isArray(message) ? message.join("; ") : message;
      }
      return exception.message;
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === "P2002") return "Unique constraint violation";
      if (exception.code === "P2025") return "Record not found";
    }

    return status === HttpStatus.INTERNAL_SERVER_ERROR
      ? "Internal server error"
      : "Request failed";
  }

  private getCode(exception: unknown, status: number, message: string) {
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === "P2002") return "CONFLICT";
      if (exception.code === "P2025") return "NOT_FOUND";
    }

    const normalized = message
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toUpperCase();

    if (normalized) return normalized.slice(0, 80);

    return HttpStatus[status] ?? "ERROR";
  }
}
