import { Module } from '@nestjs/common';
import { DepartmentsController } from './controllers/departments.controller';
import { DepartmentQueryService } from './services/department-query.service';
import { DepartmentLifecycleService } from './services/department-lifecycle.service';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../../common/audit/audit.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [DatabaseModule, AuditModule, AuthModule],
  controllers: [DepartmentsController],
  providers: [DepartmentQueryService, DepartmentLifecycleService],
  exports: [DepartmentQueryService, DepartmentLifecycleService],
})
export class DepartmentsModule {}
