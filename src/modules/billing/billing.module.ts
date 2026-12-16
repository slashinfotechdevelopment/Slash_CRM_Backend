import { EmailModule } from '../../common/email/email.module';
import { ProjectsModule } from '../projects/projects.module';
import { BillingAdjustmentsService } from './services/billing-adjustments.service';
import { BillingSharingService } from './services/billing-sharing.service';
import { BillingSharingController, PublicBillingController } from './controllers/billing-sharing.controller';
import { BillingWorkService } from './services/billing-work.service';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ClientModule } from '../clients/client.module';
import { CommercialDocumentsModule } from '../commercial-documents/commercial-documents.module';
import { DealsModule } from '../deals/deals.module';
import { ProjectAccessModule } from '../projects/project-access.module';
import { QuotationModule } from '../quotations/quotation.module';
import { SettingsModule } from '../settings/settings.module';
import { BillingAccessService } from './services/billing-access.service';
import { BillingDebitsService } from './services/billing-debits.service';
import { BillingRevisionService } from './services/billing-revision.service';
import { BillingController } from './controllers/billing.controller';
import { BillingDirectService } from './services/billing-direct.service';
import { BillingDraftsService } from './services/billing-drafts.service';
import { BillingMilestonesService } from './services/billing-milestones.service';
import { BillingLifecycleService } from './services/billing-lifecycle.service';
import { BillingPartiesService } from './services/billing-parties.service';
import { BillingDocumentSettingsService } from './services/billing-document-settings.service';
import { BillingDocumentsService } from './services/billing-documents.service';
import { BillingPolicyService } from './services/billing-policy.service';
import { BillingRelatedService } from './services/billing-related.service';
import { BillingReportExportsService } from './services/billing-report-exports.service';
import { BillingStipendReportService } from './services/billing-stipend-report.service';
import { BillingReadsService } from './services/billing-reads.service';
import { BillingLookupsService } from './services/billing-lookups.service';
import { BillingSourceTaxService } from './services/billing-source-tax.service';
import { BillingSourcesService } from './services/billing-sources.service';
import { BillingSchedulesService } from './services/billing-schedules.service';

@Module({
  imports: [AuthModule, ClientModule, CommercialDocumentsModule, DealsModule, ProjectAccessModule, QuotationModule, SettingsModule, ProjectsModule, EmailModule],
  controllers: [BillingController, BillingSharingController, PublicBillingController],
  providers: [BillingAccessService, BillingDirectService, BillingDraftsService, BillingLifecycleService, BillingPartiesService, BillingDocumentsService, BillingDocumentSettingsService, BillingPolicyService, BillingReadsService, BillingSourcesService, BillingSchedulesService, BillingAdjustmentsService, BillingSharingService, BillingWorkService, BillingLookupsService, BillingDebitsService, BillingRevisionService, BillingRelatedService, BillingSourceTaxService, BillingReportExportsService, BillingStipendReportService, BillingMilestonesService],
  exports: [BillingAccessService, BillingReadsService],
})
export class BillingModule {}
