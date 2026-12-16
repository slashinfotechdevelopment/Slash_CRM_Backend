import { Module } from '@nestjs/common';
import { EmailModule } from '../../common/email/email.module';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { ClientModule } from '../clients/client.module';
import { CommercialDocumentsModule } from '../commercial-documents/commercial-documents.module';
import { DealsModule } from '../deals/deals.module';
import { LeadsModule } from '../leads/leads.module';
import { PaymentAccessService } from '../payments/services/payment-access.service';
import { ProjectAccessModule } from '../projects/project-access.module';
import { ProjectsModule } from '../projects/projects.module';
import { QuotationModule } from '../quotations/quotation.module';
import { SettingsModule } from '../settings/settings.module';
import { TasksModule } from '../tasks/tasks.module';
import { SupportAccessService } from './services/support-access.service';
import { SupportAttachmentsService } from './services/support-attachments.service';
import { SupportConversationService } from './services/support-conversation.service';
import { SupportLinksService } from './services/support-links.service';
import { SupportReadsService } from './services/support-reads.service';
import { SupportReferencesService } from './services/support-references.service';
import { SupportSettingsService } from './services/support-settings.service';
import { SupportTicketsService } from './services/support-tickets.service';
import { SupportWorkService } from './services/support-work.service';
import { PublicSupportController, SupportController } from './controllers/support.controller';

@Module({
  imports: [AuthModule, DatabaseModule, ClientModule, SettingsModule, CommercialDocumentsModule, EmailModule,
    LeadsModule, DealsModule, QuotationModule, ProjectAccessModule, ProjectsModule, BillingModule, TasksModule],
  exports: [SupportReadsService, SupportAccessService, SupportLinksService],
  controllers: [SupportController, PublicSupportController],
  providers: [SupportAccessService, SupportAttachmentsService, SupportConversationService, SupportLinksService, SupportReadsService, SupportReferencesService,
    SupportSettingsService, SupportTicketsService, SupportWorkService, PaymentAccessService],
})
export class SupportModule {}
