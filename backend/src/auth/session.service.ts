import { Injectable, UnauthorizedException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { randomUUID } from "node:crypto";
import { Repository } from "typeorm";
import { UserSession } from "./user-session.entity";

@Injectable()
export class SessionService {
  constructor(@InjectRepository(UserSession) private readonly sessions: Repository<UserSession>) {}

  async replace(userId: number, expiresAt: Date): Promise<string> {
    const sessionId = randomUUID();
    await this.sessions.createQueryBuilder()
      .insert().into(UserSession)
      .values({ userId, sessionId, expiresAt })
      .orUpdate(["session_id", "expires_at"], ["user_id"])
      .execute();
    return sessionId;
  }

  async requireActive(userId: number, sessionId: string): Promise<void> {
    if (!sessionId) throw new UnauthorizedException("Session is no longer valid.");
    const session = await this.sessions.findOneBy({ userId, sessionId });
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException("Session has expired or another login has replaced it.");
    }
  }

  async revoke(userId: number, sessionId: string): Promise<void> {
    await this.sessions.delete({ userId, sessionId });
  }

  async revokeAll(userId: number): Promise<void> {
    await this.sessions.delete({ userId });
  }
}
