import { ProposalAttachmentsService } from './services/proposal-attachments.service';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ClientModule } from '../clients/client.module';
import { DealsModule } from '../deals/deals.module';
import { CommercialDocumentsModule } from '../commercial-documents/commercial-documents.module';
import { QuotationModule } from '../quotations/quotation.module';
import { SettingsModule } from '../settings/settings.module';
import { ProposalAttachmentsController } from './controllers/proposal-attachments.controller';
import { ProposalAccessService } from './services/proposal-access.service';
import { ProposalSnapshotsService } from './services/proposal-snapshots.service';
import { ProposalLookupsService } from './services/proposal-lookups.service';
import { ProposalsController } from './controllers/proposals.controller';
import { ProposalsService } from './services/proposals.service';

@Module({
  imports: [AuthModule, ClientModule, DealsModule, QuotationModule, SettingsModule, CommercialDocumentsModule],
  controllers: [ProposalsController, ProposalAttachmentsController],
  providers: [ProposalAttachmentsService, ProposalAccessService, ProposalSnapshotsService, ProposalLookupsService, ProposalsService],
  exports: [ProposalAccessService],
})
export class ProposalsModule {}
