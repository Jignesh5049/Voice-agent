import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";

@Injectable()
export class AiApiKeyGuard implements CanActivate {
  constructor(private configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const apiKey = request.headers["x-ai-api-key"];
    const expectedKey = this.configService.get<string>("AI_API_KEY");

    if (!apiKey) {
      throw new UnauthorizedException("Missing X-AI-API-Key header");
    }

    if (apiKey !== expectedKey) {
      throw new UnauthorizedException("Invalid AI API Key");
    }

    return true;
  }
}
