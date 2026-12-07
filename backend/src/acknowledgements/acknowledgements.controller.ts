import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { AuthenticatedUser } from "../auth/jwt.strategy";
import { AcknowledgementsService } from "./acknowledgements.service";
import { CreateAcknowledgementDto } from "./dto/create-acknowledgement.dto";
import { UpdateAcknowledgementActiveDto } from "./dto/update-acknowledgement-active.dto";
import { UpdateAcknowledgementDto } from "./dto/update-acknowledgement.dto";

@Controller("acknowledgements")
@UseGuards(JwtAuthGuard)
export class AcknowledgementsController {
  constructor(private readonly service: AcknowledgementsService) {}
  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) { return this.service.findAll(user.id); }
  @Post()
  create(@Body() dto: CreateAcknowledgementDto, @CurrentUser() user: AuthenticatedUser, @Req() request: Request) {
    return this.service.create(dto, user.id, request.ip ?? null);
  }
  @Patch(":id")
  update(@Param("id", ParseIntPipe) id: number, @Body() dto: UpdateAcknowledgementDto, @CurrentUser() user: AuthenticatedUser, @Req() request: Request) {
    return this.service.update(id, dto, user.id, request.ip ?? null);
  }
  @Patch(":id/active")
  updateActive(@Param("id", ParseIntPipe) id: number, @Body() dto: UpdateAcknowledgementActiveDto, @CurrentUser() user: AuthenticatedUser, @Req() request: Request) {
    return this.service.updateActive(id, dto.isActive, user.id, request.ip ?? null);
  }
}
