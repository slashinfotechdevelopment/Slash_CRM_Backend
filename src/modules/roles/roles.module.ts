import { Module } from '@nestjs/common';
import { RolesController } from './controllers/roles.controller';
import { RoleQueryRepository } from './repositories/role-query.repository';
import { RoleDelegationService } from './services/role-delegation.service';
import { RoleLifecycleService } from './services/role-lifecycle.service';
import { RoleGrantService } from './services/role-grant.service';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [DatabaseModule, AuditModule, AuthModule],
  controllers: [RolesController],
  providers: [RoleQueryRepository, RoleDelegationService, RoleLifecycleService, RoleGrantService],
  exports: [RoleQueryRepository, RoleDelegationService, RoleLifecycleService, RoleGrantService],
})
export class RolesModule {}

