import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { InjectRepository } from "@nestjs/typeorm";
import { ExtractJwt, Strategy } from "passport-jwt";
import { Repository } from "typeorm";
import { User, UserStatus } from "../users/entities/user.entity";

export type AuthenticatedUser = {
  id: number;
  username: string;
  fullName: string;
  roleId: number;
};

type JwtPayload = {
  sub: number;
  username: string;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    configService: ConfigService,
  ) {
    const secret = configService.get<string>("JWT_SECRET");

    if (!secret) {
      throw new Error("JWT_SECRET is not configured.");
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    const user = await this.usersRepository.findOne({
      where: {
        id: payload.sub,
      },
      relations: {
        role: true,
      },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException(
        "User account is unavailable or inactive.",
      );
    }

    if (!user.role || !user.role.isActive) {
      throw new UnauthorizedException(
        "Assigned role is unavailable or inactive.",
      );
    }

    return {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      roleId: user.roleId,
    };
  }
}