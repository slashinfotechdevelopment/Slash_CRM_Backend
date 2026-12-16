# Change Orders

Change requests, pricing, approvals, revisions and issued agreements.

Change-order access, pricing and approval services own the workflow. Issuance delegates immutable document generation and customer acceptance to the commercial modules.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/change-orders.controller.ts`](controllers/change-orders.controller.ts) |
| Nest module registration, controller order and exports | [`change-orders.module.ts`](change-orders.module.ts) |
| Route and permission declarations | [`routes/change-orders.routes.ts`](routes/change-orders.routes.ts) |
| Business workflows and authorization | [`services/change-order-access.service.ts`](services/change-order-access.service.ts), [`services/change-order-approvals.service.ts`](services/change-order-approvals.service.ts), [`services/change-order-pricing.service.ts`](services/change-order-pricing.service.ts), [`services/change-orders.service.ts`](services/change-orders.service.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`services/change-order-access.service.ts`](services/change-order-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/change-orders` | Authenticated actor and applicable service scope | [`ChangeOrdersController.list`](controllers/change-orders.controller.ts#L16) |
| GET | `/api/change-orders/:id` | Authenticated actor and applicable service scope | [`ChangeOrdersController.detail`](controllers/change-orders.controller.ts#L19) |
| POST | `/api/projects/:id/change-orders` | Authenticated actor and applicable service scope | [`ChangeOrdersController.create`](controllers/change-orders.controller.ts#L22) |
| GET | `/api/projects/:id/change-orders/choices` | Authenticated actor and applicable service scope | [`ChangeOrdersController.choices`](controllers/change-orders.controller.ts#L27) |
| POST | `/api/projects/:id/change-orders/preview` | Authenticated actor and applicable service scope | [`ChangeOrdersController.preview`](controllers/change-orders.controller.ts#L30) |
| PATCH | `/api/change-orders/:id` | Authenticated actor and applicable service scope | [`ChangeOrdersController.update`](controllers/change-orders.controller.ts#L35) |
| POST | `/api/change-orders/:id/actions` | Authenticated actor and applicable service scope | [`ChangeOrdersController.action`](controllers/change-orders.controller.ts#L40) |
| GET | `/api/change-orders/:id/preview-pdf` | Authenticated actor and applicable service scope | [`ChangeOrdersController.draft`](controllers/change-orders.controller.ts#L45) |
| POST | `/api/change-orders/:id/revisions/:revision/render` | Authenticated actor and applicable service scope | [`ChangeOrdersController.render`](controllers/change-orders.controller.ts#L51) |
| GET | `/api/change-orders/:id/revisions/:revision/pdf` | Authenticated actor and applicable service scope | [`ChangeOrdersController.pdf`](controllers/change-orders.controller.ts#L56) |

## Imports and exports

**ChangeOrdersModule** imports `AuthModule`, `ClientModule`, `CommercialDocumentsModule`, `ProjectAccessModule`, `QuotationModule`, `SettingsModule` and exports `ChangeOrderAccessService`, `ChangeOrderApprovalsService`.

## Transactions and locking

Keep quote and project source locks, stale revision rejection, actor checks and issued snapshots in the transaction that already owns them.

## Tests

- Use the isolated integration suites and downstream module tests for this feature.
- Relevant guarded suites include [`phase111-change-orders.e2e-spec.ts`](../../../test/phase111-change-orders.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
