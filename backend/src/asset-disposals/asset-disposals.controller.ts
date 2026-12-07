import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { AuthenticatedUser } from "../auth/jwt.strategy";
import { AssetDisposalsService } from "./asset-disposals.service";
import { CreateAssetDisposalDto } from "./dto/create-asset-disposal.dto";
import { UpdateAssetDisposalActiveDto } from "./dto/update-asset-disposal-active.dto";
import { UpdateAssetDisposalDto } from "./dto/update-asset-disposal.dto";

@Controller("asset-disposals")
@UseGuards(JwtAuthGuard)
export class AssetDisposalsController {
  constructor(private readonly service: AssetDisposalsService) {}
  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) { return this.service.findAll(user.id); }
  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) { return this.service.findOne(id, user.id); }
  @Post()
  create(@Body() dto: CreateAssetDisposalDto, @CurrentUser() user: AuthenticatedUser, @Req() request: Request) { return this.service.create(dto, user.id, request.ip ?? null); }
  @Patch(":id")
  update(@Param("id", ParseIntPipe) id: number, @Body() dto: UpdateAssetDisposalDto, @CurrentUser() user: AuthenticatedUser, @Req() request: Request) { return this.service.update(id, dto, user.id, request.ip ?? null); }
  @Patch(":id/active")
  updateActive(@Param("id", ParseIntPipe) id: number, @Body() dto: UpdateAssetDisposalActiveDto, @CurrentUser() user: AuthenticatedUser, @Req() request: Request) { return this.service.updateActive(id, dto.isActive, user.id, request.ip ?? null); }
}
