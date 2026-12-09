import { ForbiddenException, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { AccessScopeService } from "../access-control/access-scope.service";
import { AuditLog } from "./entities/audit-log.entity";

export type CreateAuditLogInput = {
  userId: number | null;
  action: string;
  module: string;
  entityType: string;
  entityId?: string | null;
  description: string;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string | null;
};

@Injectable()
export class AuditLogsService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly repository: Repository<AuditLog>,
    private readonly scope: AccessScopeService,
  ) {}

  create(input: CreateAuditLogInput): Promise<AuditLog> {
    return this.repository.save(
      this.repository.create({
        userId: input.userId,
        action: input.action,
        module: input.module,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        description: input.description,
        oldValues: this.jsonObject(input.oldValues),
        newValues: this.jsonObject(input.newValues),
        ipAddress: input.ipAddress ?? null,
      }),
    );
  }

  async findAll(userId: number): Promise<AuditLog[]> {
    const permission = await this.scope.permission(userId, "Audit Logs");
    if (!permission.canView) {
      throw new ForbiddenException("You do not have permission to view Audit Logs.");
    }
    if (permission.access === "All") {
      return this.repository.find({
        where: {},
        order: { createdAt: "DESC", id: "DESC" },
        take: 1000,
      });
    }
    if (permission.access === "Own Only" || permission.access === "Assigned") {
      return this.repository.find({
        where: { userId },
        order: { createdAt: "DESC", id: "DESC" },
        take: 1000,
      });
    }
    throw new ForbiddenException("Unsupported access scope for Audit Logs.");
  }

  private jsonObject(value: unknown): Record<string, unknown> | null {
    if (value === undefined || value === null) return null;
    return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
  }
}
