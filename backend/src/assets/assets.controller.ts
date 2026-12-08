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
import { AssetsService } from "./assets.service";
import { BulkImportAssetsDto } from "./dto/bulk-import-assets.dto";
import { CreateAssetDto } from "./dto/create-asset.dto";
import { UpdateAssetStatusDto } from "./dto/update-asset-status.dto";
import { UpdateAssetDto } from "./dto/update-asset.dto";

@Controller("assets")
@UseGuards(JwtAuthGuard)
export class AssetsController {
  constructor(private readonly assetsService: AssetsService) {}

  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.assetsService.findAll(user.id);
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.assetsService.findOne(id, user.id);
  }

  @Post("bulk")
  bulkImport(
    @Body() dto: BulkImportAssetsDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.assetsService.bulkImport(dto, user.id, request.ip ?? null);
  }

  @Post()
  create(
    @Body() dto: CreateAssetDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.assetsService.create(dto, user.id, request.ip ?? null);
  }

  @Patch(":id")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateAssetDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.assetsService.update(id, dto, user.id, request.ip ?? null);
  }

  @Patch(":id/status")
  updateStatus(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateAssetStatusDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
  ) {
    return this.assetsService.updateStatus(
      id,
      dto.status,
      user.id,
      request.ip ?? null,
    );
  }
}

