import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { AdminDashboardController } from './controllers/admin-dashboard.controller';
import { AdminDashboardEmployeeActivityService } from './services/admin-dashboard-employee-activity.service';
import { AdminDashboardEmployeeTasksService } from './services/admin-dashboard-employee-tasks.service';
import { AdminDashboardLeadsSummaryService } from './services/admin-dashboard-leads-summary.service';
import { AdminDashboardLeadsBySourceService } from './services/admin-dashboard-leads-by-source.service';
import { SuperAdminGuard } from './guards/super-admin.guard';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [AdminDashboardController],
  providers: [AdminDashboardEmployeeActivityService, AdminDashboardEmployeeTasksService, AdminDashboardLeadsSummaryService, AdminDashboardLeadsBySourceService, SuperAdminGuard],
  exports: [AdminDashboardEmployeeActivityService, AdminDashboardEmployeeTasksService, AdminDashboardLeadsSummaryService, AdminDashboardLeadsBySourceService],
})
export class AdminDashboardModule {}
