import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MfaChallenge } from './mfa-challenge.entity';
import { UserMfa } from './user-mfa.entity';
import { MfaRecoveryCode } from './mfa-recovery-code.entity';
import { MfaCryptoService } from './mfa-crypto.service';

/**
 * Verifies the second factor and atomically consumes its challenge.
 * This service does NOT issue JWTs. The AuthService should issue the JWT
 * only after this service returns a verified user ID.
 */
@Injectable()
export class MfaVerificationService {
  constructor(private readonly db: DataSource, private readonly crypto: MfaCryptoService) {}

  async verifyTotp(challengeId: string, code: string): Promise<number> {
    const result = await this.db.transaction(async manager => {
      const challenges = manager.getRepository(MfaChallenge);
      const challenge = await challenges.createQueryBuilder('challenge')
        .setLock('pessimistic_write')
        .where('challenge.id = :id', { id: challengeId }).getOne();
      if (!challenge || challenge.purpose !== 'verify' || challenge.consumedAt ||
        challenge.expiresAt.getTime() <= Date.now() || challenge.attempts >= 5) {
        return { ok: false as const, reason: 'MFA challenge is invalid or expired.' };
      }
      challenge.attempts += 1;
      await challenges.save(challenge);
      const enrollment = await manager.getRepository(UserMfa).createQueryBuilder('mfa')
        .setLock('pessimistic_write')
        .where('mfa.userId = :userId', { userId: challenge.userId }).getOne();
      if (!enrollment?.enabled || !enrollment.secretEncrypted) {
        return { ok: false as const, reason: 'MFA is not configured.' };
      }
      const step = this.crypto.verify(this.crypto.decrypt(enrollment.secretEncrypted), code,
        enrollment.lastUsedStep === null ? null : Number(enrollment.lastUsedStep));
      if (step === null) return { ok: false as const, reason: 'Invalid authenticator code.' };
      enrollment.lastUsedStep = String(step);
      await manager.getRepository(UserMfa).save(enrollment);
      challenge.consumedAt = new Date();
      await challenges.save(challenge);
      return { ok: true as const, userId: challenge.userId };
    });
    if (!result.ok) throw new UnauthorizedException(result.reason);
    return result.userId;
  }

  async verifyRecovery(challengeId: string, code: string): Promise<number> {
    if (!/^[0-9a-fA-F]{8}-?[0-9a-fA-F]{8}$/.test(code)) {
      throw new BadRequestException('Invalid recovery code format.');
    }
    const result = await this.db.transaction(async manager => {
      const challenges = manager.getRepository(MfaChallenge);
      const challenge = await challenges.createQueryBuilder('challenge')
        .setLock('pessimistic_write')
        .where('challenge.id = :id', { id: challengeId }).getOne();
      if (!challenge || challenge.purpose !== 'verify' || challenge.consumedAt ||
        challenge.expiresAt.getTime() <= Date.now() || challenge.attempts >= 5) {
        return { ok: false as const, reason: 'MFA challenge is invalid or expired.' };
      }
      challenge.attempts += 1;
      await challenges.save(challenge);
      const enrollment = await manager.getRepository(UserMfa).findOneBy({ userId: challenge.userId });
      if (!enrollment?.enabled) return { ok: false as const, reason: 'MFA is not configured.' };
      const recoveryRepo = manager.getRepository(MfaRecoveryCode);
      const candidates = await recoveryRepo.createQueryBuilder('recovery')
        .where('recovery.userId = :userId AND recovery.usedAt IS NULL', { userId: challenge.userId })
        .setLock('pessimistic_write').getMany();
      const matched = candidates.find(item => this.crypto.verifyRecoveryCode(code, item.codeHash));
      if (!matched) return { ok: false as const, reason: 'Invalid or used recovery code.' };
      matched.usedAt = new Date();
      await recoveryRepo.save(matched);
      challenge.consumedAt = new Date();
      await challenges.save(challenge);
      return { ok: true as const, userId: challenge.userId };
    });
    if (!result.ok) throw new UnauthorizedException(result.reason);
    return result.userId;
  }
}
