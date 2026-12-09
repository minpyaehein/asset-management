import { Transform, Type } from "class-transformer";
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from "class-validator";
import { AssetDisposalStatus } from "../entities/asset-disposal.entity";

const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === "string" && value.trim() === "" ? null : value;

export class CreateAssetDisposalDto {
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  @Matches(/^[A-Za-z0-9._-]+$/, {
    message:
      "Disposal ID can contain letters, numbers, dots, underscores, and hyphens only.",
  })
  disposalId?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(100)
  assetTag?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(1000)
  reason?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(150)
  requestedBy?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsDateString()
  date?: string | null;

  @IsEnum(AssetDisposalStatus)
  status!: AssetDisposalStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  assignedUserId?: number | null;
}