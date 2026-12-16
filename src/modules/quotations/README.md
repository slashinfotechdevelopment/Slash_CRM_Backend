# Quotations

Quotation drafts, pricing, approvals, immutable revisions and issuance.

Cost, item, draft, approval, read, lifecycle and document services own distinct jobs. Shared timing and transaction providers remain part of the feature boundary.

## Files and folders

| Responsibility | Files |
| --- | --- |
| Fixed business vocabulary and policies | [`constants/quotation-permissions.constants.ts`](constants/quotation-permissions.constants.ts) |
| HTTP request validation and responses | [`controllers/quotation-documents.controller.ts`](controllers/quotation-documents.controller.ts), [`controllers/quotation-rules.controller.ts`](controllers/quotation-rules.controller.ts), [`controllers/quotations.controller.ts`](controllers/quotations.controller.ts) |
| Nest module registration, controller order and exports | [`quotation.module.ts`](quotation.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/quotation-history.repository.ts`](repositories/quotation-history.repository.ts) |
| Route and permission declarations | [`routes/quotation-documents.routes.ts`](routes/quotation-documents.routes.ts), [`routes/quotation-rules.routes.ts`](routes/quotation-rules.routes.ts), [`routes/quotations.routes.ts`](routes/quotations.routes.ts) |
| Business workflows and authorization | [`services/quotation-access.service.ts`](services/quotation-access.service.ts), [`services/quotation-approval-policy.service.ts`](services/quotation-approval-policy.service.ts), [`services/quotation-costs.service.ts`](services/quotation-costs.service.ts), [`services/quotation-documents.service.ts`](services/quotation-documents.service.ts), [`services/quotation-draft.service.ts`](services/quotation-draft.service.ts), [`services/quotation-drafts.service.ts`](services/quotation-drafts.service.ts), [`services/quotation-items.service.ts`](services/quotation-items.service.ts), [`services/quotation-lifecycle.service.ts`](services/quotation-lifecycle.service.ts), [`services/quotation-lookups.service.ts`](services/quotation-lookups.service.ts), [`services/quotation-reads.service.ts`](services/quotation-reads.service.ts), [`services/quotation-rules.service.ts`](services/quotation-rules.service.ts), [`services/quotation-snapshot.service.ts`](services/quotation-snapshot.service.ts), [`services/quotation-sources.service.ts`](services/quotation-sources.service.ts), [`services/quotation-tax.service.ts`](services/quotation-tax.service.ts), [`services/quotation-transactions.service.ts`](services/quotation-transactions.service.ts) |
| Reusable validation, projection or computation | [`utils/quotation-calculation.util.ts`](utils/quotation-calculation.util.ts), [`utils/quotation-input.util.ts`](utils/quotation-input.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`constants/quotation-permissions.constants.ts`](constants/quotation-permissions.constants.ts), [`services/quotation-access.service.ts`](services/quotation-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/quotations` | `quotations.view` | [`QuotationsController.list`](controllers/quotations.controller.ts#L32) |
| GET | `/api/quotations/pending-approvals` | `quotations.view`, `quotations.approve` | [`QuotationsController.pending`](controllers/quotations.controller.ts#L35) |
| GET | `/api/quotations/lookups` | Authenticated actor and applicable service scope | [`QuotationsController.lookup`](controllers/quotations.controller.ts#L38) |
| POST | `/api/quotations` | `quotations.create` | [`QuotationsController.create`](controllers/quotations.controller.ts#L41) |
| POST | `/api/quotations/preview` | `quotations.create` | [`QuotationsController.preview`](controllers/quotations.controller.ts#L44) |
| GET | `/api/quotations/:id` | `quotations.view` | [`QuotationsController.detail`](controllers/quotations.controller.ts#L47) |
| PATCH | `/api/quotations/:id` | `quotations.view`, `quotations.update` | [`QuotationsController.update`](controllers/quotations.controller.ts#L52) |
| POST | `/api/quotations/:id/preview` | `quotations.view`, `quotations.update` | [`QuotationsController.previewUpdate`](controllers/quotations.controller.ts#L57) |
| POST | `/api/quotations/:id/actions/:action` | `quotations.view` | [`QuotationsController.transition`](controllers/quotations.controller.ts#L62) |
| GET | `/api/quotations/:id/costs` | `quotations.view` | [`QuotationsController.costs`](controllers/quotations.controller.ts#L67) |
| PUT | `/api/quotations/:id/costs` | `quotations.view`, `quotations.view_costs`, `quotations.edit_costs` | [`QuotationsController.saveCosts`](controllers/quotations.controller.ts#L72) |
| GET | `/api/settings/quotation-approval-rules` | `quotations.manage_approval_rules` | [`QuotationRulesController.list`](controllers/quotation-rules.controller.ts#L21) |
| GET | `/api/settings/quotation-approval-rules/lookups` | `quotations.manage_approval_rules` | [`QuotationRulesController.lookups`](controllers/quotation-rules.controller.ts#L23) |
| POST | `/api/settings/quotation-approval-rules` | `quotations.manage_approval_rules` | [`QuotationRulesController.create`](controllers/quotation-rules.controller.ts#L25) |
| PATCH | `/api/settings/quotation-approval-rules/:id` | `quotations.manage_approval_rules` | [`QuotationRulesController.update`](controllers/quotation-rules.controller.ts#L27) |
| POST | `/api/settings/quotation-approval-rules/preview` | `quotations.manage_approval_rules` | [`QuotationRulesController.preview`](controllers/quotation-rules.controller.ts#L31) |
| GET | `/api/quotations/:id/revisions/:revision/document` | Authenticated actor and applicable service scope | [`QuotationDocumentsController.status`](controllers/quotation-documents.controller.ts#L17) |
| GET | `/api/quotations/:id/revisions/:revision/document/pdf` | Authenticated actor and applicable service scope | [`QuotationDocumentsController.download`](controllers/quotation-documents.controller.ts#L22) |
| POST | `/api/quotations/:id/revisions/:revision/document/preview` | Authenticated actor and applicable service scope | [`QuotationDocumentsController.preview`](controllers/quotation-documents.controller.ts#L27) |
| POST | `/api/quotations/:id/revisions/:revision/document/render` | Authenticated actor and applicable service scope | [`QuotationDocumentsController.render`](controllers/quotation-documents.controller.ts#L32) |

## Imports and exports

**QuotationModule** imports `DatabaseModule`, `AuthModule`, `ClientModule`, `DealsModule`, `LeadsModule`, `SettingsModule`, `CommercialDocumentsModule` and exports `QuotationReadsService`, `QuotationItemsService`, `QuotationAccessService`, `QuotationApprovalPolicyService`, `QuotationTransactionsService`, `QuotationSourcesService`.

## Transactions and locking

Preserve quote and related Deal locking, approval scopes, exact tax and price arithmetic, historical snapshots and numbering. Preview never issues a number.

## Tests

- Existing unit suites include [`quotation-approval.spec.ts`](quotation-approval.spec.ts), [`quotation-calculation.spec.ts`](quotation-calculation.spec.ts).
- Relevant guarded suites include [`commercial-browser.e2e-spec.ts`](../../../test/commercial-browser.e2e-spec.ts), [`commercial-document.e2e-spec.ts`](../../../test/commercial-document.e2e-spec.ts), [`quotation-acceptance.e2e-spec.ts`](../../../test/quotation-acceptance.e2e-spec.ts), [`quotation-browser.e2e-spec.ts`](../../../test/quotation-browser.e2e-spec.ts), [`quotation-commercial.e2e-spec.ts`](../../../test/quotation-commercial.e2e-spec.ts), [`quotation-lifecycle.e2e-spec.ts`](../../../test/quotation-lifecycle.e2e-spec.ts), [`quotation-release-browser.e2e-spec.ts`](../../../test/quotation-release-browser.e2e-spec.ts), [`quotation-release.e2e-spec.ts`](../../../test/quotation-release.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
