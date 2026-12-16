# Payments

Collections, approval rounds, allocations, receipts, GST, statements and bank reconciliation.

Separate access, allocation, lifecycle, report, gateway and financial calendar providers own existing payment jobs. Gateway contracts preserve configured enablement and adapter behavior.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/payments-ops.controller.ts`](controllers/payments-ops.controller.ts), [`controllers/payments.controller.ts`](controllers/payments.controller.ts), [`controllers/public-payments.controller.ts`](controllers/public-payments.controller.ts) |
| Native authorization or readiness checks | [`guards/financial-periods.guard.ts`](guards/financial-periods.guard.ts), [`guards/payment-restrictions.guard.ts`](guards/payment-restrictions.guard.ts) |
| Nest module registration, controller order and exports | [`payments.module.ts`](payments.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/payment-advance-gst.repository.ts`](repositories/payment-advance-gst.repository.ts), [`repositories/payment-approval-round.repository.ts`](repositories/payment-approval-round.repository.ts), [`repositories/payment-audit.repository.ts`](repositories/payment-audit.repository.ts), [`repositories/payment-cheque-hold.repository.ts`](repositories/payment-cheque-hold.repository.ts), [`repositories/payment-collection-read.repository.ts`](repositories/payment-collection-read.repository.ts), [`repositories/payment-gst-context.repository.ts`](repositories/payment-gst-context.repository.ts), [`repositories/payment-invoice-gst.repository.ts`](repositories/payment-invoice-gst.repository.ts), [`repositories/payment-report-period.repository.ts`](repositories/payment-report-period.repository.ts), [`repositories/payment-restriction-lines.repository.ts`](repositories/payment-restriction-lines.repository.ts) |
| Route and permission declarations | [`routes/payments-ops.routes.ts`](routes/payments-ops.routes.ts), [`routes/payments.routes.ts`](routes/payments.routes.ts), [`routes/public-payments.routes.ts`](routes/public-payments.routes.ts) |
| Business workflows and authorization | [`services/bank-reconciliation.service.ts`](services/bank-reconciliation.service.ts), [`services/financial-periods.service.ts`](services/financial-periods.service.ts), [`services/payment-access.service.ts`](services/payment-access.service.ts), [`services/payment-allocations.service.ts`](services/payment-allocations.service.ts), [`services/payment-draft-edit.service.ts`](services/payment-draft-edit.service.ts), [`services/payment-exports.service.ts`](services/payment-exports.service.ts), [`services/payment-gateway.service.ts`](services/payment-gateway.service.ts), [`services/payment-gst.service.ts`](services/payment-gst.service.ts), [`services/payment-lifecycle.service.ts`](services/payment-lifecycle.service.ts), [`services/payment-parties.service.ts`](services/payment-parties.service.ts), [`services/payment-policy.service.ts`](services/payment-policy.service.ts), [`services/payment-reads.service.ts`](services/payment-reads.service.ts), [`services/payment-receipt-sharing.service.ts`](services/payment-receipt-sharing.service.ts), [`services/payment-receipts.service.ts`](services/payment-receipts.service.ts), [`services/payment-refunds.service.ts`](services/payment-refunds.service.ts), [`services/payment-reminders.service.ts`](services/payment-reminders.service.ts), [`services/payment-reports.service.ts`](services/payment-reports.service.ts), [`services/payment-reversals.service.ts`](services/payment-reversals.service.ts), [`services/payment-statements.service.ts`](services/payment-statements.service.ts), [`services/stipend-disbursements.service.ts`](services/stipend-disbursements.service.ts) |
| Shared type contracts | [`types/payment-gateway.types.ts`](types/payment-gateway.types.ts) |
| Reusable validation, projection or computation | [`utils/bank-reconciliation.util.ts`](utils/bank-reconciliation.util.ts), [`utils/bank-statement-parser.util.ts`](utils/bank-statement-parser.util.ts), [`utils/payment-report-attribution.util.ts`](utils/payment-report-attribution.util.ts), [`utils/payment-values.util.ts`](utils/payment-values.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`services/payment-access.service.ts`](services/payment-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/payments` | `payments.view` | [`PaymentsController.list`](controllers/payments.controller.ts#L32) |
| GET | `/api/payments/lookups` | `payments.view` or `payments.record` or `payments.allocate` or `payments.reports` | [`PaymentsController.lookups`](controllers/payments.controller.ts#L38) |
| GET | `/api/payments/related/:kind/:entityId` | `payments.view` | [`PaymentsController.related`](controllers/payments.controller.ts#L44) |
| GET | `/api/payments/invoices/:invoiceId/summary` | `payments.view` | [`PaymentsController.invoiceSummary`](controllers/payments.controller.ts#L50) |
| POST | `/api/payments` | `payments.record` | [`PaymentsController.create`](controllers/payments.controller.ts#L56) |
| GET | `/api/payments/:id` | `payments.view` | [`PaymentsController.detail`](controllers/payments.controller.ts#L62) |
| PATCH | `/api/payments/:id` | `payments.record` | [`PaymentsController.updateDraft`](controllers/payments.controller.ts#L68) |
| POST | `/api/payments/:id/evidence` | `payments.record` | [`PaymentsController.uploadEvidence`](controllers/payments.controller.ts#L74) |
| GET | `/api/payments/:id/evidence/download` | `payments.view` | [`PaymentsController.downloadEvidence`](controllers/payments.controller.ts#L81) |
| POST | `/api/payments/:id/actions/:action` | `payments.record` or `payments.verify` or `payments.approve` or `payments.confirm` | [`PaymentsController.transition`](controllers/payments.controller.ts#L88) |
| POST | `/api/payments/:id/allocate` | `payments.allocate` | [`PaymentsController.allocate`](controllers/payments.controller.ts#L100) |
| POST | `/api/payments/:id/auto-allocate-oldest` | `payments.allocate` | [`PaymentsController.autoAllocate`](controllers/payments.controller.ts#L107) |
| POST | `/api/payments/:id/release` | `payments.allocate` | [`PaymentsController.release`](controllers/payments.controller.ts#L114) |
| GET | `/api/payments-ops/receipts/:id/preview` | `payments.view` | [`PaymentsOpsController.previewReceipt`](controllers/payments-ops.controller.ts#L52) |
| POST | `/api/payments-ops/receipts/:id/render` | `payments.view` | [`PaymentsOpsController.renderReceipt`](controllers/payments-ops.controller.ts#L55) |
| GET | `/api/payments-ops/receipts/:id/download` | `payments.view` | [`PaymentsOpsController.downloadReceipt`](controllers/payments-ops.controller.ts#L58) |
| POST | `/api/payments-ops/receipts/:id/share` | `payments.view` | [`PaymentsOpsController.shareReceipt`](controllers/payments-ops.controller.ts#L61) |
| POST | `/api/payments-ops/receipts/:id/send-email` | `payments.view` | [`PaymentsOpsController.sendReceiptEmail`](controllers/payments-ops.controller.ts#L64) |
| POST | `/api/payments-ops/receipts/:id/whatsapp` | `payments.view` | [`PaymentsOpsController.prepareReceiptWhatsapp`](controllers/payments-ops.controller.ts#L67) |
| POST | `/api/payments-ops/receipt-shares/:shareId/revoke` | `payments.view` | [`PaymentsOpsController.revokeShare`](controllers/payments-ops.controller.ts#L70) |
| GET | `/api/payments-ops/refunds` | `payments.view` or `payments.refund` | [`PaymentsOpsController.listRefunds`](controllers/payments-ops.controller.ts#L73) |
| POST | `/api/payments-ops/payments/:paymentId/refunds` | `payments.refund` | [`PaymentsOpsController.initiateRefund`](controllers/payments-ops.controller.ts#L76) |
| POST | `/api/payments-ops/refunds/:id/decision/:action` | `payments.approve` | [`PaymentsOpsController.refundDecision`](controllers/payments-ops.controller.ts#L79) |
| POST | `/api/payments-ops/refunds/:id/disburse` | `payments.refund` | [`PaymentsOpsController.disburseRefund`](controllers/payments-ops.controller.ts#L82) |
| GET | `/api/payments-ops/reversals-disputes` | `payments.view` or `payments.reverse` | [`PaymentsOpsController.listReversalsAndDisputes`](controllers/payments-ops.controller.ts#L85) |
| POST | `/api/payments-ops/payments/:paymentId/reversals` | `payments.reverse` | [`PaymentsOpsController.initiateReversal`](controllers/payments-ops.controller.ts#L88) |
| POST | `/api/payments-ops/reversals/:id/decision/:action` | `payments.approve` | [`PaymentsOpsController.reversalDecision`](controllers/payments-ops.controller.ts#L91) |
| POST | `/api/payments-ops/reversals/:id/confirm` | `payments.reverse` | [`PaymentsOpsController.confirmReversal`](controllers/payments-ops.controller.ts#L94) |
| POST | `/api/payments-ops/payments/:paymentId/disputes` | `payments.reverse` | [`PaymentsOpsController.openDispute`](controllers/payments-ops.controller.ts#L97) |
| PATCH | `/api/payments-ops/disputes/:id` | `payments.reverse` | [`PaymentsOpsController.updateDispute`](controllers/payments-ops.controller.ts#L100) |
| GET | `/api/payments-ops/periods` | `payments.view` or `payments.periods` | [`PaymentsOpsController.listPeriods`](controllers/payments-ops.controller.ts#L103) |
| POST | `/api/payments-ops/periods/generate-fy` | `payments.periods` | [`PaymentsOpsController.generateFy`](controllers/payments-ops.controller.ts#L106) |
| POST | `/api/payments-ops/periods` | `payments.periods` | [`PaymentsOpsController.createPeriod`](controllers/payments-ops.controller.ts#L109) |
| POST | `/api/payments-ops/periods/:id/close` | `payments.periods` | [`PaymentsOpsController.closePeriod`](controllers/payments-ops.controller.ts#L112) |
| POST | `/api/payments-ops/periods/:id/reopen` | `payments.periods` | [`PaymentsOpsController.reopenPeriod`](controllers/payments-ops.controller.ts#L115) |
| GET | `/api/payments-ops/policy` | `payments.view` or `payments.configure` | [`PaymentsOpsController.getPolicy`](controllers/payments-ops.controller.ts#L118) |
| PATCH | `/api/payments-ops/policy` | `payments.configure` | [`PaymentsOpsController.updatePolicy`](controllers/payments-ops.controller.ts#L121) |
| GET | `/api/payments-ops/gateway/contract` | `payments.view` or `payments.record` or `payments.configure` | [`PaymentsOpsController.gatewayContract`](controllers/payments-ops.controller.ts#L124) |
| GET | `/api/payments-ops/gateway/intents` | `payments.view` or `payments.record` | [`PaymentsOpsController.listGatewayIntents`](controllers/payments-ops.controller.ts#L127) |
| POST | `/api/payments-ops/gateway/demo-intent` | `payments.record` | [`PaymentsOpsController.createDemoIntent`](controllers/payments-ops.controller.ts#L130) |
| POST | `/api/payments-ops/gateway/intents/:id/revoke` | `payments.record` | [`PaymentsOpsController.revokeDemoIntent`](controllers/payments-ops.controller.ts#L133) |
| GET | `/api/payments-ops/reconciliation/imports` | `payments.reconcile` | [`PaymentsOpsController.listReconImports`](controllers/payments-ops.controller.ts#L136) |
| GET | `/api/payments-ops/reconciliation/lines` | `payments.reconcile` | [`PaymentsOpsController.listReconLines`](controllers/payments-ops.controller.ts#L139) |
| GET | `/api/payments-ops/reconciliation/suggestions` | `payments.reconcile` | [`PaymentsOpsController.reconSuggestions`](controllers/payments-ops.controller.ts#L142) |
| POST | `/api/payments-ops/reconciliation/preview` | `payments.reconcile` | [`PaymentsOpsController.previewStatement`](controllers/payments-ops.controller.ts#L145) |
| POST | `/api/payments-ops/reconciliation/import` | `payments.reconcile` | [`PaymentsOpsController.importStatement`](controllers/payments-ops.controller.ts#L151) |
| POST | `/api/payments-ops/reconciliation/match` | `payments.reconcile` | [`PaymentsOpsController.confirmMatches`](controllers/payments-ops.controller.ts#L157) |
| POST | `/api/payments-ops/reconciliation/matches/:id/unmatch` | `payments.reconcile` | [`PaymentsOpsController.unmatch`](controllers/payments-ops.controller.ts#L160) |
| GET | `/api/payments-ops/stipends/eligible` | `payments.disburse_stipend` | [`PaymentsOpsController.eligibleStipends`](controllers/payments-ops.controller.ts#L163) |
| GET | `/api/payments-ops/stipends/disbursements` | `payments.disburse_stipend` | [`PaymentsOpsController.listStipends`](controllers/payments-ops.controller.ts#L166) |
| POST | `/api/payments-ops/stipends/disbursements` | `payments.disburse_stipend` | [`PaymentsOpsController.createStipendDisbursement`](controllers/payments-ops.controller.ts#L169) |
| POST | `/api/payments-ops/stipends/disbursements/:id/:action` | `payments.disburse_stipend` or `payments.approve` | [`PaymentsOpsController.stipendAction`](controllers/payments-ops.controller.ts#L172) |
| GET | `/api/payments-ops/reports/outstanding` | `payments.reports` | [`PaymentsOpsController.outstanding`](controllers/payments-ops.controller.ts#L175) |
| GET | `/api/payments-ops/reports/collections` | `payments.reports` | [`PaymentsOpsController.collections`](controllers/payments-ops.controller.ts#L178) |
| GET | `/api/payments-ops/reports/statement/:clientId` | `payments.reports` | [`PaymentsOpsController.statement`](controllers/payments-ops.controller.ts#L181) |
| GET | `/api/payments-ops/exports/:kind` | `payments.export` | [`PaymentsOpsController.exportReport`](controllers/payments-ops.controller.ts#L184) |
| GET | `/api/payments-ops/reminders` | `payments.view` | [`PaymentsOpsController.listReminders`](controllers/payments-ops.controller.ts#L187) |
| POST | `/api/payments-ops/reminders` | `payments.remind` | [`PaymentsOpsController.prepareReminder`](controllers/payments-ops.controller.ts#L190) |
| POST | `/api/public/documents/billing/receipt/view` | Share-link capability and revision scope | [`PublicPaymentsController.viewReceipt`](controllers/public-payments.controller.ts#L18) |
| POST | `/api/public/documents/billing/receipt/pdf` | Share-link capability and revision scope | [`PublicPaymentsController.downloadReceipt`](controllers/public-payments.controller.ts#L27) |
| POST | `/api/public/documents/billing/checkout/view` | Share-link capability and revision scope | [`PublicPaymentsController.viewCheckout`](controllers/public-payments.controller.ts#L36) |
| POST | `/api/public/documents/billing/checkout/simulate` | Share-link capability and revision scope | [`PublicPaymentsController.simulateAttempt`](controllers/public-payments.controller.ts#L45) |

## Imports and exports

**PaymentsModule** imports `AuthModule`, `CatalogModule`, `ClientModule`, `CommercialDocumentsModule`, `ProjectAccessModule`, `BillingModule`, `QuotationModule`, `SettingsModule`, `EmailModule` and exports `PaymentStatementsService`, `PaymentReportsService`, `PaymentAccessService`, `PaymentAllocationsService`.

## Transactions and locking

Preserve financial locks, approval independence and versions, idempotency, tax allocation, receipt history and prior reversal semantics. This phase used structural movement only.

## Tests

- Existing unit suites include [`payments-math-gst.spec.ts`](payments-math-gst.spec.ts).
- Relevant guarded suites include [`phase12-adjustment-exports.e2e-spec.ts`](../../../test/phase12-adjustment-exports.e2e-spec.ts), [`phase12-billing.e2e-spec.ts`](../../../test/phase12-billing.e2e-spec.ts), [`phase12-browser.e2e-spec.ts`](../../../test/phase12-browser.e2e-spec.ts), [`phase12-rounding.e2e-spec.ts`](../../../test/phase12-rounding.e2e-spec.ts), [`phase12-schedule-recovery.e2e-spec.ts`](../../../test/phase12-schedule-recovery.e2e-spec.ts), [`phase13-payments.e2e-spec.ts`](../../../test/phase13-payments.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
