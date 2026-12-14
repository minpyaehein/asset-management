import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuditLogsModule } from "../audit-logs/audit-logs.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { Role } from "../roles/entities/role.entity";
import { User } from "./entities/user.entity";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";
import { ResetMfaService } from "./reset-mfa.service";
import { MfaCryptoService } from "../auth/mfa-crypto.service";

@Module({
  imports: [TypeOrmModule.forFeature([User, Role]), AuditLogsModule, NotificationsModule],
  controllers: [UsersController],
  providers: [UsersService, ResetMfaService, MfaCryptoService],
  exports: [UsersService],
})
export class UsersModule {}
