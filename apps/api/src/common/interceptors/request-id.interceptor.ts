import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Observable } from "rxjs";
import { randomUUID } from "node:crypto";

@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest();
    const response = http.getResponse();
    const incoming = request.headers?.["x-request-id"];
    const requestId = Array.isArray(incoming) ? incoming[0] : incoming;
    const resolvedRequestId = requestId || request.id || randomUUID();

    request.requestId = resolvedRequestId;
    request.id = resolvedRequestId;

    if (typeof response.header === "function") {
      response.header("X-Request-ID", resolvedRequestId);
    } else if (typeof response.setHeader === "function") {
      response.setHeader("X-Request-ID", resolvedRequestId);
    }

    return next.handle();
  }
}
