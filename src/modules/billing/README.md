# Billing

Invoices, draft revisions, adjustments, recurring schedules, GST, issuance, render and exports.

Separate billing access, documents, schedules, draft and issuance services own commercial rules and their scoped reads. Repositories keep financial calculations and associated persistence within the originating workflow.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/billing-sharing.controller.ts`](controllers/billing-sharing.controller.ts), [`controllers/billing.controller.ts`](controllers/billing.controller.ts) |
| Nest module registration, controller order and exports | [`billing.module.ts`](billing.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/billing-credit-release.repository.ts`](repositories/billing-credit-release.repository.ts), [`repositories/billing-schedule-capacity.repository.ts`](repositories/billing-schedule-capacity.repository.ts), [`repositories/billing-work-correction.repository.ts`](repositories/billing-work-correction.repository.ts) |
| Route and permission declarations | [`routes/billing-sharing.routes.ts`](routes/billing-sharing.routes.ts), [`routes/billing.routes.ts`](routes/billing.routes.ts) |
| Business workflows and authorization | [`services/billing-access.service.ts`](services/billing-access.service.ts), [`services/billing-adjustments.service.ts`](services/billing-adjustments.service.ts), [`services/billing-debits.service.ts`](services/billing-debits.service.ts), [`services/billing-direct.service.ts`](services/billing-direct.service.ts), [`services/billing-document-settings.service.ts`](services/billing-document-settings.service.ts), [`services/billing-documents.service.ts`](services/billing-documents.service.ts), [`services/billing-drafts.service.ts`](services/billing-drafts.service.ts), [`services/billing-lifecycle.service.ts`](services/billing-lifecycle.service.ts), [`services/billing-lookups.service.ts`](services/billing-lookups.service.ts), [`services/billing-milestones.service.ts`](services/billing-milestones.service.ts), [`services/billing-parties.service.ts`](services/billing-parties.service.ts), [`services/billing-policy.service.ts`](services/billing-policy.service.ts), [`services/billing-reads.service.ts`](services/billing-reads.service.ts), [`services/billing-related.service.ts`](services/billing-related.service.ts), [`services/billing-report-exports.service.ts`](services/billing-report-exports.service.ts), [`services/billing-revision.service.ts`](services/billing-revision.service.ts), [`services/billing-schedules.service.ts`](services/billing-schedules.service.ts), [`services/billing-sharing.service.ts`](services/billing-sharing.service.ts), [`services/billing-source-tax.service.ts`](services/billing-source-tax.service.ts), [`services/billing-sources.service.ts`](services/billing-sources.service.ts), [`services/billing-stipend-report.service.ts`](services/billing-stipend-report.service.ts), [`services/billing-work.service.ts`](services/billing-work.service.ts) |
| Reusable validation, projection or computation | [`utils/billing-invoice-workbook.util.ts`](utils/billing-invoice-workbook.util.ts), [`utils/billing-recurrence.util.ts`](utils/billing-recurrence.util.ts), [`utils/billing-report-totals.util.ts`](utils/billing-report-totals.util.ts), [`utils/billing-rounding.util.ts`](utils/billing-rounding.util.ts), [`utils/billing-supply.util.ts`](utils/billing-supply.util.ts), [`utils/billing-values.util.ts`](utils/billing-values.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`services/billing-access.service.ts`](services/billing-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/billing/related/:kind/:id` | `billing.view` | [`BillingController.summary`](controllers/billing.controller.ts#L37) |
| GET | `/api/billing/lookups` | `billing.view` | [`BillingController.lookup`](controllers/billing.controller.ts#L42) |
| GET | `/api/billing/agreements` | `billing.view` | [`BillingController.agreements`](controllers/billing.controller.ts#L45) |
| POST | `/api/billing/agreements` | `billing.view`, `billing.create` | [`BillingController.register`](controllers/billing.controller.ts#L48) |
| POST | `/api/billing/agreements/direct` | `billing.view`, `billing.create` | [`BillingController.registerDirect`](controllers/billing.controller.ts#L51) |
| GET | `/api/billing/agreements/:id` | `billing.view` | [`BillingController.agreement`](controllers/billing.controller.ts#L54) |
| GET | `/api/billing/documents` | `billing.view` | [`BillingController.list`](controllers/billing.controller.ts#L57) |
| POST | `/api/billing/documents` | `billing.view`, `billing.create` | [`BillingController.create`](controllers/billing.controller.ts#L60) |
| GET | `/api/billing/documents/:id` | `billing.view` | [`BillingController.detail`](controllers/billing.controller.ts#L63) |
| POST | `/api/billing/documents/:id/actions/:action` | `billing.view` | [`BillingController.action`](controllers/billing.controller.ts#L66) |
| GET | `/api/billing/documents/:id/preview` | `billing.view`, `billing.download` | [`BillingController.preview`](controllers/billing.controller.ts#L71) |
| POST | `/api/billing/documents/:id/render` | `billing.view`, `billing.download` | [`BillingController.render`](controllers/billing.controller.ts#L76) |
| GET | `/api/billing/documents/:id/pdf` | `billing.view`, `billing.download` | [`BillingController.pdf`](controllers/billing.controller.ts#L79) |
| POST | `/api/billing/documents/:id/credits` | `billing.view`, `billing.adjust` | [`BillingController.credit`](controllers/billing.controller.ts#L82) |
| POST | `/api/billing/documents/:id/debits` | `billing.view`, `billing.adjust` | [`BillingController.debit`](controllers/billing.controller.ts#L87) |
| POST | `/api/billing/documents/:id/revisions` | `billing.view`, `billing.edit`, `billing.create` | [`BillingController.revising`](controllers/billing.controller.ts#L92) |
| GET | `/api/billing/work` | `billing.view`, `billing.approve_hours` | [`BillingController.workList`](controllers/billing.controller.ts#L97) |
| POST | `/api/billing/work/:id` | `billing.view`, `billing.approve_hours` | [`BillingController.classifyWork`](controllers/billing.controller.ts#L100) |
| POST | `/api/billing/hourly` | `billing.view`, `billing.create` | [`BillingController.hourly`](controllers/billing.controller.ts#L105) |
| GET | `/api/billing/schedules` | `billing.view`, `billing.schedules` | [`BillingController.scheduleList`](controllers/billing.controller.ts#L108) |
| POST | `/api/billing/schedules` | `billing.view`, `billing.schedules`, `billing.create` | [`BillingController.newSchedule`](controllers/billing.controller.ts#L111) |
| PUT | `/api/billing/schedules/:id` | `billing.view`, `billing.schedules` | [`BillingController.updateSchedule`](controllers/billing.controller.ts#L114) |
| POST | `/api/billing/schedules/:id/generate` | `billing.view`, `billing.schedules`, `billing.create` | [`BillingController.generate`](controllers/billing.controller.ts#L119) |
| GET | `/api/billing/approvals/policy` | `billing.approval_rules` | [`BillingController.rules`](controllers/billing.controller.ts#L122) |
| PUT | `/api/billing/approvals/policy` | `billing.approval_rules` | [`BillingController.saveRules`](controllers/billing.controller.ts#L125) |
| GET | `/api/billing/reports/register` | `billing.view`, `billing.reports` | [`BillingController.report`](controllers/billing.controller.ts#L128) |
| GET | `/api/billing/reports/register.csv` | `billing.view`, `billing.reports`, `billing.export` | [`BillingController.csv`](controllers/billing.controller.ts#L131) |
| GET | `/api/billing/reports/register.xlsx` | `billing.view`, `billing.reports`, `billing.export` | [`BillingController.excel`](controllers/billing.controller.ts#L134) |
| GET | `/api/billing/reports/register.pdf` | `billing.view`, `billing.reports`, `billing.export` | [`BillingController.printed`](controllers/billing.controller.ts#L137) |
| GET | `/api/billing/reports/stipends` | `billing.view`, `billing.reports` | [`BillingController.stipendReport`](controllers/billing.controller.ts#L140) |
| GET | `/api/billing/documents/:id/shares` | `billing.view`, `billing.share` | [`BillingSharingController.history`](controllers/billing-sharing.controller.ts#L21) |
| POST | `/api/billing/documents/:id/shares` | `billing.view`, `billing.share`, `billing.download` | [`BillingSharingController.create`](controllers/billing-sharing.controller.ts#L24) |
| DELETE | `/api/billing/documents/:id/shares/:link` | `billing.view`, `billing.share` | [`BillingSharingController.revoke`](controllers/billing-sharing.controller.ts#L27) |
| POST | `/api/public/documents/billing/pdf` | Share-link capability and revision scope | [`PublicBillingController.pdf`](controllers/billing-sharing.controller.ts#L37) |

## Imports and exports

**BillingModule** imports `AuthModule`, `ClientModule`, `CommercialDocumentsModule`, `DealsModule`, `ProjectAccessModule`, `QuotationModule`, `SettingsModule`, `ProjectsModule`, `EmailModule` and exports `BillingAccessService`, `BillingReadsService`.

## Transactions and locking

Preserve existing source locks, final issue ordering, effective GST, rounding, immutable revisions and idempotency. This phase used structural movement only.

## Tests

- Use the isolated integration suites and downstream module tests for this feature.
- Relevant guarded suites include [`phase12-adjustment-exports.e2e-spec.ts`](../../../test/phase12-adjustment-exports.e2e-spec.ts), [`phase12-billing.e2e-spec.ts`](../../../test/phase12-billing.e2e-spec.ts), [`phase12-browser.e2e-spec.ts`](../../../test/phase12-browser.e2e-spec.ts), [`phase12-rounding.e2e-spec.ts`](../../../test/phase12-rounding.e2e-spec.ts), [`phase12-schedule-recovery.e2e-spec.ts`](../../../test/phase12-schedule-recovery.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
