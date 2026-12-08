import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { AccessLevel, RolePermission } from "../roles/entities/role-permission.entity";
import { Role } from "../roles/entities/role.entity";
import { User, UserStatus } from "../users/entities/user.entity";

@Injectable()
export class AccessScopeService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Role) private readonly roles: Repository<Role>,
    @InjectRepository(RolePermission) private readonly permissions: Repository<RolePermission>,
  ) {}

  async permission(userId: number, module: string): Promise<RolePermission> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException("Current user was not found.");
    if (user.status !== UserStatus.ACTIVE) throw new ForbiddenException("Your user account is inactive.");
    const role = await this.roles.findOne({ where: { id: user.roleId } });
    if (!role) throw new NotFoundException("Assigned role was not found.");
    if (!role.isActive) throw new ForbiddenException("Your assigned role is inactive.");
    const permission = await this.permissions.findOne({ where: { roleId: role.id, module } });
    if (!permission) throw new ForbiddenException(`${module} permission is not configured.`);
    return permission;
  }

  where(access: AccessLevel, userId: number) {
    if (access === AccessLevel.OWN_ONLY) return { createdByUserId: userId };
    if (access === AccessLevel.ASSIGNED) return { assignedUserId: userId };
    return {};
  }

  assertRecord(access: AccessLevel, userId: number, record: { createdByUserId: number | null; assignedUserId: number | null }, label: string) {
    const allowed = access === AccessLevel.ALL ||
      (access === AccessLevel.OWN_ONLY && record.createdByUserId === userId) ||
      (access === AccessLevel.ASSIGNED && record.assignedUserId === userId);
    if (!allowed) throw new ForbiddenException(`You do not have access to this ${label}.`);
  }

  async activeAssignee(value: number | null | undefined): Promise<number | null> {
    if (value == null) return null;
    const user = await this.users.findOne({ where: { id: value } });
    if (!user) throw new NotFoundException("Assigned user was not found.");
    if (user.status !== UserStatus.ACTIVE) throw new ForbiddenException("Only active users can be assigned.");
    return user.id;
  }
}
