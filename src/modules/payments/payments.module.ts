import { Module } from '@nestjs/common';
import { EmailModule } from '../../common/email/email.module';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ClientModule } from '../clients/client.module';
import { CommercialDocumentsModule } from '../commercial-documents/commercial-documents.module';
import { ProjectAccessModule } from '../projects/project-access.module';
import { QuotationModule } from '../quotations/quotation.module';
import { SettingsModule } from '../settings/settings.module';
import { BankReconciliationService } from './services/bank-reconciliation.service';
import { FinancialPeriodsService } from './services/financial-periods.service';
import { PaymentAccessService } from './services/payment-access.service';
import { PaymentAllocationsService } from './services/payment-allocations.service';
import { PaymentDraftEditService } from './services/payment-draft-edit.service';
import { PaymentExportsService } from './services/payment-exports.service';
import { PaymentGatewayService } from './services/payment-gateway.service';
import { PaymentGstService } from './services/payment-gst.service';
import { PaymentLifecycleService } from './services/payment-lifecycle.service';
import { PaymentPartiesService } from './services/payment-parties.service';
import { PaymentPolicyService } from './services/payment-policy.service';
import { PaymentReadsService } from './services/payment-reads.service';
import { PaymentReceiptSharingService } from './services/payment-receipt-sharing.service';
import { PaymentReceiptsService } from './services/payment-receipts.service';
import { PaymentRefundsService } from './services/payment-refunds.service';
import { PaymentRemindersService } from './services/payment-reminders.service';
import { PaymentReportsService } from './services/payment-reports.service';
import { PaymentReversalsService } from './services/payment-reversals.service';
import { PaymentStatementsService } from './services/payment-statements.service';
import { PaymentsOpsController } from './controllers/payments-ops.controller';
import { PaymentsController } from './controllers/payments.controller';
import { PublicPaymentsController } from './controllers/public-payments.controller';
import { StipendDisbursementsService } from './services/stipend-disbursements.service';

@Module({
  imports: [AuthModule, CatalogModule, ClientModule, CommercialDocumentsModule, ProjectAccessModule, BillingModule, QuotationModule, SettingsModule, EmailModule],
  exports: [PaymentStatementsService, PaymentReportsService, PaymentAccessService, PaymentAllocationsService],
  controllers: [PaymentsController, PaymentsOpsController, PublicPaymentsController],
  providers: [
    PaymentAccessService,
    PaymentPolicyService,
    FinancialPeriodsService,
    PaymentPartiesService,
    PaymentGstService,
    PaymentAllocationsService,
    PaymentReceiptsService,
    PaymentReceiptSharingService,
    PaymentLifecycleService,
    PaymentDraftEditService,
    PaymentRefundsService,
    PaymentReversalsService,
    PaymentGatewayService,
    BankReconciliationService,
    StipendDisbursementsService,
    PaymentReadsService,
    PaymentReportsService,
    PaymentStatementsService,
    PaymentExportsService,
    PaymentRemindersService,
  ],
})
export class PaymentsModule {}
