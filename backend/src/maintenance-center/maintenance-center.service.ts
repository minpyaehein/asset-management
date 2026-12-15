import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";
import { AccessScopeService } from "../access-control/access-scope.service";
import { AuditLogsService } from "../audit-logs/audit-logs.service";
import { Asset, AssetStatus } from "../assets/entities/asset.entity";
import { RolePermission } from "../roles/entities/role-permission.entity";
import { Role } from "../roles/entities/role.entity";
import { User } from "../users/entities/user.entity";
import { CreateMaintenanceRecordDto } from "./dto/create-maintenance-record.dto";
import { UpdateMaintenanceRecordDto } from "./dto/update-maintenance-record.dto";
import {
  MaintenanceRecord,
  MaintenanceTab,
} from "./entities/maintenance-record.entity";

@Injectable()
export class MaintenanceCenterService {
  constructor(
    @InjectRepository(MaintenanceRecord)
    private readonly repository: Repository<MaintenanceRecord>,
    @InjectRepository(Asset)
    private readonly assetsRepository: Repository<Asset>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Role)
    private readonly rolesRepository: Repository<Role>,
    @InjectRepository(RolePermission)
    private readonly permissionsRepository: Repository<RolePermission>,
    private readonly accessScope: AccessScopeService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async findAll(tab: string | undefined, userId: number) {
    const permission = await this.getPermission(userId);
    if (!permission.canView) {
      throw new ForbiddenException("View permission is required.");
    }

    const where = {
      ...(tab ? { tab } : {}),
      ...this.accessScope.where(permission.access, userId),
    };

    return this.repository.find({
      where,
      order: { date: "DESC", id: "DESC" },
    });
  }

  async findOne(id: number, userId: number) {
    const permission = await this.getPermission(userId);
    const record = await this.repository.findOne({ where: { id } });

    if (!record) throw new NotFoundException("Maintenance record not found.");

    this.accessScope.assertRecord(permission.access, userId, record, "access maintenance record");

    return record;
  }

  async create(
    dto: CreateMaintenanceRecordDto,
    actorId: number,
    ipAddress: string | null,
  ) {
    const permission = await this.getPermission(actorId);
    if (!permission.canAdd) {
      throw new ForbiddenException("Add permission is required.");
    }

    if (dto.cost != null && dto.cost < 0) {
      throw new BadRequestException("Maintenance cost cannot be negative.");
    }

    const assignedUserId = await this.accessScope.activeAssignee(
      dto.assignedUserId ?? actorId,
    );
    const tabValue = dto.tab?.trim() || MaintenanceTab.MAINTENANCE;

    const saved = await this.repository.manager.transaction(async (manager) => {
      const asset = await this.lockAsset(manager, dto.assetTag);
      if ([AssetStatus.INACTIVE, AssetStatus.RETIRED].includes(asset.status)) {
        throw new BadRequestException("Inactive or retired assets cannot be selected for maintenance.");
      }
      if (!["completed", "cancelled", "canceled"].includes((dto.status ?? "Scheduled").trim().toLowerCase())) {
        await this.ensureNoOtherOpenMaintenance(manager, dto.assetTag);
      }
      const created = await manager.save(
        MaintenanceRecord,
        manager.create(MaintenanceRecord, {
          recordCode: `TMP-${randomUUID()}`,
          tab: tabValue,
          assetTag: dto.assetTag.trim(),
          type: dto.type.trim(),
          date: dto.date,
          technician: this.text(dto.technician),
          status: this.text(dto.status),
          cost: dto.cost != null ? dto.cost.toFixed(2) : null,
          detail: this.text(dto.detail),
          isActive: true,
          createdByUserId: actorId,
          assignedUserId,
        }),
      );
      created.recordCode = `MNT-${String(created.id).padStart(6, "0")}`;
      const savedRecord = await manager.save(MaintenanceRecord, created);
      await this.syncAssetStatus(manager, asset);
      return savedRecord;
    });

    await this.auditLogs.create({
      userId: actorId,
      ipAddress,
      action: "CREATE",
      module: "Maintenance Center",
      entityType: "MaintenanceRecord",
      entityId: String(saved.id),
      description: `Created maintenance record ${saved.recordCode}`,
      newValues: saved,
    });

    return saved;
  }

