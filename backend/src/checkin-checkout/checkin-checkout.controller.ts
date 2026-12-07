import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import type { AuthenticatedUser } from "../auth/jwt.strategy";
import { CheckinCheckoutService } from "./checkin-checkout.service";
import { CheckinAssetDto } from "./dto/checkin-asset.dto";
import { CheckoutAssetDto } from "./dto/checkout-asset.dto";

@Controller("checkin-checkout")
@UseGuards(JwtAuthGuard)
export class CheckinCheckoutController {
  constructor(private readonly service: CheckinCheckoutService) {}
  @Get("access") access(@CurrentUser() user: AuthenticatedUser) { return this.service.getAccess(user.id); }
  @Get("options/assets") assets(@CurrentUser() user: AuthenticatedUser) { return this.service.availableAssets(user.id); }
  @Get("options/employees") employees(@CurrentUser() user: AuthenticatedUser) { return this.service.activeEmployees(user.id); }
  @Get() findAll(@CurrentUser() user: AuthenticatedUser) { return this.service.findAll(user.id); }
  @Post("checkout") checkout(@Body() dto: CheckoutAssetDto, @CurrentUser() user: AuthenticatedUser, @Req() request: Request) { return this.service.checkout(dto, user.id, request.ip ?? null); }
  @Patch(":id/checkin") checkin(@Param("i
    d", ParseIntPipe) id: number, @Body() dto: CheckinAssetDto, @CurrentUser() user: AuthenticatedUser, @Req() request: Request) { return this.service.checkin(id, dto, user.id, request.ip ?? null); }
}
