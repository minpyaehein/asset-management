import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { AuthenticatedUser } from "../auth/jwt.strategy";
import { CreateMaintenanceRecordDto } from "./dto/create-maintenance-record.dto";
import { UpdateMaintenanceActiveDto } from "./dto/update-maintenance-active.dto";
import { UpdateMaintenanceRecordDto } from "./dto/update-maintenance-record.dto";
import { MaintenanceTab } from "./entities/maintenance-record.entity";
import { MaintenanceCenterService } from "./maintenance-center.service";

@Controller("maintenance-center")
@UseGuards(JwtAuthGuard)
export class MaintenanceCenterController {
  constructor(private readonly service: MaintenanceCenterService) {}
  @Get() findAll(@Query("tab") tab: string, @CurrentUser() user: AuthenticatedUser) { return this.service.findAll(this.tab(tab), user.id); }
  @Get(":id") findOne(@Param("id", ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) { return this.service.findOne(id, user.id); }
  @Post() create(@Body() dto: CreateMaintenanceRecordDto, @CurrentUser() user: AuthenticatedUser, @Req() request: Request) { return this.service.create(dto, user.id, request.ip ?? null); }
  @Patch(":id") update(@Param("id", ParseIntPipe) id: number, @Body() dto: UpdateMaintenanceRecordDto, @CurrentUser() user: AuthenticatedUser, @Req() request: Request) { return this.service.update(id, dto, user.id, request.ip ?? null); }
  @Patch(":id/active") updateActive(@Param("id", ParseIntPipe) id: number, @Body() dto: UpdateMaintenanceActiveDto, @CurrentUser() user: AuthenticatedUser, @Req() request: Request) { return this.service.updateActive(id, dto.isActive, user.id, request.ip ?? null); }
  private tab(value: string): MaintenanceTab {
    if (!Object.values(MaintenanceTab).includes(value as MaintenanceTab)) throw new BadRequestException("Tab must be planner or history.");
    return value as MaintenanceTab;
  }
}
