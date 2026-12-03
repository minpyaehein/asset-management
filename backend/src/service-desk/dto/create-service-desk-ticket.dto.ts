import { Transform } from "class-transformer";
import {
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import {
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from "../entities/service-desk-ticket.entity";

const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === "string" && value.trim() === "" ? null : value;

const trimText = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export class CreateServiceDeskTicketDto {
  @Transform(trimText)
  @IsString()
  @IsNotEmpty({ message: "Requester is required." })
  @MaxLength(150)
  requester!: string;

  @IsEnum(TicketCategory)
  category!: TicketCategory;

  @IsEnum(TicketPriority)
  priority!: TicketPriority;

  @IsEnum(TicketStatus)
  status!: TicketStatus;

  @IsOptional()
  @Transform(emptyToNull)
  @IsDateString()
  createdDate?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(500)
  summary?: string | null;
}
