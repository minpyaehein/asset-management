import {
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
import { AssetTransferService } from "./asset-transfer.service";
import { CreateAssetTransferDto } from "./dto/create-asset-transfer.dto";
import { UpdateAssetTransferStatusDto } from "./dto/update-asset-transfer-status.dto";
import { UpdateAssetTransferDto } from "./dto/update-asset-transfer.dto";

@Controller("asset-transfer")
@UseGuards(JwtAuthGuard)
export class AssetTransferController {
  constructor(private readonly service: AssetTransferService) {}

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.service.findAll(user.id);
  }

  @Get(":id")
  findOne(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.findOne(id, user.id);
  }

  @Post()
  create(
    @Body() dto: CreateAssetTransferDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.service.create(dto, user.id, request.ip ?? null);
  }

  @Patch(":id")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateAssetTransferDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.service.update(id, dto, user.id, request.ip ?? null);
  }

  @Patch(":id/status")
  status(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateAssetTransferStatusDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.service.updateActive(
      id,
      dto.isActive,
      user.id,
      request.ip ?? null,
    );
  }
}