  async update(
    id: number,
    dto: UpdateMaintenanceRecordDto,
    actorId: number,
    ipAddress: string | null,
  ) {
    const permission = await this.getPermission(actorId);
    if (!permission.canEdit) {
      throw new ForbiddenException("Edit permission is required.");
    }

    const existing = await this.findOne(id, actorId);
    const before = { ...existing };

    if (dto.cost != null && dto.cost < 0) {
      throw new BadRequestException("Maintenance cost cannot be negative.");
    }

    if (dto.assetTag !== undefined && dto.assetTag.trim().toLowerCase() !== existing.assetTag.trim().toLowerCase()) {
      throw new BadRequestException("Asset Tag cannot be changed on an existing maintenance record. Create a new record for another asset.");
    }
    const assignedUserId = dto.assignedUserId === undefined
      ? undefined : await this.accessScope.activeAssignee(dto.assignedUserId);
    await this.repository.manager.transaction(async manager => {
      const asset = await this.lockAsset(manager, existing.assetTag);
      const nextStatus = (dto.status === undefined ? existing.status : dto.status)?.trim().toLowerCase() ?? "scheduled";
      if (existing.isActive && !["completed", "cancelled", "canceled"].includes(nextStatus)) {
        await this.ensureNoOtherOpenMaintenance(manager, existing.assetTag, id);
      }
      await manager.getRepository(MaintenanceRecord).update(id, {
        ...(assignedUserId !== undefined ? { assignedUserId } : {}),

        ...(dto.type !== undefined ? { type: dto.type.trim() } : {}),
        ...(dto.date !== undefined ? { date: dto.date } : {}),
        ...(dto.technician !== undefined ? { technician: this.text(dto.technician) } : {}),
        ...(dto.status !== undefined ? { status: this.text(dto.status) } : {}),
        ...(dto.cost !== undefined ? { cost: dto.cost != null ? dto.cost.toFixed(2) : null } : {}),
        ...(dto.detail !== undefined ? { detail: this.text(dto.detail) } : {}),
      });
      await this.syncAssetStatus(manager, asset);
    });
    const updated = await this.findOne(id, actorId);

    await this.auditLogs.create({
      userId: actorId,
      ipAddress,
      action: "UPDATE",
      module: "Maintenance Center",
      entityType: "MaintenanceRecord",
      entityId: String(id),
      description: `Updated maintenance record ${updated.recordCode}`,
      oldValues: before,
      newValues: updated,
    });

    return updated;
  }

  async updateActive(
    id: number,
    isActive: boolean,
    actorId: number,
    ipAddress: string | null,
  ) {
    const permission = await this.getPermission(actorId);
    if (!permission.canDeactivate) {
      throw new ForbiddenException("Deactivate permission is required.");
    }

    const record = await this.findOne(id, actorId);
    const previous = record.isActive;
    const updated = await this.repository.manager.transaction(async manager => {
      const asset = await this.lockAsset(manager, record.assetTag);
      if (isActive && this.isOpen({ ...record, isActive: true })) {
        await this.ensureNoOtherOpenMaintenance(manager, record.assetTag, id);
      }
      record.isActive = isActive;
      const saved = await manager.save(MaintenanceRecord, record);
      await this.syncAssetStatus(manager, asset);
      return saved;
    });

    await this.auditLogs.create({
      userId: actorId,
      ipAddress,
      action: isActive ? "ACTIVATE" : "DEACTIVATE",
      module: "Maintenance Center",
      entityType: "MaintenanceRecord",
      entityId: String(id),
      description: `${isActive ? "Activated" : "Deactivated"} maintenance record ${record.recordCode}`,
      oldValues: { isActive: previous },
      newValues: { isActive },
    });

    return updated;
  }

