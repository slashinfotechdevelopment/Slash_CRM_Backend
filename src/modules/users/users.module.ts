import { Module } from '@nestjs/common';
import { UsersController } from './controllers/users.controller';
import { UserScopeService } from './services/user-scope.service';
import { UserCreateService } from './services/user-create.service';
import { UserReadService } from './services/user-read.service';
import { UserUpdateService } from './services/user-update.service';
import { UserLifecycleService } from './services/user-lifecycle.service';
import { UserRoleAssignmentService } from './services/user-role-assignment.service';
import { UserDepartmentAssignmentService } from './services/user-department-assignment.service';
import { UserPermissionAssignmentService } from './services/user-permission-assignment.service';
import { UserPermissionQueryService } from './services/user-permission-query.service';
import { UserAdminProtectionRepository } from './repositories/user-admin-protection.repository';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { RolesModule } from '../roles/roles.module';

@Module({
  imports: [DatabaseModule, AuditModule, AuthModule, RolesModule],
  controllers: [UsersController],
  providers: [
    UserScopeService,
    UserCreateService,
    UserReadService,
    UserUpdateService,
    UserLifecycleService,
    UserRoleAssignmentService,
    UserDepartmentAssignmentService,
    UserPermissionAssignmentService,
    UserPermissionQueryService,
    UserAdminProtectionRepository,
  ],
  exports: [UserScopeService],
})
export class UsersModule {}

