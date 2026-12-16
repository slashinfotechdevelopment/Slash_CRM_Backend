import { AcceptanceEvidenceService } from './services/acceptance-evidence.service';
import { Module } from '@nestjs/common';
import { EmailModule } from '../../common/email/email.module';
import { ChangeOrdersModule } from '../change-orders/change-orders.module';
import { AuthModule } from '../auth/auth.module';
import { CommercialDocumentsModule } from '../commercial-documents/commercial-documents.module';
import { DealsModule } from '../deals/deals.module';
import { ProposalsModule } from '../proposals/proposals.module';
import { QuotationModule } from '../quotations/quotation.module';
import { SettingsModule } from '../settings/settings.module';
import { AcceptanceEvidenceController } from './controllers/acceptance-evidence.controller';
import { ChangeOrderAcceptanceService } from './services/change-order-acceptance.service';
import { CommercialCommunicationService } from './services/commercial-communication.service';
import { CommercialEngagementController } from './controllers/commercial-engagement.controller';
import { DocumentLinksService } from './services/document-links.service';
import { PublicDocumentsController } from './controllers/public-documents.controller';
import { QuotationAcceptanceService } from './services/quotation-acceptance.service';
import { SelectionApprovalService } from './services/selection-approval.service';

@Module({
  imports: [ChangeOrdersModule, AuthModule, EmailModule, DealsModule, QuotationModule, ProposalsModule, SettingsModule, CommercialDocumentsModule],
  providers: [AcceptanceEvidenceService, ChangeOrderAcceptanceService, DocumentLinksService, SelectionApprovalService, QuotationAcceptanceService, CommercialCommunicationService],
  controllers: [CommercialEngagementController, PublicDocumentsController, AcceptanceEvidenceController],
})
export class CommercialEngagementModule {}
