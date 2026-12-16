import { paymentsOpsRoutes } from '../routes/payments-ops.routes';
import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequireAnyPermissions, RequirePermissions } from '../../../common/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { maxCommercialUpload, type Upload } from '../../commercial-documents/services/commercial-media.service';
import { CommercialPrivacy } from '../../commercial-documents/interceptors/commercial-privacy.interceptor';
import { idText } from '../../settings/utils/settings-input.util';
import type { Actor } from '../../settings/services/settings-store.service';
import { BankReconciliationService } from '../services/bank-reconciliation.service';
import { FinancialPeriodsService } from '../services/financial-periods.service';
import { PaymentExportsService } from '../services/payment-exports.service';
import { PaymentGatewayService } from '../services/payment-gateway.service';
import { pp } from '../repositories/payment-audit.repository';
import { PaymentPolicyService } from '../services/payment-policy.service';
import { PaymentReadsService } from '../services/payment-reads.service';
import { PaymentReceiptSharingService } from '../services/payment-receipt-sharing.service';
import { PaymentReceiptsService } from '../services/payment-receipts.service';
import { PaymentRefundsService } from '../services/payment-refunds.service';
import { PaymentRemindersService } from '../services/payment-reminders.service';
import { PaymentReportsService } from '../services/payment-reports.service';
import { PaymentReversalsService } from '../services/payment-reversals.service';
import { PaymentStatementsService } from '../services/payment-statements.service';
import { StipendDisbursementsService } from '../services/stipend-disbursements.service';

