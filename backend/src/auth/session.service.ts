import { Injectable, UnauthorizedException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { randomUUID } from "node:crypto";
import { Repository } from "typeorm";
import { UserSession } from "./user-session.entity";

@Injectable()
export class SessionService {
  private readonly idleMs = 5 * 60 * 1000;
  constructor(@InjectRepository(UserSession) private readonly sessions: Repository<UserSession>) {}

  async replace(userId: number, expiresAt: Date): Promise<string> {
    const sessionId = randomUUID();
    await this.sessions.createQueryBuilder()
      .insert().into(UserSession)
      .values({ userId, sessionId, expiresAt, lastActivityAt: new Date() })
      .orUpdate(["session_id", "expires_at", "last_activity_at"], ["user_id"])
      .execute();
    return sessionId;
  }

  async requireActive(userId: number, sessionId: string): Promise<void> {
    if (!sessionId) throw new UnauthorizedException("Session is no longer valid.");
    const session = await this.sessions.findOneBy({ userId, sessionId });
    if (!session || session.expiresAt.getTime() <= Date.now() ||
        Date.now() - session.lastActivityAt.getTime() >= this.idleMs) {
      throw new UnauthorizedException("Session has expired or another login has replaced it.");
    }
  }

  /** Call only from an explicit user-activity endpoint, never from polling. */
  async recordActivity(userId: number, sessionId: string): Promise<void> {
    await this.requireActive(userId, sessionId);
    const result = await this.sessions.createQueryBuilder()
      .update(UserSession)
      .set({ lastActivityAt: new Date() })
      .where('user_id = :userId AND session_id = :sessionId', { userId, sessionId })
      .andWhere("last_activity_at > NOW() - INTERVAL '5 minutes'")
      .andWhere('expires_at > NOW()')
      .execute();
    if (result.affected !== 1) throw new UnauthorizedException('Session expired.');
  }

  async renewSession(userId: number, sessionId: string): Promise<void> {
    await this.requireActive(userId, sessionId);
    // Session expiration is sliding, but only after explicit user activity.
    const result = await this.sessions.createQueryBuilder().update(UserSession)
      .set({ expiresAt: new Date(Date.now() + 30 * 60_000) })
      .where('user_id = :userId AND session_id = :sessionId', { userId, sessionId })
      .andWhere("last_activity_at > NOW() - INTERVAL '5 minutes'")
      .andWhere('expires_at > NOW()').execute();
    if (result.affected !== 1) throw new UnauthorizedException('Session expired.');
  }

  async revoke(userId: number, sessionId: string): Promise<void> {
    await this.sessions.delete({ userId, sessionId });
  }

  async revokeAll(userId: number): Promise<void> {
    await this.sessions.delete({ userId });
  }
}
