import { Module } from '@nestjs/common';
import { EmailModule } from '../../common/email/email.module';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { ClientModule } from '../clients/client.module';
import { DealsModule } from '../deals/deals.module';
import { LeadsModule } from '../leads/leads.module';
import { PaymentsModule } from '../payments/payments.module';
import { ProjectAccessModule } from '../projects/project-access.module';
import { ProjectsModule } from '../projects/projects.module';
import { QuotationModule } from '../quotations/quotation.module';
import { SettingsModule } from '../settings/settings.module';
import { SupportModule } from '../support/support.module';
import { NotificationEmailService } from './services/notification-email.service';
import { NotificationConfigService } from './services/notification-config.service';
import { NotificationEnvelope } from './types/notification-envelope.types';
import { NotificationHistoryService } from './services/notification-history.service';
import { NotificationInboxService } from './services/notification-inbox.service';
import { NotificationIngestService } from './services/notification-ingest.service';
import { NotificationLeasesService } from './services/notification-leases.service';
import { NotificationRecipientsService } from './services/notification-recipients.service';
import { NotificationRecordAccessService } from './services/notification-record-access.service';
import { NotificationRecordsService } from './services/notification-records.service';
import { NotificationReminderSourcesService } from './services/notification-reminder-sources.service';
import { NotificationRemindersService } from './services/notification-reminders.service';
import { NotificationRetentionService } from './services/notification-retention.service';
import { NotificationWorkerService } from './services/notification-worker.service';
import { NotificationAdminController, NotificationsController } from './controllers/notifications.controller';

@Module({
  imports: [AuthModule, DatabaseModule, EmailModule, SettingsModule, ClientModule, LeadsModule, DealsModule,
    BillingModule, PaymentsModule, ProjectAccessModule, ProjectsModule, QuotationModule, SupportModule],
  exports: [NotificationInboxService],
  controllers: [NotificationsController, NotificationAdminController],
  providers: [NotificationConfigService, NotificationHistoryService, NotificationInboxService, NotificationRecipientsService, NotificationRecordAccessService,
    NotificationRecordsService, NotificationReminderSourcesService, NotificationRemindersService, NotificationRetentionService, NotificationIngestService,
    NotificationLeasesService, NotificationEnvelope, NotificationEmailService, NotificationWorkerService],
})
export class NotificationsModule {}