@ApiTags('Payments Operations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@UseInterceptors(CommercialPrivacy)
@Controller(paymentsOpsRoutes.prefix)
export class PaymentsOpsController {
  constructor(
    private readonly reads: PaymentReadsService,
    private readonly receipts: PaymentReceiptsService,
    private readonly sharing: PaymentReceiptSharingService,
    private readonly refunds: PaymentRefundsService,
    private readonly reversals: PaymentReversalsService,
    private readonly periods: FinancialPeriodsService,
    private readonly policy: PaymentPolicyService,
    private readonly gateway: PaymentGatewayService,
    private readonly recon: BankReconciliationService,
    private readonly stipends: StipendDisbursementsService,
    private readonly reports: PaymentReportsService,
    private readonly statements: PaymentStatementsService,
    private readonly exportsSvc: PaymentExportsService,
    private readonly reminders: PaymentRemindersService,
  ) {}

  @Get(paymentsOpsRoutes.previewReceiptPath) @RequirePermissions(pp.view) @Header('Cache-Control', 'no-store, private')
  previewReceipt(@CurrentUser() actor: Actor, @Param('id') id: string, @Query('template') template?: string) { return this.receipts.preview(actor, idText(id), template); }

  @Post(paymentsOpsRoutes.renderReceiptPath) @RequirePermissions(pp.view)
  renderReceipt(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.receipts.render(actor, idText(id)); }

  @Get(paymentsOpsRoutes.downloadReceiptPath) @RequirePermissions(pp.view) @Header('Cache-Control', 'no-store, private')
  downloadReceipt(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.receipts.file(actor, idText(id)); }

  @Post(paymentsOpsRoutes.shareReceiptPath) @RequirePermissions(pp.view)
  shareReceipt(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) { return this.sharing.createShare(actor, idText(id), input); }

  @Post(paymentsOpsRoutes.sendReceiptEmailPath) @RequirePermissions(pp.view)
  sendReceiptEmail(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) { return this.sharing.sendEmail(actor, idText(id), input); }

  @Post(paymentsOpsRoutes.prepareReceiptWhatsappPath) @RequirePermissions(pp.view)
  prepareReceiptWhatsapp(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) { return this.sharing.prepareWhatsApp(actor, idText(id), input); }

  @Post(paymentsOpsRoutes.revokeSharePath) @RequirePermissions(pp.view)
  revokeShare(@CurrentUser() actor: Actor, @Param('shareId') shareId: string) { return this.sharing.revokeShare(actor, idText(shareId)); }

  @Get(paymentsOpsRoutes.listRefundsPath) @RequireAnyPermissions(pp.view, pp.refund)
  listRefunds(@CurrentUser() actor: Actor) { return this.reads.listRefunds(actor); }

  @Post(paymentsOpsRoutes.initiateRefundPath) @RequirePermissions(pp.refund)
  initiateRefund(@CurrentUser() actor: Actor, @Param('paymentId') paymentId: string, @Body() input: unknown) { return this.refunds.initiate(actor, idText(paymentId), input); }

  @Post(paymentsOpsRoutes.refundDecisionPath) @RequirePermissions(pp.approve) @HttpCode(200)
  refundDecision(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('action') action: string, @Body() input: unknown) { return this.refunds.decision(actor, idText(id), action, input); }

  @Post(paymentsOpsRoutes.disburseRefundPath) @RequirePermissions(pp.refund) @HttpCode(200)
  disburseRefund(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) { return this.refunds.confirmDisbursement(actor, idText(id), input); }

  @Get(paymentsOpsRoutes.listReversalsAndDisputesPath) @RequireAnyPermissions(pp.view, pp.reverse)
  listReversalsAndDisputes(@CurrentUser() actor: Actor) { return this.reads.listReversalsAndDisputes(actor); }

  @Post(paymentsOpsRoutes.initiateReversalPath) @RequirePermissions(pp.reverse)
  initiateReversal(@CurrentUser() actor: Actor, @Param('paymentId') paymentId: string, @Body() input: unknown) { return this.reversals.initiate(actor, idText(paymentId), input); }

  @Post(paymentsOpsRoutes.reversalDecisionPath) @RequirePermissions(pp.approve) @HttpCode(200)
  reversalDecision(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('action') action: string, @Body() input: unknown) { return this.reversals.decision(actor, idText(id), action, input); }

  @Post(paymentsOpsRoutes.confirmReversalPath) @RequirePermissions(pp.reverse) @HttpCode(200)
  confirmReversal(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) { return this.reversals.confirm(actor, idText(id), input); }

  @Post(paymentsOpsRoutes.openDisputePath) @RequirePermissions(pp.reverse)
  openDispute(@CurrentUser() actor: Actor, @Param('paymentId') paymentId: string, @Body() input: unknown) { return this.reversals.openDispute(actor, idText(paymentId), input); }

  @Patch(paymentsOpsRoutes.updateDisputePath) @RequirePermissions(pp.reverse)
  updateDispute(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) { return this.reversals.updateDispute(actor, idText(id), input); }

  @Get(paymentsOpsRoutes.listPeriodsPath) @RequireAnyPermissions(pp.view, pp.periods)
  listPeriods(@CurrentUser() actor: Actor) { return this.periods.list(actor); }

  @Post(paymentsOpsRoutes.generateFyPath) @RequirePermissions(pp.periods)
  generateFy(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.periods.generateFiscalYear(actor, input); }

  @Post(paymentsOpsRoutes.createPeriodPath) @RequirePermissions(pp.periods)
  createPeriod(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.periods.createCustom(actor, input); }

  @Post(paymentsOpsRoutes.closePeriodPath) @RequirePermissions(pp.periods)
  closePeriod(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) { return this.periods.close(actor, idText(id), input); }

  @Post(paymentsOpsRoutes.reopenPeriodPath) @RequirePermissions(pp.periods)
  reopenPeriod(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) { return this.periods.reopen(actor, idText(id), input); }

  @Get(paymentsOpsRoutes.getPolicyPath) @RequireAnyPermissions(pp.view, pp.configure)
  getPolicy(@CurrentUser() actor: Actor) { return this.policy.get(actor); }

  @Patch(paymentsOpsRoutes.updatePolicyPath) @RequirePermissions(pp.configure)
  updatePolicy(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.policy.update(actor, input); }

  @Get(paymentsOpsRoutes.gatewayContractPath) @RequireAnyPermissions(pp.view, pp.record, pp.configure)
  gatewayContract(@CurrentUser() actor: Actor) { return this.gateway.contract(actor); }

  @Get(paymentsOpsRoutes.listGatewayIntentsPath) @RequireAnyPermissions(pp.view, pp.record)
  listGatewayIntents(@CurrentUser() actor: Actor, @Query('invoiceId') invoiceId?: string) { return this.gateway.listIntents(actor, invoiceId); }

  @Post(paymentsOpsRoutes.createDemoIntentPath) @RequirePermissions(pp.record)
  createDemoIntent(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.gateway.createDemoIntent(actor, input); }

  @Post(paymentsOpsRoutes.revokeDemoIntentPath) @RequirePermissions(pp.record) @HttpCode(200)
  revokeDemoIntent(@CurrentUser() actor: Actor, @Param('id') id: string) { return this.gateway.revokeDemoIntent(actor, idText(id)); }

  @Get(paymentsOpsRoutes.listReconImportsPath) @RequirePermissions(pp.reconcile)
  listReconImports(@CurrentUser() actor: Actor) { return this.recon.listImports(actor); }

  @Get(paymentsOpsRoutes.listReconLinesPath) @RequirePermissions(pp.reconcile)
  listReconLines(@CurrentUser() actor: Actor, @Query('importId') importId?: string) { return this.recon.listLines(actor, importId); }

  @Get(paymentsOpsRoutes.reconSuggestionsPath) @RequirePermissions(pp.reconcile)
  reconSuggestions(@CurrentUser() actor: Actor, @Query('importId') importId?: string) { return this.recon.suggestMatches(actor, importId); }

  @Post(paymentsOpsRoutes.previewStatementPath) @RequirePermissions(pp.reconcile)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload } }))
  previewStatement(@CurrentUser() actor: Actor, @Body('bankAccountId') bankAccountId: string, @UploadedFile() file?: Upload) {
    return this.recon.previewUpload(actor, bankAccountId, file);
  }

  @Post(paymentsOpsRoutes.importStatementPath) @RequirePermissions(pp.reconcile)
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload } }))
  importStatement(@CurrentUser() actor: Actor, @Body() input: unknown, @UploadedFile() file?: Upload) {
    return this.recon.importStatement(actor, input, file);
  }

  @Post(paymentsOpsRoutes.confirmMatchesPath) @RequirePermissions(pp.reconcile)
  confirmMatches(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.recon.confirmMatches(actor, input); }

  @Post(paymentsOpsRoutes.unmatchPath) @RequirePermissions(pp.reconcile)
  unmatch(@CurrentUser() actor: Actor, @Param('id') id: string, @Body() input: unknown) { return this.recon.unmatch(actor, idText(id), input); }

  @Get(paymentsOpsRoutes.eligibleStipendsPath) @RequirePermissions(pp.disburseStipend)
  eligibleStipends(@CurrentUser() actor: Actor) { return this.stipends.eligibleStipends(actor); }

  @Get(paymentsOpsRoutes.listStipendsPath) @RequirePermissions(pp.disburseStipend)
  listStipends(@CurrentUser() actor: Actor, @Query('enrollmentId') enrollmentId?: string) { return this.stipends.list(actor, enrollmentId); }

  @Post(paymentsOpsRoutes.createStipendDisbursementPath) @RequirePermissions(pp.disburseStipend)
  createStipendDisbursement(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.stipends.create(actor, input); }

  @Post(paymentsOpsRoutes.stipendActionPath) @RequireAnyPermissions(pp.disburseStipend, pp.approve) @HttpCode(200)
  stipendAction(@CurrentUser() actor: Actor, @Param('id') id: string, @Param('action') action: string, @Body() input: unknown) { return this.stipends.transition(actor, idText(id), action, input); }

  @Get(paymentsOpsRoutes.outstandingPath) @RequirePermissions(pp.reports)
  outstanding(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.reports.outstandingAndAging(actor, query); }

  @Get(paymentsOpsRoutes.collectionsPath) @RequirePermissions(pp.reports)
  collections(@CurrentUser() actor: Actor, @Query() query: unknown) { return this.reports.collections(actor, query); }

  @Get(paymentsOpsRoutes.statementPath) @RequirePermissions(pp.reports)
  statement(@CurrentUser() actor: Actor, @Param('clientId') clientId: string, @Query() query: unknown) { return this.statements.clientStatement(actor, idText(clientId), query); }

  @Get(paymentsOpsRoutes.exportReportPath) @RequirePermissions(pp.export) @Header('Cache-Control', 'no-store, private')
  exportReport(@CurrentUser() actor: Actor, @Param('kind') kind: string, @Query('format') format: string, @Query() query: unknown) { return this.exportsSvc.exportReport(actor, kind, format, query); }

  @Get(paymentsOpsRoutes.listRemindersPath) @RequirePermissions(pp.view)
  listReminders(@CurrentUser() actor: Actor, @Query('invoiceId') invoiceId?: string) { return this.reminders.list(actor, invoiceId); }

  @Post(paymentsOpsRoutes.prepareReminderPath) @RequirePermissions(pp.remind)
  prepareReminder(@CurrentUser() actor: Actor, @Body() input: unknown) { return this.reminders.prepare(actor, input); }
}
