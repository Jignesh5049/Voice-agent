import { IsString, IsOptional } from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";

export class RefreshTokenDto {
  /**
   * Optional: browser clients send the refresh token as an httpOnly cookie,
   * not in the body. Non-browser clients (voice agent / MCP) that hold the
   * token directly may still pass it here.
   */
  @ApiPropertyOptional({ description: "Refresh token, for non-browser clients. Browsers use the httpOnly cookie instead." })
  @IsString()
  @IsOptional()
  refreshToken?: string;
}
