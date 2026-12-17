import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AccessScopeService } from '../access-control/access-scope.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { BulkImportAssetsDto } from './dto/bulk-import-assets.dto';
import { BulkImportResult } from './dto/bulk-import-result.dto';
import { CreateAssetDto } from './dto/create-asset.dto';
import { UpdateAssetDto } from './dto/update-asset.dto';
import { Asset, AssetStatus } from './entities/asset.entity';

@Injectable()
export class AssetsService {
  constructor(
    @InjectRepository(Asset) private readonly repo: Repository<Asset>,
    private readonly scope: AccessScopeService,
    private readonly audit: AuditLogsService,
  ) {}

  async findAll(userId: number) {
    const p = await this.scope.permission(userId, 'Assets & Hardware');
    return this.repo.find({
      where: this.scope.where(p.access, userId),
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }

  async findOne(id: number, userId: number) {
    const p = await this.scope.permission(userId, 'Assets & Hardware');
    const r = await this.repo.findOne({ where: { id } });
    if (!r) throw new NotFoundException('Asset not found.');
    this.scope.assertRecord(p.access, userId, r, 'asset');
    return r;
  }

  async create(dto: CreateAssetDto, actorId: number, ip: string | null) {
    await this.unique(dto.assetTag, dto.serialNumber);
    this.dates(dto.purchaseDate ?? null, dto.warrantyEnd ?? null);
    const assignedUserId = await this.scope.activeAssignee(
      dto.assignedUserId ?? actorId,
    );
    const saved = await this.repo.save(
      this.repo.create({
        ...dto,
        assetTag: dto.assetTag.trim(),
        category: dto.category.trim(),
        brand: this.text(dto.brand),
        model: this.text(dto.model),
        serialNumber: this.text(dto.serialNumber),
        isSoftwareInstallable: Boolean(dto.isSoftwareInstallable),
        assignedTo: this.text(dto.assignedTo),
        purchaseCost:
          dto.purchaseCost == null ? null : dto.purchaseCost.toFixed(2),
        location: this.text(dto.location),
        notes: this.text(dto.notes),
        createdByUserId: actorId,
        assignedUserId,
      }),
    );
    await this.audit.create({
      userId: actorId,
      ipAddress: ip,
      action: 'CREATE',
      module: 'Assets & Hardware',
      entityType: 'Asset',
      entityId: String(saved.id),
      description: `Created asset ${saved.assetTag}`,
      newValues: saved,
    });
    return saved;
  }

  async update(
    id: number,
    dto: UpdateAssetDto,
    actorId: number,
    ip: string | null,
  ) {
    const before = await this.findOne(id, actorId);
    await this.unique(
      dto.assetTag ?? before.assetTag,
      dto.serialNumber === undefined ? before.serialNumber : dto.serialNumber,
      id,
    );
    const assigned =
      dto.assignedUserId === undefined
        ? undefined
        : await this.scope.activeAssignee(dto.assignedUserId);
    const changes: any = { ...dto };
    if (dto.purchaseCost !== undefined)
      changes.purchaseCost =
        dto.purchaseCost == null ? null : dto.purchaseCost.toFixed(2);
    if (dto.isSoftwareInstallable !== undefined)
      changes.isSoftwareInstallable = Boolean(dto.isSoftwareInstallable);
    if (assigned !== undefined) changes.assignedUserId = assigned;
    await this.repo.update(id, changes);
    const updated = await this.findOne(id, actorId);
    await this.audit.create({
      userId: actorId,
      ipAddress: ip,
      action: 'UPDATE',
      module: 'Assets & Hardware',
      entityType: 'Asset',
      entityId: String(id),
      description: `Updated asset ${updated.assetTag}`,
      oldValues: before,
      newValues: updated,
    });
    return updated;
  }

  async updateStatus(
    id: number,
    status: AssetStatus,
    actorId: number,
    ip: string | null,
  ) {
    const r = await this.findOne(id, actorId);
    const old = r.status;
    r.status = status;
    const u = await this.repo.save(r);
    await this.audit.create({
      userId: actorId,
      ipAddress: ip,
      action: status === AssetStatus.INACTIVE ? 'DEACTIVATE' : 'ACTIVATE',
      module: 'Assets & Hardware',
      entityType: 'Asset',
      entityId: String(id),
      description: `Updated asset ${u.assetTag}`,
      oldValues: { status: old },
      newValues: { status },
    });
    return u;
  }

  async bulkImport(
    dto: BulkImportAssetsDto,
    actorId: number,
    ip: string | null,
  ): Promise<BulkImportResult> {
    const result: BulkImportResult = {
      totalRows: dto.assets.length,
      importedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      skipped: [],
      failed: [],
    };
    for (let i = 0; i < dto.assets.length; i++) {
      try {
        await this.create(dto.assets[i], actorId, ip);
        result.importedCount++;
      } catch (e) {
        result.failed.push({
          row: i + 2,
          assetTag: dto.assets[i].assetTag,
          reason: e instanceof Error ? e.message : 'Import failed.',
        });
        result.failedCount++;
      }
    }
    return result;
  }

  private async unique(
    tag: string,
    serial: string | null | undefined,
    id?: number,
  ) {
    const q = this.repo
      .createQueryBuilder('a')
      .where('LOWER(a.assetTag)=LOWER(:tag)', { tag: tag.trim() });
    if (id) q.andWhere('a.id != :id', { id });
    if (await q.getOne())
      throw new ConflictException('Asset tag already exists.');
  }

  private dates(p: string | null, w: string | null) {
    if (p && w && w < p)
      throw new BadRequestException(
        'Warranty end date cannot be earlier than purchase date.',
      );
  }

  private text(v: string | null | undefined) {
    const x = v?.trim();
    return x || null;
  }
}