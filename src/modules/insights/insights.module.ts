import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { ChangeOrdersModule } from '../change-orders/change-orders.module';
import { OperationalApprovalsRepository } from './repositories/operational-approvals.repository';
import { ClientModule } from '../clients/client.module';
import { CommercialDocumentsModule } from '../commercial-documents/commercial-documents.module';
import { DealsModule } from '../deals/deals.module';
import { LeadsModule } from '../leads/leads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PaymentsModule } from '../payments/payments.module';
import { ProjectAccessModule } from '../projects/project-access.module';
import { ProjectsModule } from '../projects/projects.module';
import { QuotationModule } from '../quotations/quotation.module';
import { SupportModule } from '../support/support.module';
import { TasksModule } from '../tasks/tasks.module';
import { TrainingModule } from '../training/training.module';
import { UsersModule } from '../users/users.module';
import { DashboardService } from './services/dashboard.service';
import { InsightAccessService } from './services/insight-access.service';
import { InsightsController } from './controllers/insights.controller';
import { InsightsExportService } from './services/insights-export.service';
import { InsightLayoutRepository } from './repositories/insight-layout.repository';
import { LayoutService } from './services/layout.service';
import { ReportsService } from './services/reports.service';
import { ApprovalMetricsRepository } from './repositories/approval-metrics.repository';
import { ProjectCostReportsRepository } from './repositories/project-cost-reports.repository';
import { FinanceReportsRepository } from './repositories/finance-reports.repository';
import { FinanceMetricsRepository } from './repositories/finance-metrics.repository';
import { NotificationMetricsRepository } from './repositories/notification-metrics.repository';
import { SupportMetricsRepository } from './repositories/support-metrics.repository';

@Module({
  imports: [AuthModule, ClientModule, LeadsModule, DealsModule, QuotationModule, ProjectAccessModule, ProjectsModule,
    TasksModule, UsersModule, BillingModule, PaymentsModule, ChangeOrdersModule, SupportModule, NotificationsModule, CommercialDocumentsModule, TrainingModule],
  controllers: [InsightsController],
  providers: [InsightAccessService, InsightLayoutRepository, LayoutService, DashboardService, FinanceMetricsRepository, SupportMetricsRepository,
    NotificationMetricsRepository, ApprovalMetricsRepository, ReportsService, InsightsExportService, FinanceReportsRepository, ProjectCostReportsRepository, OperationalApprovalsRepository],
})
export class InsightsModule {}
