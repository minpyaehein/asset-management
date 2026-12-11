import { Body, Controller, Ip, Post, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginRateLimitService } from './login-rate-limit.service';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import type { AuthenticatedUser } from './jwt.strategy';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly loginLimit: LoginRateLimitService,
  ) {}

  @Post('login')
  login(@Body() dto: LoginDto, @Ip() ip: string) {
    this.loginLimit.check(ip || "unknown", dto.username);
    return this.authService.login(dto);
  }
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  logout(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logout(user.id, user.sessionId);
  }
}
