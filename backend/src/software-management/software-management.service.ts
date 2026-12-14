import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { QueryFailedError, Repository } from "typeorm";
import { Asset, AssetStatus } from "../assets/entities/asset.entity";
import { AccessScopeService } from "../access-control/access-scope.service";
import { AuditLogsService } from "../audit-logs/audit-logs.service";
import { CreateSoftwareRecordDto } from "./dto/create-software-record.dto";
import { UpdateSoftwareRecordDto } from "./dto/update-software-record.dto";
import {
  SoftwareManagementRecord,
  SoftwareRecordType,
} from "./entities/software-management-record.entity";

@Injectable()
export class SoftwareManagementService {
  constructor(
    @InjectRepository(SoftwareManagementRecord)
    private readonly repository: Repository<SoftwareManagementRecord>,
    private readonly scope: AccessScopeService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async findAll(
    type: SoftwareRecordType,
    actorId: number,
  ): Promise<SoftwareManagementRecord[]> {
    const permission = await this.requirePermission(actorId, "canView");
    return this.repository.find({
      where: {
        recordType: type,
        ...this.scope.where(permission.access, actorId),
      },
      order: { createdAt: "DESC", id: "DESC" },
    });
  }

  async create(
    type: SoftwareRecordType,
    dto: CreateSoftwareRecordDto,
    actorId: number,
    ipAddress: string | null,
  ): Promise<SoftwareManagementRecord> {
    await this.requirePermission(actorId, "canAdd");
    this.validate(type, dto);
    const assignedUserId = await this.scope.activeAssignee(
      dto.assignedUserId ?? actorId,
    );
    if (type === SoftwareRecordType.INSTALLATION) {
      await this.validateInstallationAsset(dto.assetTag);
      await this.validateDuplicateInstallation(dto.assetTag, dto.license);
      await this.validateInstallationLicense(dto);
    }

    try {
      const saved = await this.repository.save(
        this.repository.create({
          recordType: type,
          product: this.text(dto.product),
          vendor: this.text(dto.vendor),
          licenseKey: this.text(dto.licenseKey),
          seats: dto.seats ?? null,
          purchasedDate: dto.purchasedDate ?? null,
          expiry: dto.expiry ?? null,
          assetTag: this.text(dto.assetTag),
          license: this.text(dto.license),
          installedDate: dto.installedDate ?? null,
          installedBy: this.text(dto.installedBy),
          reference: this.text(dto.reference),
          owner: this.text(dto.owner),
          status: this.text(dto.status),
          notes: this.text(dto.notes),
          isActive: true,
          createdByUserId: actorId,
          assignedUserId,
        }),
      );

      await this.auditLogs.create({
        userId: actorId,
        ipAddress,
        action: "CREATE",
        module: "Software & Warranty",
        entityType: "SoftwareManagementRecord",
        entityId: String(saved.id),
        description: `Created ${type} record ${this.label(saved)}`,
        newValues: saved,
      });

      return saved;
    } catch (error) {
      this.rethrowDatabaseError(error);
    }
  }

  async update(
    type: SoftwareRecordType,
    id: number,
    dto: UpdateSoftwareRecordDto,
    actorId: number,
    ipAddress: string | null,
  ): Promise<SoftwareManagementRecord> {
    await this.requirePermission(actorId, "canEdit");
    const existing = await this.findOne(type, id, actorId);
    const before = { ...existing };
    const merged: CreateSoftwareRecordDto = {
      product: dto.product === undefined ? existing.product : dto.product,
      vendor: dto.vendor === undefined ? existing.vendor : dto.vendor,
      licenseKey:
        dto.licenseKey === undefined ? existing.licenseKey : dto.licenseKey,
      seats: dto.seats === undefined ? existing.seats : dto.seats,
      purchasedDate:
        dto.purchasedDate === undefined
          ? existing.purchasedDate
          : dto.purchasedDate,
      expiry: dto.expiry === undefined ? existing.expiry : dto.expiry,
      assetTag: dto.assetTag === undefined ? existing.assetTag : dto.assetTag,
      license: dto.license === undefined ? existing.license : dto.license,
      installedDate:
        dto.installedDate === undefined
          ? existing.installedDate
          : dto.installedDate,
      installedBy:
        dto.installedBy === undefined ? existing.installedBy : dto.installedBy,
      reference:
        dto.reference === undefined ? existing.reference : dto.reference,
      owner: dto.owner === undefined ? existing.owner : dto.owner,
      status: dto.status === undefined ? existing.status : dto.status,
      notes: dto.notes === undefined ? existing.notes : dto.notes,
    };

    this.validate(type, merged);
    if (type === SoftwareRecordType.INSTALLATION) {
      if (dto.assetTag !== undefined && dto.assetTag !== existing.assetTag) {
        await this.validateInstallationAsset(merged.assetTag);
      }
      await this.validateDuplicateInstallation(
        merged.assetTag,
        merged.license,
        id,
      );
      await this.validateInstallationLicense(merged, id);
    }

    try {
      const assigned =
        dto.assignedUserId === undefined
          ? undefined
          : await this.scope.activeAssignee(dto.assignedUserId);
      await this.repository.update(id, {
        ...(assigned !== undefined ? { assignedUserId: assigned } : {}),
        ...(dto.product !== undefined
          ? { product: this.text(dto.product) }
          : {}),
        ...(dto.vendor !== undefined ? { vendor: this.text(dto.vendor) } : {}),
        ...(dto.licenseKey !== undefined
          ? { licenseKey: this.text(dto.licenseKey) }
          : {}),
        ...(dto.seats !== undefined ? { seats: dto.seats ?? null } : {}),
        ...(dto.purchasedDate !== undefined
          ? { purchasedDate: dto.purchasedDate ?? null }
          : {}),
        ...(dto.expiry !== undefined ? { expiry: dto.expiry ?? null } : {}),
        ...(dto.assetTag !== undefined
          ? { assetTag: this.text(dto.assetTag) }
          : {}),
        ...(dto.license !== undefined
          ? { license: this.text(dto.license) }
          : {}),
        ...(dto.installedDate !== undefined
          ? { installedDate: dto.installedDate ?? null }
          : {}),
        ...(dto.installedBy !== undefined
          ? { installedBy: this.text(dto.installedBy) }
          : {}),
        ...(dto.reference !== undefined
          ? { reference: this.text(dto.reference) }
          : {}),
        ...(dto.owner !== undefined ? { owner: this.text(dto.owner) } : {}),
        ...(dto.status !== undefined
          ? { status: this.text(dto.status) }
          : {}),
        ...(dto.notes !== undefined ? { notes: this.text(dto.notes) } : {}),
      });

      const updated = await this.findOne(type, id, actorId);

      await this.auditLogs.create({
        userId: actorId,
        ipAddress,
        action: "UPDATE",
        module: "Software & Warranty",
        entityType: "SoftwareManagementRecord",
        entityId: String(id),
        description: `Updated ${type} record ${this.label(updated)}`,
        oldValues: before,
        newValues: updated,
      });

      return updated;
    } catch (error) {
      this.rethrowDatabaseError(error);
    }
  }

  async updateStatus(
    type: SoftwareRecordType,
    id: number,
    isActive: boolean,
    actorId: number,
    ipAddress: string | null,
  ): Promise<SoftwareManagementRecord> {
    await this.requirePermission(actorId, "canDeactivate");
    const record = await this.findOne(type, id, actorId);
    const previous = record.isActive;
    record.isActive = isActive;

    try {
      const updated = await this.repository.save(record);

      await this.auditLogs.create({
        userId: actorId,
        ipAddress,
        action: isActive ? "ACTIVATE" : "DEACTIVATE",
        module: "Software & Warranty",
        entityType: "SoftwareManagementRecord",
        entityId: String(id),
        description: `${isActive ? "Activated" : "Deactivated"} ${type} record ${this.label(updated)}`,
        oldValues: { isActive: previous },
        newValues: { isActive },
      });

      return updated;
    } catch (error) {
      this.rethrowDatabaseError(error);
    }
  }

  private async findOne(
    type: SoftwareRecordType,
    id: number,
    userId: number,
  ) {
    const record = await this.repository.findOne({
      where: { id, recordType: type },
    });
    if (!record) throw new NotFoundException("Software record not found.");
    const permission = await this.scope.permission(
      userId,
      "Software & Warranty",
    );
    this.scope.assertRecord(
      permission.access,
      userId,
      record,
      "software record",
    );
    return record;
  }

  private async requirePermission(
    actorId: number,
    action: "canView" | "canAdd" | "canEdit" | "canDeactivate",
  ) {
    const permission = await this.scope.permission(
      actorId,
      "Software & Warranty",
    );
    if (!permission[action]) {
      throw new ForbiddenException(
        `Software & Warranty ${action} permission is required.`,
      );
    }
    return permission;
  }

  private async validateInstallationAsset(
    assetTag: string | null | undefined,
  ): Promise<void> {
    const tag = this.text(assetTag);
    if (!tag) return; // Required-field validation handles missing asset tags.

    const asset = await this.repository.manager.getRepository(Asset).findOne({
      where: { assetTag: tag },
    });
    if (!asset) {
      throw new BadRequestException("The selected asset tag does not exist.");
    }
    if (
      asset.status === AssetStatus.INACTIVE ||
      asset.status === AssetStatus.RETIRED
    ) {
      throw new BadRequestException(
        "Inactive or retired assets cannot be selected for software installations.",
      );
    }
  }

  private async validateDuplicateInstallation(
    assetTag: string | null | undefined,
    license: string | null | undefined,
    excludedInstallationId?: number,
  ): Promise<void> {
    const normalizedAssetTag = this.text(assetTag);
    const normalizedLicense = this.text(license);
    if (!normalizedAssetTag || !normalizedLicense) return;

    const query = this.repository
      .createQueryBuilder("installation")
      .where("installation.recordType = :recordType", {
        recordType: SoftwareRecordType.INSTALLATION,
      })
      .andWhere("LOWER(TRIM(installation.assetTag)) = LOWER(:assetTag)", {
        assetTag: normalizedAssetTag,
      })
      .andWhere("LOWER(TRIM(installation.license)) = LOWER(:license)", {
        license: normalizedLicense,
      });

    if (excludedInstallationId !== undefined) {
      query.andWhere("installation.id != :excludedInstallationId", {
        excludedInstallationId,
      });
    }

    if (await query.getOne()) {
      throw new ConflictException(
        "This Asset Tag and License combination already exists.",
      );
    }
  }

  private async validateInstallationLicense(
    dto: Partial<CreateSoftwareRecordDto>,
    excludedInstallationId?: number,
  ): Promise<void> {
    const product = this.text(dto.license);
    if (!product) return;

    const license = await this.repository.findOne({
      where: {
        recordType: SoftwareRecordType.LICENSE,
        product,
        isActive: true,
      },
    });

    if (!license) {
      throw new BadRequestException(
        "The selected software license is unavailable or inactive.",
      );
    }

    // NULL purchased seats means unlimited installations.
    if (license.seats === null || license.seats === undefined) return;

    if (!Number.isInteger(license.seats) || license.seats <= 0) {
      throw new BadRequestException(
        `${product} has an invalid purchased seat limit.`,
      );
    }

    const query = this.repository
      .createQueryBuilder("installation")
      .where("installation.recordType = :recordType", {
        recordType: SoftwareRecordType.INSTALLATION,
      })
      .andWhere("installation.isActive = :isActive", { isActive: true })
      .andWhere("TRIM(installation.license) = :product", { product });

    if (excludedInstallationId !== undefined) {
      query.andWhere("installation.id != :excludedInstallationId", {
        excludedInstallationId,
      });
    }

    const usedSeats = await query.getCount();
    if (usedSeats >= license.seats) {
      throw new BadRequestException(
        `${product} has reached its seat limit (${usedSeats}/${license.seats}).`,
      );
    }
  }

  private validate(
    type: SoftwareRecordType,
    dto: Partial<CreateSoftwareRecordDto>,
  ) {
    if (type === SoftwareRecordType.LICENSE) {
      if (
        !this.text(dto.product) ||
        !this.text(dto.vendor) ||
        !dto.purchasedDate ||
        !dto.expiry
      ) {
        throw new BadRequestException(
          "Product, vendor, purchased date, and license end date are required.",
        );
      }
    }

    if (type === SoftwareRecordType.INSTALLATION) {
      if (
        !this.text(dto.assetTag) ||
        !this.text(dto.license) ||
        !dto.installedDate ||
        !this.text(dto.installedBy)
      ) {
        throw new BadRequestException(
          "Asset tag, license, installed date, and installed by are required.",
        );
      }
    }

    if (type === SoftwareRecordType.WARRANTY) {
      if (
        !this.text(dto.assetTag) ||
        !this.text(dto.product) ||
        !this.text(dto.vendor) ||
        !this.text(dto.reference) ||
        !dto.expiry ||
        !this.text(dto.status)
      ) {
        throw new BadRequestException(
          "Asset tag, product, vendor, reference, expiry date, and status are required.",
        );
      }
    }
  }

  private text(value: string | null | undefined): string | null {
    const normalized = value?.trim();
    return normalized ? normalized : null;
  }

  private label(record: SoftwareManagementRecord): string {
    return (
      record.product || record.license || record.assetTag || `#${record.id}`
    );
  }

  private rethrowDatabaseError(error: unknown): never {
    if (error instanceof QueryFailedError) {
      const driver = error.driverError as {
        code?: string;
        detail?: string;
        message?: string;
      };

      if (driver.code === "23505") {
        throw new BadRequestException(
          driver.detail ?? "A duplicate software record already exists.",
        );
      }

      if (driver.code === "42P01" || driver.code === "42703") {
        throw new BadRequestException(
          "The Software & Warranty database schema is incomplete. Run fix-software-management-schema.sql.",
        );
      }

      throw new BadRequestException(
        driver.detail ?? driver.message ?? "Unable to save the software record.",
      );
    }

    throw error;
  }
}