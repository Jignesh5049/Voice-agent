import { IsString, IsNotEmpty, IsOptional, IsBoolean, MaxLength } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class ImportMenuDto {
  @ApiProperty({
    description:
      "Raw CSV. Header row required, with at least: category, name, price. " +
      "Optional: description, available, imageUrl.",
  })
  @IsString()
  @IsNotEmpty()
  // A menu is a few hundred rows at most. The cap stops a mis-selected file
  // from turning into a multi-megabyte parse on the request thread.
  @MaxLength(1_000_000, { message: "CSV is too large (max ~1MB)" })
  csv!: string;

  @ApiPropertyOptional({
    description:
      "Optional modifier CSV, one row per OPTION: groupId, groupName, required, " +
      "minSelections, maxSelections, groupOrder, modifierName, priceAdjustment, " +
      "modifierOrder. Rows sharing a groupId form one group. Required when any " +
      "item row names a group in its modifierGroups column.",
  })
  @IsString()
  @IsOptional()
  @MaxLength(1_000_000, { message: "Modifier CSV is too large (max ~1MB)" })
  modifiersCsv?: string;

  @ApiPropertyOptional({
    description:
      "Defaults to TRUE. Only an explicit false writes to the database — the " +
      "safe outcome is the one you get by omitting this.",
    default: true,
  })
  @IsBoolean()
  @IsOptional()
  dryRun?: boolean;
}
