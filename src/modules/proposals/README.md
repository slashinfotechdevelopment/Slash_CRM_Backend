# Proposals

Proposal drafting, issued revisions and scoped attachments.

Proposal lifecycle, lookups and snapshots own proposal rules. The attachment service owns staged uploads and protected downloads.

A Proposal can stand alone or reference an eligible Deal for the selected Client. The Proposal picker calls `GET /api/deals` with `commercialUse=proposal`. The server applies Deal scope and lifecycle eligibility before pagination. Completed Deals remain available for Proposals. Quotation creation keeps its separate Deal eligibility rules.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/proposal-attachments.controller.ts`](controllers/proposal-attachments.controller.ts), [`controllers/proposals.controller.ts`](controllers/proposals.controller.ts) |
| Nest module registration, controller order and exports | [`proposals.module.ts`](proposals.module.ts) |
| Route and permission declarations | [`routes/proposal-attachments.routes.ts`](routes/proposal-attachments.routes.ts), [`routes/proposals.routes.ts`](routes/proposals.routes.ts) |
| Business workflows and authorization | [`services/proposal-access.service.ts`](services/proposal-access.service.ts), [`services/proposal-lookups.service.ts`](services/proposal-lookups.service.ts), [`services/proposal-snapshots.service.ts`](services/proposal-snapshots.service.ts), [`services/proposals.service.ts`](services/proposals.service.ts), [`services/proposal-attachments.service.ts`](services/proposal-attachments.service.ts) |
| Reusable validation, projection or computation | [`utils/proposal-content.util.ts`](utils/proposal-content.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`services/proposal-access.service.ts`](services/proposal-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/proposals` | Authenticated actor and applicable service scope | [`ProposalsController.list`](controllers/proposals.controller.ts#L23) |
| GET | `/api/proposals/lookups` | Authenticated actor and applicable service scope | [`ProposalsController.lookup`](controllers/proposals.controller.ts#L25) |
| GET | `/api/proposals/outlines` | Authenticated actor and applicable service scope | [`ProposalsController.outlines`](controllers/proposals.controller.ts#L27) |
| GET | `/api/proposals/:id` | Authenticated actor and applicable service scope | [`ProposalsController.detail`](controllers/proposals.controller.ts#L29) |
| POST | `/api/proposals` | Authenticated actor and applicable service scope | [`ProposalsController.create`](controllers/proposals.controller.ts#L33) |
| PATCH | `/api/proposals/:id` | Authenticated actor and applicable service scope | [`ProposalsController.save`](controllers/proposals.controller.ts#L35) |
| POST | `/api/proposals/:id/actions/:action` | Authenticated actor and applicable service scope | [`ProposalsController.action`](controllers/proposals.controller.ts#L39) |
| GET | `/api/proposals/:id/revisions/:revision/pdf` | Authenticated actor and applicable service scope | [`ProposalsController.download`](controllers/proposals.controller.ts#L42) |
| POST | `/api/proposals/:id/revisions/:revision/:action` | Authenticated actor and applicable service scope | [`ProposalsController.render`](controllers/proposals.controller.ts#L47) |
| POST | `/api/proposals/:id/attachments` | Authenticated actor and applicable service scope | [`ProposalAttachmentsController.upload`](controllers/proposal-attachments.controller.ts#L18) |
| GET | `/api/proposals/:id/attachments/:attachment` | Authenticated actor and applicable service scope | [`ProposalAttachmentsController.download`](controllers/proposal-attachments.controller.ts#L25) |

## Imports and exports

**ProposalsModule** imports `AuthModule`, `ClientModule`, `DealsModule`, `QuotationModule`, `SettingsModule`, `CommercialDocumentsModule` and exports `ProposalAccessService`.

## Transactions and locking

Preserve current draft checks, revision locking, file limits, immutable issued revisions, audit and staged storage compensation.

## Tests

- Use the isolated integration suites and downstream module tests for this feature.
- Relevant guarded suites include [`commercial-browser.e2e-spec.ts`](../../../test/commercial-browser.e2e-spec.ts), [`commercial-document.e2e-spec.ts`](../../../test/commercial-document.e2e-spec.ts), [`quotation-commercial.e2e-spec.ts`](../../../test/quotation-commercial.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
