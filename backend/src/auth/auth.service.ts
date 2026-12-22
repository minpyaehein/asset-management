import { Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { InjectRepository } from "@nestjs/typeorm";
import * as bcrypt from "bcryptjs";
import { Repository } from "typeorm";
import { User, UserStatus } from "../users/entities/user.entity";
import { LoginDto } from "./dto/login.dto";
import { SessionService } from "./session.service";
import { MfaChallengeService } from "./mfa-challenge.service";
import { MfaEnrollmentService } from "./mfa-enrollment.service";
import { MfaVerificationService } from "./mfa-verification.service";

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly sessions: SessionService,
    private readonly challenges: MfaChallengeService,
    private readonly enrollment: MfaEnrollmentService,
    private readonly verification: MfaVerificationService,
  ) {}

  async login(dto: LoginDto) {
    const username = dto.username.trim().toLowerCase();
    const user = await this.userRepository
      .createQueryBuilder("user")
      .addSelect("user.passwordHash")
      .leftJoinAndSelect("user.role", "role")
      .leftJoinAndSelect("role.permissions", "permissions")
      .where("LOWER(user.username) = LOWER(:username)", { username })
      .getOne();

    if (!user) {
      this.logger.warn("Login rejected: invalid credentials.");
      throw new UnauthorizedException("Invalid login credentials.");
    }
    if (user.status !== UserStatus.ACTIVE) {
      this.logger.warn("Login rejected: account unavailable.");
      throw new UnauthorizedException("Invalid login credentials.");
    }
    if (!user.role || !user.role.isActive) {
      this.logger.warn("Login rejected: account unavailable.");
      throw new UnauthorizedException("Invalid login credentials.");
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      this.logger.warn("Login rejected: invalid credentials.");
      throw new UnauthorizedException("Invalid login credentials.");
    }

    return this.challenges.create(user.id);
  }

  setupMfa(challengeId: string) { return this.enrollment.setup(challengeId); }
  async confirmMfa(challengeId: string, code: string) {
    const result = await this.enrollment.confirm(challengeId, code);
    const login = await this.finishMfaLogin(result.userId);
    return { ...login, recoveryCodes: result.recoveryCodes };
  }
  async verifyMfa(challengeId: string, code: string) {
    const userId = await this.verification.verifyTotp(challengeId, code);
    return this.finishMfaLogin(userId);
  }
  async recoverMfa(challengeId: string, code: string) {
    const userId = await this.verification.verifyRecovery(challengeId, code);
    return this.finishMfaLogin(userId);
  }
  private async finishMfaLogin(userId: number) {
    const user = await this.userRepository.findOne({
      where: { id: userId }, relations: { role: { permissions: true } },
    });
    if (!user || user.status !== UserStatus.ACTIVE || !user.role?.isActive) {
      throw new UnauthorizedException("Account is unavailable.");
    }
    const normalizedRoleName = user.role.name.trim().toLowerCase();
    const hasAdminRoleName =
      normalizedRoleName === "admin" ||
      normalizedRoleName === "super admin" ||
      normalizedRoleName.includes("administrator");
    const hasAdministrationPermission = user.role.permissions?.some(
      (permission) =>
        permission.canView &&
        (permission.module === "User Management" ||
          permission.module === "Role Management"),
    );
    const accessRole: "Admin" | "Agent" =
      hasAdminRoleName || hasAdministrationPermission ? "Admin" : "Agent";

    const ttl = process.env.JWT_EXPIRES_IN ?? "30m";
    const ttlMs = this.durationMs(ttl);
    const sessionId = await this.sessions.replace(user.id, new Date(Date.now() + ttlMs));
    const accessToken = await this.jwtService.signAsync(
      { sub: user.id, username: user.username, sid: sessionId },
      { expiresIn: (process.env.JWT_EXPIRES_IN ?? "30m") as never },
    );

    this.logger.log(`Successful login for user ID ${user.id}.`);
    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn: process.env.JWT_EXPIRES_IN ?? "30m",
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        status: user.status,
      },
      role: { id: user.role.id, name: user.role.name },
      accessRole,
    };
  }
  async recordActivity(userId: number, sessionId: string) {
    await this.sessions.recordActivity(userId, sessionId);
    return { success: true };
  }

  async renewToken(userId: number, sessionId: string) {
    await this.sessions.renewSession(userId, sessionId);
    const user = await this.userRepository.findOneBy({ id: userId });
    if (!user || user.status !== UserStatus.ACTIVE) throw new UnauthorizedException('Account unavailable.');
    const accessToken = await this.jwtService.signAsync(
      { sub: user.id, username: user.username, sid: sessionId },
      { expiresIn: '30m' },
    );
    return { accessToken, tokenType: 'Bearer', expiresIn: '30m' };
  }

  async logout(userId: number, sessionId: string) {
    await this.sessions.revoke(userId, sessionId);
    return { success: true };
  }

  private durationMs(value: string): number {
    const match = /^(\d+)(s|m|h|d)$/.exec(value);
    if (!match) throw new Error("JWT_EXPIRES_IN must use a duration such as 30m.");
    const unit = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[match[2] as "s" | "m" | "h" | "d"];
    return Number(match[1]) * unit;
  }

}
