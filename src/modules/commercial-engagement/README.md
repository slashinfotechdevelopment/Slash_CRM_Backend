# Commercial Engagement

Commercial share links, customer selections and acceptance evidence.

Internal and public routes use the DocumentLinks service for scoped capabilities. Selection, acceptance, communication and evidence services own reviews, acceptance snapshots and evidence staging.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/acceptance-evidence.controller.ts`](controllers/acceptance-evidence.controller.ts), [`controllers/commercial-engagement.controller.ts`](controllers/commercial-engagement.controller.ts), [`controllers/public-documents.controller.ts`](controllers/public-documents.controller.ts) |
| Nest module registration, controller order and exports | [`commercial-engagement.module.ts`](commercial-engagement.module.ts) |
| Route and permission declarations | [`routes/acceptance-evidence.routes.ts`](routes/acceptance-evidence.routes.ts), [`routes/commercial-engagement.routes.ts`](routes/commercial-engagement.routes.ts), [`routes/public-documents.routes.ts`](routes/public-documents.routes.ts) |
| Business workflows and authorization | [`services/change-order-acceptance.service.ts`](services/change-order-acceptance.service.ts), [`services/commercial-communication.service.ts`](services/commercial-communication.service.ts), [`services/document-links.service.ts`](services/document-links.service.ts), [`services/quotation-acceptance.service.ts`](services/quotation-acceptance.service.ts), [`services/selection-approval.service.ts`](services/selection-approval.service.ts), [`services/acceptance-evidence.service.ts`](services/acceptance-evidence.service.ts) |
| Reusable validation, projection or computation | [`utils/acceptance-values.util.ts`](utils/acceptance-values.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/commercial-documents/:id/links` | Authenticated actor and applicable service scope | [`CommercialEngagementController.list`](controllers/commercial-engagement.controller.ts#L20) |
| POST | `/api/commercial-documents/:id/links` | Authenticated actor and applicable service scope | [`CommercialEngagementController.create`](controllers/commercial-engagement.controller.ts#L22) |
| POST | `/api/commercial-documents/:id/links/:link/revoke` | Authenticated actor and applicable service scope | [`CommercialEngagementController.revoke`](controllers/commercial-engagement.controller.ts#L26) |
| GET | `/api/commercial-documents/:id/communications` | Authenticated actor and applicable service scope | [`CommercialEngagementController.communications`](controllers/commercial-engagement.controller.ts#L30) |
| POST | `/api/commercial-documents/:id/communications` | Authenticated actor and applicable service scope | [`CommercialEngagementController.share`](controllers/commercial-engagement.controller.ts#L34) |
| POST | `/api/commercial-documents/:document/customer-selection` | Authenticated actor and applicable service scope | [`CommercialEngagementController.preview`](controllers/commercial-engagement.controller.ts#L38) |
| POST | `/api/commercial-documents/:document/manual-acceptance` | Authenticated actor and applicable service scope | [`CommercialEngagementController.accept`](controllers/commercial-engagement.controller.ts#L42) |
| POST | `/api/commercial-documents/:document/customer-response` | Authenticated actor and applicable service scope | [`CommercialEngagementController.respond`](controllers/commercial-engagement.controller.ts#L46) |
| POST | `/api/commercial-documents/:document/change-order/selection` | Authenticated actor and applicable service scope | [`CommercialEngagementController.changePreview`](controllers/commercial-engagement.controller.ts#L50) |
| POST | `/api/commercial-documents/:document/change-order/accept` | Authenticated actor and applicable service scope | [`CommercialEngagementController.changeAccept`](controllers/commercial-engagement.controller.ts#L53) |
| POST | `/api/commercial-documents/:document/change-order/response` | Authenticated actor and applicable service scope | [`CommercialEngagementController.changeResponse`](controllers/commercial-engagement.controller.ts#L58) |
| GET | `/api/quotations/:quote/customer-responses` | Authenticated actor and applicable service scope | [`CommercialEngagementController.review`](controllers/commercial-engagement.controller.ts#L63) |
| POST | `/api/quotations/:quote/customer-responses/:request/decision` | Authenticated actor and applicable service scope | [`CommercialEngagementController.decide`](controllers/commercial-engagement.controller.ts#L67) |
| GET | `/api/quotations/:quote/acceptance` | Authenticated actor and applicable service scope | [`CommercialEngagementController.evidence`](controllers/commercial-engagement.controller.ts#L72) |
| GET | `/api/deals/:deal/accepted-quotation` | Authenticated actor and applicable service scope | [`CommercialEngagementController.deal`](controllers/commercial-engagement.controller.ts#L76) |
| POST | `/api/public/documents/view` | Share-link capability and revision scope | [`PublicDocumentsController.view`](controllers/public-documents.controller.ts#L17) |
| POST | `/api/public/documents/pdf` | Share-link capability and revision scope | [`PublicDocumentsController.pdf`](controllers/public-documents.controller.ts#L19) |
| POST | `/api/public/documents/attachment` | Share-link capability and revision scope | [`PublicDocumentsController.attachment`](controllers/public-documents.controller.ts#L21) |
| POST | `/api/public/documents/selection` | Share-link capability and revision scope | [`PublicDocumentsController.selection`](controllers/public-documents.controller.ts#L28) |
| POST | `/api/public/documents/accept` | Share-link capability and revision scope | [`PublicDocumentsController.accept`](controllers/public-documents.controller.ts#L32) |
| POST | `/api/public/documents/change-order/selection` | Share-link capability and revision scope | [`PublicDocumentsController.changeSelection`](controllers/public-documents.controller.ts#L37) |
| POST | `/api/public/documents/change-order/accept` | Share-link capability and revision scope | [`PublicDocumentsController.changeAccept`](controllers/public-documents.controller.ts#L41) |
| POST | `/api/public/documents/change-order/response` | Share-link capability and revision scope | [`PublicDocumentsController.changeResponse`](controllers/public-documents.controller.ts#L45) |
| POST | `/api/public/documents/response` | Share-link capability and revision scope | [`PublicDocumentsController.response`](controllers/public-documents.controller.ts#L49) |
| POST | `/api/commercial-documents/:id/acceptance-evidence` | Authenticated actor and applicable service scope | [`AcceptanceEvidenceController.upload`](controllers/acceptance-evidence.controller.ts#L18) |
| GET | `/api/commercial-documents/:id/acceptance-evidence/:attachment` | Authenticated actor and applicable service scope | [`AcceptanceEvidenceController.download`](controllers/acceptance-evidence.controller.ts#L25) |

## Imports and exports

**CommercialEngagementModule** imports `ChangeOrdersModule`, `AuthModule`, `EmailModule`, `DealsModule`, `QuotationModule`, `ProposalsModule`, `SettingsModule`, `CommercialDocumentsModule` and has no public providers.

## Transactions and locking

Keep document and source revision locks, frozen acceptance and checksum checks, duplicate acceptance protections and staged-file compensation.

## Tests

- Use the isolated integration suites and downstream module tests for this feature.
- Relevant guarded suites include [`commercial-browser.e2e-spec.ts`](../../../test/commercial-browser.e2e-spec.ts), [`commercial-document.e2e-spec.ts`](../../../test/commercial-document.e2e-spec.ts), [`phase111-change-orders.e2e-spec.ts`](../../../test/phase111-change-orders.e2e-spec.ts), [`quotation-acceptance.e2e-spec.ts`](../../../test/quotation-acceptance.e2e-spec.ts), [`quotation-browser.e2e-spec.ts`](../../../test/quotation-browser.e2e-spec.ts), [`quotation-commercial.e2e-spec.ts`](../../../test/quotation-commercial.e2e-spec.ts), [`quotation-lifecycle.e2e-spec.ts`](../../../test/quotation-lifecycle.e2e-spec.ts), [`quotation-release-browser.e2e-spec.ts`](../../../test/quotation-release-browser.e2e-spec.ts), [`quotation-release.e2e-spec.ts`](../../../test/quotation-release.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
