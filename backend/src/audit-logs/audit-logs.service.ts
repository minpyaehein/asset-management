import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AccessScopeService } from '../access-control/access-scope.service';
import { AuditLog } from './entities/audit-log.entity';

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

  async findAll(
    userId: number,
    from?: string,
    to?: string,
  ): Promise<AuditLog[]> {
    const permission = await this.scope.permission(userId, 'Audit Logs');
    if (!permission.canView)
      throw new ForbiddenException('View permission is required.');
    const valid = (v: string) =>
      /^\d{4}-\d{2}-\d{2}$/.test(v) &&
      !Number.isNaN(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v;
    if (
      (from && !valid(from)) ||
      (to && !valid(to)) ||
      (from && to && from > to)
    )
      throw new BadRequestException('Invalid date range.');
    const query = this.repository.createQueryBuilder('log');
    if (permission.access === 'Own Only' || permission.access === 'Assigned')
      query.andWhere('log.userId = :userId', { userId });
    else if (permission.access !== 'All')
      throw new ForbiddenException('Unsupported scope.');
    if (from)
      query.andWhere('log.createdAt >= :from', {
        from: `${from}T00:00:00+06:30`,
      });
    if (to)
      query.andWhere('log.createdAt < :to', {
        to: new Date(
          new Date(`${to}T00:00:00+06:30`).getTime() + 86400000,
        ).toISOString(),
      });
    return query
      .orderBy('log.createdAt', 'DESC')
      .addOrderBy('log.id', 'DESC')
      .take(1000)
      .getMany();
  }

  private jsonObject(value: unknown): Record<string, unknown> | null {
    if (value === undefined || value === null) return null;
    return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
  }
}
