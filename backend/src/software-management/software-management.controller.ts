import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { AuthenticatedUser } from "../auth/jwt.strategy";
import { CreateSoftwareRecordDto } from "./dto/create-software-record.dto";
import { UpdateSoftwareRecordDto } from "./dto/update-software-record.dto";
import { UpdateSoftwareStatusDto } from "./dto/update-software-status.dto";
import { SoftwareRecordType } from "./entities/software-management-record.entity";
import { SoftwareManagementService } from "./software-management.service";

@Controller("software-management")
@UseGuards(JwtAuthGuard)
export class SoftwareManagementController {
  constructor(private readonly service: SoftwareManagementService) {}

  @Get(":type")
  findAll(@Param("type") type: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(this.parseType(type), user.id);
  }

  @Post(":type")
  create(
    @Param("type") type: string,
    @Body() dto: CreateSoftwareRecordDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.service.create(
      this.parseType(type),
      dto,
      user.id,
      request.ip ?? null,
    );
  }

  @Patch(":type/:id")
  update(
    @Param("type") type: string,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateSoftwareRecordDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.service.update(
      this.parseType(type),
      id,
      dto,
      user.id,
      request.ip ?? null,
    );
  }

  @Patch(":type/:id/status")
  updateStatus(
    @Param("type") type: string,
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateSoftwareStatusDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.service.updateStatus(
      this.parseType(type),
      id,
      dto.isActive,
      user.id,
      request.ip ?? null,
    );
  }

  private parseType(value: string): SoftwareRecordType {
    const allowed = [
      SoftwareRecordType.LICENSE,
      SoftwareRecordType.INSTALLATION,
    ];
    if (!allowed.includes(value as SoftwareRecordType)) {
      throw new BadRequestException("Invalid software record type.");
    }
    return value as SoftwareRecordType;
  }
}


