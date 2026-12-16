import { QuotationDocumentsService } from './services/quotation-documents.service';
import { CommercialDocumentsModule } from '../commercial-documents/commercial-documents.module';
import { QuotationDocumentsController } from './controllers/quotation-documents.controller';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ClientModule } from '../clients/client.module';
import { DealsModule } from '../deals/deals.module';
import { LeadsModule } from '../leads/leads.module';
import { SettingsModule } from '../settings/settings.module';
import { QuotationAccessService } from './services/quotation-access.service';
import { QuotationApprovalPolicyService } from './services/quotation-approval-policy.service';
import { QuotationCostsService } from './services/quotation-costs.service';
import { QuotationDraftService } from './services/quotation-draft.service';
import { QuotationDraftsService } from './services/quotation-drafts.service';
import { QuotationItemsService } from './services/quotation-items.service';
import { QuotationLifecycleService } from './services/quotation-lifecycle.service';
import { QuotationLookupsService } from './services/quotation-lookups.service';
import { QuotationReadsService } from './services/quotation-reads.service';
import { QuotationRulesController } from './controllers/quotation-rules.controller';
import { QuotationRulesService } from './services/quotation-rules.service';
import { QuotationSnapshotService } from './services/quotation-snapshot.service';
import { QuotationSourcesService } from './services/quotation-sources.service';
import { QuotationTransactionsService } from './services/quotation-transactions.service';
import { QuotationsController } from './controllers/quotations.controller';

@Module({
  imports: [DatabaseModule, AuthModule, ClientModule, DealsModule, LeadsModule, SettingsModule, CommercialDocumentsModule],
  controllers: [QuotationsController, QuotationRulesController, QuotationDocumentsController],
  exports: [QuotationReadsService, QuotationItemsService, QuotationAccessService, QuotationApprovalPolicyService, QuotationTransactionsService, QuotationSourcesService],
  providers: [QuotationDocumentsService, QuotationTransactionsService, QuotationAccessService, QuotationApprovalPolicyService, QuotationCostsService, QuotationDraftService,
    QuotationDraftsService, QuotationItemsService, QuotationLifecycleService, QuotationLookupsService, QuotationReadsService, QuotationRulesService,
    QuotationSnapshotService, QuotationSourcesService],
})
export class QuotationModule {}