  private isOpen(record: MaintenanceRecord): boolean {
    if (!record.isActive) return false;
    const status = (record.status ?? "").trim().toLowerCase();
    return !["completed", "complete", "cancelled", "canceled"].includes(status);
  }

  private async lockAsset(manager: EntityManager, assetTag: string): Promise<Asset> {
    const asset = await manager.getRepository(Asset).createQueryBuilder("asset")
      .where("LOWER(asset.assetTag) = LOWER(:tag)", { tag: assetTag.trim() })
      .setLock("pessimistic_write").getOne();
    if (!asset) throw new NotFoundException("Selected asset was not found.");
    return asset;
  }

  /** Synchronizes one asset after a maintenance change, within the same transaction. */
  private async syncAssetStatus(manager: EntityManager, asset: Asset): Promise<void> {
    const repo = manager.getRepository(MaintenanceRecord);
    const records = await repo.createQueryBuilder("record")
      .where("LOWER(record.assetTag) = LOWER(:tag)", { tag: asset.assetTag })
      .orderBy("record.id", "ASC").getMany();
    const open = records.filter(record => this.isOpen(record));
    if (open.length) {
      if ([AssetStatus.INACTIVE, AssetStatus.RETIRED].includes(asset.status)) {
        throw new BadRequestException("Inactive or retired assets cannot enter maintenance.");
      }
      if (asset.status !== AssetStatus.MAINTENANCE) {
        // The first open record remembers the original status for the entire open period.
        const first = open[0];
        first.previousAssetStatus = asset.status;
        await repo.save(first);
        asset.status = AssetStatus.MAINTENANCE;
        await manager.save(Asset, asset);
      }
      return;
    }
    if (asset.status !== AssetStatus.MAINTENANCE) return;
    const original = records.find(record => record.previousAssetStatus != null)?.previousAssetStatus;
    if (!original || original === AssetStatus.MAINTENANCE) {
      // Existing legacy maintenance records may not have a recorded prior status.
      throw new ConflictException("Previous asset status is unknown. Restore the asset status manually.");
    }
    asset.status = original;
    await manager.save(Asset, asset);
    // Clear the old marker after restoration so future cycles capture a fresh status.
    await repo.createQueryBuilder().update().set({ previousAssetStatus: null })
      .where("LOWER(asset_tag) = LOWER(:tag)", { tag: asset.assetTag }).execute();
  }

  /** One unfinished active maintenance record per asset, regardless of user scope. */
  private async ensureNoOtherOpenMaintenance(
    manager: EntityManager,
    assetTag: string,
    excludedId?: number,
  ): Promise<void> {
    const records = await manager.getRepository(MaintenanceRecord)
      .createQueryBuilder("record")
      .where("LOWER(TRIM(record.assetTag)) = LOWER(:assetTag)", { assetTag: assetTag.trim() })
      .andWhere("record.isActive = :active", { active: true })
      .andWhere("LOWER(TRIM(COALESCE(record.status, ''))) NOT IN (:...closed)", {
        closed: ["completed", "cancelled", "canceled"],
      })
      .getMany();
    if (records.some(record => record.id !== excludedId)) {
      throw new ConflictException(
        "This asset already has an open maintenance record. Complete or cancel it before creating another.",
      );
    }
  }

  private async ensureUnique(recordCode: string, excludedId?: number) {
    const query = this.repository
      .createQueryBuilder("record")
      .where("LOWER(record.recordCode) = LOWER(:recordCode)", {
        recordCode: recordCode.trim(),
      });

    if (excludedId) {
      query.andWhere("record.id != :excludedId", { excludedId });
    }

    if (await query.getOne()) {
      throw new ConflictException("Maintenance record ID already exists.");
    }
  }

  private getPermission(userId: number) {
    return this.accessScope.permission(userId, "Maintenance Center");
  }

  private text(value: string | null | undefined): string | null {
    const normalized = value?.trim();
    return normalized ? normalized : null;
  }
}
