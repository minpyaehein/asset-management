import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { MfaChallenge } from './mfa-challenge.entity';
import { UserMfa } from './user-mfa.entity';
import { MfaRecoveryCode } from './mfa-recovery-code.entity';
import { MfaCryptoService } from './mfa-crypto.service';
import { User } from '../users/entities/user.entity';

/** Enrollment only. Never returns an application access token. */
@Injectable()
export class MfaEnrollmentService {
  constructor(
    private readonly db: DataSource,
    private readonly crypto: MfaCryptoService,
    @InjectRepository(MfaChallenge) private readonly challenges: Repository<MfaChallenge>,
    @InjectRepository(UserMfa) private readonly enrollments: Repository<UserMfa>,
  ) {}

  async setup(challengeId: string) {
    const challenge = await this.validChallenge(challengeId, 'setup');
    const user = await this.db.getRepository(User).findOneBy({ id: challenge.userId });
    if (!user) throw new UnauthorizedException('MFA challenge is invalid.');
    const existing = await this.enrollments.findOneBy({ userId: user.id });
    if (existing?.enabled) throw new BadRequestException('MFA is already configured.');
    // A setup request is deliberately idempotent only until a secret is generated.
    // A new setup invalidates any previously displayed QR for this user.
    const secret = existing?.secretEncrypted
      ? this.crypto.decrypt(existing.secretEncrypted)
      : this.crypto.generateSecret();
    await this.enrollments.save(this.enrollments.create({
      userId: user.id, secretEncrypted: this.crypto.encrypt(secret),
      enabled: false, lastUsedStep: null,
    }));
    return { otpauthUri: this.crypto.uri(user.username, secret), manualKey: secret };
  }

  async confirm(challengeId: string, code: string) {
    return this.db.transaction(async manager => {
      const challenge = await manager.getRepository(MfaChallenge)
        .createQueryBuilder('challenge').setLock('pessimistic_write')
        .where('challenge.id = :id', { id: challengeId }).getOne();
      if (!challenge || challenge.purpose !== 'setup' || challenge.consumedAt ||
          challenge.expiresAt.getTime() <= Date.now() || challenge.attempts >= 5) {
        throw new UnauthorizedException('MFA challenge expired or invalid.');
      }
      // Failed verification attempts must persist; avoid throwing inside the transaction.
      challenge.attempts += 1;
      await manager.getRepository(MfaChallenge).save(challenge);
      const enrollment = await manager.getRepository(UserMfa)
        .createQueryBuilder('mfa').setLock('pessimistic_write')
        .where('mfa.userId = :userId', { userId: challenge.userId }).getOne();
      if (!enrollment || enrollment.enabled || !enrollment.secretEncrypted) {
        return { ok: false as const, reason: 'MFA setup is unavailable.' };
      }
      const step = this.crypto.verify(this.crypto.decrypt(enrollment.secretEncrypted), code,
        enrollment.lastUsedStep === null ? null : Number(enrollment.lastUsedStep));
      if (step === null) return { ok: false as const, reason: 'Invalid authenticator code.' };
      enrollment.enabled = true;
      enrollment.lastUsedStep = String(step);
      await manager.getRepository(UserMfa).save(enrollment);
      challenge.consumedAt = new Date();
      await manager.getRepository(MfaChallenge).save(challenge);
      const codes = this.crypto.generateRecoveryCodes();
      const recoveryRepo = manager.getRepository(MfaRecoveryCode);
      await recoveryRepo.delete({ userId: challenge.userId });
      await recoveryRepo.save(codes.map(value => recoveryRepo.create({
        userId: challenge.userId, codeHash: this.crypto.hashRecoveryCode(value), usedAt: null,
      })));
      return { ok: true as const, userId: challenge.userId, recoveryCodes: codes };
    }).then(result => {
      if (!result.ok) throw new BadRequestException(result.reason);
      return result;
    });
  }

  private async validChallenge(id: string, purpose: 'setup' | 'verify') {
    const challenge = await this.challenges.findOneBy({ id });
    if (!challenge || challenge.purpose !== purpose || challenge.consumedAt ||
        challenge.expiresAt.getTime() <= Date.now() || challenge.attempts >= 5) {
      throw new UnauthorizedException('MFA challenge expired or invalid.');
    }
    return challenge;
  }
}
