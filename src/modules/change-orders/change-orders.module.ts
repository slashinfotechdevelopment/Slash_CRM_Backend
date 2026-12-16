import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ClientModule } from '../clients/client.module';
import { CommercialDocumentsModule } from '../commercial-documents/commercial-documents.module';
import { ProjectAccessModule } from '../projects/project-access.module';
import { QuotationModule } from '../quotations/quotation.module';
import { SettingsModule } from '../settings/settings.module';
import { ChangeOrderAccessService } from './services/change-order-access.service';
import { ChangeOrderApprovalsService } from './services/change-order-approvals.service';
import { ChangeOrderPricingService } from './services/change-order-pricing.service';
import { ChangeOrdersController } from './controllers/change-orders.controller';
import { ChangeOrdersService } from './services/change-orders.service';

@Module({
  imports: [AuthModule, ClientModule, CommercialDocumentsModule, ProjectAccessModule, QuotationModule, SettingsModule],
  providers: [ChangeOrderAccessService, ChangeOrderApprovalsService, ChangeOrderPricingService, ChangeOrdersService],
  controllers: [ChangeOrdersController],
  exports: [ChangeOrderAccessService, ChangeOrderApprovalsService],
})
export class ChangeOrdersModule {}
