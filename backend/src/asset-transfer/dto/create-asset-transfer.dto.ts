import { Transform } from "class-transformer";
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { TransferStatus } from "../entities/asset-transfer.entity";

const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === "string" && value.trim() === "" ? null : value;
const trimText = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export class CreateAssetTransferDto {
  @Transform(trimText)
  @IsString()
  @IsNotEmpty({ message: "Asset Tag is required." })
  @MaxLength(100)
  assetTag!: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(150)
  fromLocation?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(150)
  toLocation?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(150)
  requestedBy?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsDateString()
  date?: string | null;

  @IsEnum(TransferStatus)
  status!: TransferStatus;
}
