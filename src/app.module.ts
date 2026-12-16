import { InsightsModule } from './modules/insights/insights.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { SupportModule } from './modules/support/support.module';
import { BillingModule } from './modules/billing/billing.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { BoundedThrottleStorage } from './common/guards/bounded-throttle.storage';
import { RequestRateLimitGuard } from './common/guards/request-rate-limit.guard';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { EmailModule } from './common/email/email.module';
import { AuditModule } from './common/audit/audit.module';
import { CommonServicesModule } from './common/services/common-services.module';
import { AuthModule } from './modules/auth/auth.module';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { RolesModule } from './modules/roles/roles.module';
import { UsersModule } from './modules/users/users.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { LeadsModule } from './modules/leads/leads.module';
import { DealsModule } from './modules/deals/deals.module';
import { AdminDashboardModule } from './modules/admin-dashboard/admin-dashboard.module';
import { LeaveModule } from './modules/leave/leave.module';
import { DepartmentsModule } from './modules/departments/departments.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { ClientModule } from './modules/clients/client.module';
import { CommercialEngagementModule } from './modules/commercial-engagement/commercial-engagement.module';
import { TrainingModule } from './modules/training/training.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { ProposalsModule } from './modules/proposals/proposals.module';
import { QuotationModule } from './modules/quotations/quotation.module';
import { SettingsModule } from './modules/settings/settings.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.NODE_ENV === 'production',
    }),
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 100 }],
      storage: new BoundedThrottleStorage(),
    }),
    DatabaseModule,
    AuditModule,
    CommonServicesModule,
    EmailModule,
    HealthModule,
    AuthModule,
    PermissionsModule,
    RolesModule,
    UsersModule,
    AttendanceModule,
    TasksModule,
    LeadsModule,
    DealsModule,
    AdminDashboardModule,
    LeaveModule,
    DepartmentsModule,
    CatalogModule,
    ClientModule,
    SettingsModule,
    QuotationModule,
    ProposalsModule,
    ProjectsModule,
    TrainingModule,
    CommercialEngagementModule,
    BillingModule,
    PaymentsModule,
    SupportModule,
    NotificationsModule,
    InsightsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: RequestRateLimitGuard,
    },
  ],
})
export class AppModule { }
