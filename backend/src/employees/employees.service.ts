import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AccessScopeService } from '../access-control/access-scope.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { UpdateEmployeeDto } from './dto/update-employee.dto';
import { Employee, EmployeeStatus } from './entities/employee.entity';

@Injectable()
export class EmployeesService {
  constructor(
    @InjectRepository(Employee)
    private readonly employeesRepository: Repository<Employee>,
    private readonly scope: AccessScopeService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async findAll(userId: number): Promise<Employee[]> {
    const permission = await this.scope.permission(userId, 'Employees');

    return this.employeesRepository.find({
      where: this.scope.where(permission.access, userId),
      order: {
        createdAt: 'DESC',
        id: 'DESC',
      },
    });
  }

  async findOne(id: number, userId: number): Promise<Employee> {
    const employee = await this.employeesRepository.findOne({ where: { id } });
    if (!employee) throw new NotFoundException('Employee not found.');
    return employee;
  }

  async create(
    dto: CreateEmployeeDto,
    actorId: number,
    ipAddress: string | null,
  ): Promise<Employee> {
    await this.ensureEmailUnique(dto.email ?? null);
    await this.ensureStaffCodeUnique(dto.staffCode ?? null);

    const customStaffCode = this.text(dto.staffCode);
    const assignedUserId = await this.scope.activeAssignee(
      dto.assignedUserId ?? actorId,
    );
    const saved = await this.employeesRepository.manager.transaction(
      async (manager) => {
        const temporaryStaffCode = `TMP-${randomUUID()}`;
        const created = await manager.save(
          Employee,
          manager.create(Employee, {
            staffCode: customStaffCode ?? temporaryStaffCode,
            fullName: dto.fullName.trim().replace(/\s+/g, ' '),
            department: this.text(dto.department),
            email: this.email(dto.email),
            phone: this.text(dto.phone),
            jobTitle: this.text(dto.jobTitle),
            location: this.text(dto.location),
            status: dto.status,
            createdByUserId: actorId,
            assignedUserId,
          }),
        );

        if (!customStaffCode) {
          created.staffCode = this.staffCode(created.id);
          return manager.save(Employee, created);
        }

        return created;
      },
    );

    await this.auditLogs.create({
      userId: actorId,
      ipAddress,
      action: 'CREATE',
      module: 'Employees',
      entityType: 'Employee',
      entityId: String(saved.id),
      description: `Created employee ${saved.fullName} (${saved.staffCode})`,
      newValues: saved,
    });

    return saved;
  }

  async update(
    id: number,
    dto: UpdateEmployeeDto,
    actorId: number,
    ipAddress: string | null,
  ): Promise<Employee> {
    const existing = await this.findOne(id, actorId);
    const before = { ...existing };

    await this.ensureEmailUnique(
      dto.email === undefined ? existing.email : dto.email,
      id,
    );
    if (dto.staffCode !== undefined) {
      await this.ensureStaffCodeUnique(dto.staffCode, id);
    }

    const changes: Partial<Employee> = {};
    if (dto.assignedUserId !== undefined)
      changes.assignedUserId = await this.scope.activeAssignee(
        dto.assignedUserId,
      );
    if (dto.staffCode !== undefined) {
      const normalizedCode = this.text(dto.staffCode);
      if (normalizedCode) {
        changes.staffCode = normalizedCode;
      }
    }
    if (dto.fullName !== undefined) {
      changes.fullName = dto.fullName.trim().replace(/\s+/g, ' ');
    }
    if (dto.department !== undefined) {
      changes.department = this.text(dto.department);
    }
    if (dto.email !== undefined) changes.email = this.email(dto.email);
    if (dto.phone !== undefined) changes.phone = this.text(dto.phone);
    if (dto.jobTitle !== undefined) changes.jobTitle = this.text(dto.jobTitle);
    if (dto.location !== undefined) changes.location = this.text(dto.location);
    if (dto.status !== undefined) changes.status = dto.status;

    await this.employeesRepository.update(id, changes);
    const updated = await this.findOne(id, actorId);

    await this.auditLogs.create({
      userId: actorId,
      ipAddress,
      action: 'UPDATE',
      module: 'Employees',
      entityType: 'Employee',
      entityId: String(id),
      description: `Updated employee ${updated.fullName} (${updated.staffCode})`,
      oldValues: before,
      newValues: updated,
    });

    return updated;
  }

  async updateStatus(
    id: number,
    status: EmployeeStatus,
    actorId: number,
    ipAddress: string | null,
  ): Promise<Employee> {
    const employee = await this.findOne(id, actorId);
    const previousStatus = employee.status;
    if (previousStatus === status) return employee;

    employee.status = status;
    const updated = await this.employeesRepository.save(employee);

    await this.auditLogs.create({
      userId: actorId,
      ipAddress,
      action: status === EmployeeStatus.ACTIVE ? 'ACTIVATE' : 'DEACTIVATE',
      module: 'Employees',
      entityType: 'Employee',
      entityId: String(id),
      description: `${status === EmployeeStatus.ACTIVE ? 'Activated' : 'Deactivated'} employee ${updated.fullName}`,
      oldValues: { status: previousStatus },
      newValues: { status },
    });

    return updated;
  }

  private staffCode(id: number): string {
    return `EMP-${String(id).padStart(6, '0')}`;
  }

  private async ensureStaffCodeUnique(
    staffCode: string | null | undefined,
    excludedId?: number,
  ): Promise<void> {
    const normalizedCode = this.text(staffCode);
    if (!normalizedCode) return;

    const query = this.employeesRepository
      .createQueryBuilder('employee')
      .where('LOWER(employee.staffCode) = LOWER(:staffCode)', {
        staffCode: normalizedCode,
      });

    if (excludedId) {
      query.andWhere('employee.id != :excludedId', { excludedId });
    }

    if (await query.getOne()) {
      throw new ConflictException('Employee ID already exists.');
    }
  }

  private async ensureEmailUnique(
    email: string | null | undefined,
    excludedId?: number,
  ): Promise<void> {
    const normalizedEmail = this.email(email);
    if (!normalizedEmail) return;

    const query = this.employeesRepository
      .createQueryBuilder('employee')
      .where('LOWER(employee.email) = LOWER(:email)', {
        email: normalizedEmail,
      });

    if (excludedId) {
      query.andWhere('employee.id != :excludedId', { excludedId });
    }

    if (await query.getOne()) {
      throw new ConflictException('Employee email already exists.');
    }
  }

  private text(value: string | null | undefined): string | null {
    const normalized = value?.trim();
    return normalized ? normalized : null;
  }

  private email(value: string | null | undefined): string | null {
    const normalized = value?.trim().toLowerCase();
    return normalized ? normalized : null;
  }
}