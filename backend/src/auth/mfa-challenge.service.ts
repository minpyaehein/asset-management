import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { MfaChallenge } from './mfa-challenge.entity';
import { UserMfa } from './user-mfa.entity';

@Injectable()
export class MfaChallengeService {
  constructor(
    @InjectRepository(MfaChallenge) private readonly challenges: Repository<MfaChallenge>,
    @InjectRepository(UserMfa) private readonly enrollments: Repository<UserMfa>,
    private readonly dataSource: DataSource,
  ) {}

  async create(userId: number): Promise<{ challengeId: string; nextStep: 'setup' | 'verify' }> {
    const enrollment = await this.enrollments.findOneBy({ userId });
    const purpose = enrollment?.enabled ? 'verify' : 'setup';
    const id = randomUUID();
    await this.challenges.save(this.challenges.create({
      id, userId, purpose, expiresAt: new Date(Date.now() + 5 * 60_000),
      attempts: 0, consumedAt: null,
    }));
    return { challengeId: id, nextStep: purpose };
  }

  /** Atomically reserve one attempt. A challenge is not a bearer access token. */
  async attempt(challengeId: string, purpose: 'setup' | 'verify'): Promise<MfaChallenge> {
    return this.dataSource.transaction(async manager => {
      const repo = manager.getRepository(MfaChallenge);
      const challenge = await repo.createQueryBuilder('challenge')
        .setLock('pessimistic_write')
        .where('challenge.id = :challengeId', { challengeId })
        .getOne();
      if (!challenge || challenge.purpose !== purpose || challenge.consumedAt ||
          challenge.expiresAt.getTime() <= Date.now() || challenge.attempts >= 5) {
        throw new UnauthorizedException('MFA challenge is invalid or expired.');
      }
      challenge.attempts += 1;
      await repo.save(challenge);
      return challenge;
    });
  }

  async consume(challengeId: string): Promise<void> {
    const result = await this.challenges.createQueryBuilder()
      .update().set({ consumedAt: new Date() })
      .where('id = :challengeId AND consumed_at IS NULL AND expires_at > NOW()', { challengeId })
      .execute();
    if (result.affected !== 1) throw new UnauthorizedException('MFA challenge has expired.');
  }
}
