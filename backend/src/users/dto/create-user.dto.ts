import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MinLength,
} from "class-validator";
import { UserStatus } from "../entities/user.entity";

export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/, {
    message:
      "Username must use lowercase letters (a–z), numbers (0–9), and single separators (., _, or -) between characters.",
  })
  username!: string;

  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @IsOptional()
  @IsEmail()
  email?: string | null;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsInt()
  roleId!: number;

  @IsEnum(UserStatus)
  status!: UserStatus;
}