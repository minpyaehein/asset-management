import { BadRequestException, Body, Controller, Ip, Post, UseGuards } from '@nestjs/common';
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
  @UseGuards(JwtAuthGuard)
  @Post('activity')
  activity(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.recordActivity(user.id, user.sessionId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('renew')
  renew(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.renewToken(user.id, user.sessionId);
  }

  @Post('mfa/setup')
  setup(@Body() body: { challengeId: string }) {
    if (!body?.challengeId) throw new BadRequestException('Challenge ID required.');
    return this.authService.setupMfa(body.challengeId);
  }

  @Post('mfa/confirm')
  confirm(@Body() body: { challengeId: string; code: string }) {
    if (!body?.challengeId || !/^\d{6}$/.test(body.code ?? '')) throw new BadRequestException('Invalid MFA input.');
    return this.authService.confirmMfa(body.challengeId, body.code);
  }

  @Post('mfa/verify')
  verify(@Body() body: { challengeId: string; code: string }) {
    if (!body?.challengeId || !/^\d{6}$/.test(body.code ?? '')) throw new BadRequestException('Invalid MFA input.');
    return this.authService.verifyMfa(body.challengeId, body.code);
  }

  @Post('mfa/recovery')
  recovery(@Body() body: { challengeId: string; code: string }) {
    if (!body?.challengeId || !body.code) throw new BadRequestException('Invalid recovery input.');
    return this.authService.recoverMfa(body.challengeId, body.code);
  }

}
