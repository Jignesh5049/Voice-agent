import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller";

@Module({
  controllers: [HealthController],
})
export class HealthModule {}

// Health check controller — only health check endpoint, no business logic
export { HealthController } from "./health.controller";