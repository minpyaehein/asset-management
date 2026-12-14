import { ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { DataSource } from "typeorm";
import { AccessScopeService } from "../access-control/access-scope.service";
import { AuditLogsService } from "../audit-logs/audit-logs.service";
import { MfaCryptoService } from "../auth/mfa-crypto.service";
import { UserMfa } from "../auth/user-mfa.entity";
import { MfaRecoveryCode } from "../auth/mfa-recovery-code.entity";
import { MfaChallenge } from "../auth/mfa-challenge.entity";
import { User } from "./entities/user.entity";

@Injectable()
export class ResetMfaService {
  constructor(
    private readonly db: DataSource,
    private readonly scope: AccessScopeService,
    private readonly crypto: MfaCryptoService,
    private readonly audit: AuditLogsService,
  ) {}

  async reset(targetId: number, actorId: number, code: string, ipAddress: string | null) {
    const permission = await this.scope.permission(actorId, "User Management");
    // Until a dedicated Reset MFA permission is added, require All + Edit AND admin role.
    if (permission.access !== "All" || !permission.canEdit) {
      throw new ForbiddenException("Administrator MFA reset permission required.");
    }
    const users = this.db.getRepository(User);
    const actor = await users.findOne({ where: { id: actorId }, relations: { role: true } });
    const name = actor?.role?.name?.trim().toLowerCase() ?? "";
    if (!actor || !["admin", "super admin", "administrator"].includes(name)) {
      throw new ForbiddenException("Administrator role required.");
    }
    if (actorId === targetId) throw new ForbiddenException("Administrators cannot reset their own MFA using this action.");
    const adminMfa = await this.db.getRepository(UserMfa).findOneBy({ userId: actorId });
    if (!adminMfa?.enabled || !adminMfa.secretEncrypted) {
      throw new ForbiddenException("Administrator MFA must be enabled.");
    }
    if (!/^\d{6}$/.test(code)) throw new UnauthorizedException("Invalid authenticator code.");
    // Serializes concurrent resets and TOTP replays using the administrator MFA row.
    await this.db.transaction(async manager => {
      const enrollment = await manager.getRepository(UserMfa)
        .createQueryBuilder("mfa").setLock("pessimistic_write")
        .where("mfa.userId = :userId", { userId: actorId }).getOne();
      if (!enrollment?.enabled || !enrollment.secretEncrypted) throw new UnauthorizedException("MFA verification required.");
      const step = this.crypto.verify(this.crypto.decrypt(enrollment.secretEncrypted), code,
        enrollment.lastUsedStep === null ? null : Number(enrollment.lastUsedStep));
      if (step === null) throw new UnauthorizedException("Invalid or reused authenticator code.");
      const target = await manager.getRepository(User).findOneBy({ id: targetId });
      if (!target) throw new NotFoundException("User not found.");
      enrollment.lastUsedStep = String(step);
      await manager.getRepository(UserMfa).save(enrollment);
      await manager.getRepository(MfaChallenge).delete({ userId: targetId });
      await manager.getRepository(MfaRecoveryCode).delete({ userId: targetId });
      await manager.getRepository(UserMfa).delete({ userId: targetId });
      // Session revocation shares the transaction for atomic reset.
      await manager.query("DELETE FROM user_sessions WHERE user_id = $1", [targetId]);
    });
    await this.audit.create({
      userId: actorId, ipAddress, action: "RESET_MFA", module: "User Management",
      entityType: "User", entityId: String(targetId),
      description: `Reset MFA enrollment for user #${targetId}`,
    });
    return { success: true, message: "MFA reset. The user must scan a new QR code at next login." };
  }
}
