import { Transform, Type } from "class-transformer";
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsInt,
  IsString,
  Matches,
  MaxLength,
} from "class-validator";
import { EmployeeStatus } from "../entities/employee.entity";

const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === "string" && value.trim() === "" ? null : value;

export class CreateEmployeeDto {
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(50)
  staffCode?: string | null;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  @Matches(/^[\p{L}\p{M}]+(?: [\p{L}\p{M}]+)*$/u, {
    message:
      "Full name can contain letters and single spaces only. Numbers and special characters are not allowed.",
  })
  fullName!: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  department?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsEmail()
  @MaxLength(180)
  email?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(20, { message: "Phone number cannot exceed 20 digits." })
  @Matches(/^\d+$/, {
    message: "Phone number can contain digits only.",
  })
  phone?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  jobTitle?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(150)
  location?: string | null;

  @IsEnum(EmployeeStatus)
  status!: EmployeeStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  assignedUserId?: number | null;
}