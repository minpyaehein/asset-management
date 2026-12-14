import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { TypeOrmModule } from "@nestjs/typeorm";
import { User } from "../users/entities/user.entity";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { LoginRateLimitService } from "./login-rate-limit.service";
import { JwtStrategy } from "./jwt.strategy";
import { SessionModule } from "./session.module";
import { MfaChallenge } from "./mfa-challenge.entity";
import { UserMfa } from "./user-mfa.entity";
import { MfaRecoveryCode } from "./mfa-recovery-code.entity";
import { MfaChallengeService } from "./mfa-challenge.service";
import { MfaCryptoService } from "./mfa-crypto.service";
import { MfaEnrollmentService } from "./mfa-enrollment.service";
import { MfaVerificationService } from "./mfa-verification.service";

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([User, MfaChallenge, UserMfa, MfaRecoveryCode]),

    PassportModule.register({
      defaultStrategy: "jwt",
    }),

    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = configService.get<string>("JWT_SECRET");

        if (!secret) {
          throw new Error("JWT_SECRET is not configured.");
        }

        return {
          secret,
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, LoginRateLimitService, MfaChallengeService, MfaCryptoService, MfaEnrollmentService, MfaVerificationService],
  exports: [AuthService, JwtModule, PassportModule],
})
export class AuthModule {}
