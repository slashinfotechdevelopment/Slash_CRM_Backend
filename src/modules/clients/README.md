# Clients

Client organizations, contacts, addresses and commercial relationships.

Access, client persistence, children and relationship services own scoped records. Client and contact records are business entities.

## Files and folders

| Responsibility | Files |
| --- | --- |
| Fixed business vocabulary and policies | [`constants/client-permissions.constants.ts`](constants/client-permissions.constants.ts) |
| HTTP request validation and responses | [`controllers/client-children.controller.ts`](controllers/client-children.controller.ts), [`controllers/client.controller.ts`](controllers/client.controller.ts) |
| Validated request contracts | [`dto/client.dto.ts`](dto/client.dto.ts) |
| Nest module registration, controller order and exports | [`client.module.ts`](client.module.ts) |
| Route and permission declarations | [`routes/client-children.routes.ts`](routes/client-children.routes.ts), [`routes/client.routes.ts`](routes/client.routes.ts) |
| Business workflows and authorization | [`services/client-access.service.ts`](services/client-access.service.ts), [`services/client-children.service.ts`](services/client-children.service.ts), [`services/client-persistence.service.ts`](services/client-persistence.service.ts), [`services/client-relationships.service.ts`](services/client-relationships.service.ts), [`services/client.service.ts`](services/client.service.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`services/client-access.service.ts`](services/client-access.service.ts), [`constants/client-permissions.constants.ts`](constants/client-permissions.constants.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/clients` | Authenticated actor and applicable service scope | [`ClientController.list`](controllers/client.controller.ts#L19) |
| GET | `/api/clients/archived` | Authenticated actor and applicable service scope | [`ClientController.archived`](controllers/client.controller.ts#L24) |
| GET | `/api/clients/lookup` | Authenticated actor and applicable service scope | [`ClientController.lookup`](controllers/client.controller.ts#L29) |
| GET | `/api/clients/lookups/departments` | Authenticated actor and applicable service scope | [`ClientController.departments`](controllers/client.controller.ts#L34) |
| GET | `/api/clients/:id` | Authenticated actor and applicable service scope | [`ClientController.detail`](controllers/client.controller.ts#L39) |
| POST | `/api/clients` | Authenticated actor and applicable service scope | [`ClientController.create`](controllers/client.controller.ts#L45) |
| PATCH | `/api/clients/:id` | Authenticated actor and applicable service scope | [`ClientController.update`](controllers/client.controller.ts#L50) |
| PATCH | `/api/clients/:id/status` | Authenticated actor and applicable service scope | [`ClientController.status`](controllers/client.controller.ts#L55) |
| DELETE | `/api/clients/:id` | Authenticated actor and applicable service scope | [`ClientController.archive`](controllers/client.controller.ts#L60) |
| POST | `/api/clients/:id/restore` | Authenticated actor and applicable service scope | [`ClientController.restore`](controllers/client.controller.ts#L65) |
| PATCH | `/api/clients/:id/department` | Authenticated actor and applicable service scope | [`ClientController.move`](controllers/client.controller.ts#L71) |
| GET | `/api/clients/:id/activities` | Authenticated actor and applicable service scope | [`ClientController.activities`](controllers/client.controller.ts#L76) |
| POST | `/api/clients/:id/activities` | Authenticated actor and applicable service scope | [`ClientController.addActivity`](controllers/client.controller.ts#L81) |
| GET | `/api/clients/:id/employees` | Authenticated actor and applicable service scope | [`ClientController.employees`](controllers/client.controller.ts#L86) |
| POST | `/api/clients/:id/contacts` | Authenticated actor and applicable service scope | [`ClientChildrenController.createContact`](controllers/client-children.controller.ts#L21) |
| PATCH | `/api/clients/:id/contacts/:childId` | Authenticated actor and applicable service scope | [`ClientChildrenController.updateContact`](controllers/client-children.controller.ts#L26) |
| POST | `/api/clients/:id/addresses` | Authenticated actor and applicable service scope | [`ClientChildrenController.createAddress`](controllers/client-children.controller.ts#L32) |
| PATCH | `/api/clients/:id/addresses/:childId` | Authenticated actor and applicable service scope | [`ClientChildrenController.updateAddress`](controllers/client-children.controller.ts#L37) |
| POST | `/api/clients/:id/assignments` | Authenticated actor and applicable service scope | [`ClientChildrenController.createAssignment`](controllers/client-children.controller.ts#L43) |
| PATCH | `/api/clients/:id/assignments/:childId` | Authenticated actor and applicable service scope | [`ClientChildrenController.updateAssignment`](controllers/client-children.controller.ts#L48) |
| GET | `/api/clients/:id/:kind` | Authenticated actor and applicable service scope | [`ClientChildrenController.list`](controllers/client-children.controller.ts#L54) |
| DELETE | `/api/clients/:id/:kind/:childId` | Authenticated actor and applicable service scope | [`ClientChildrenController.archive`](controllers/client-children.controller.ts#L60) |
| POST | `/api/clients/:id/:kind/:childId/restore` | Authenticated actor and applicable service scope | [`ClientChildrenController.restore`](controllers/client-children.controller.ts#L66) |
| PATCH | `/api/clients/:id/:kind/:childId/status` | Authenticated actor and applicable service scope | [`ClientChildrenController.status`](controllers/client-children.controller.ts#L73) |

## Imports and exports

**ClientModule** imports `AuthModule` and exports `ClientService`, `ClientAccessService`, `ClientPersistenceService`, `CatalogCodeService`, `CatalogAccessService`, `CatalogPersistenceService`.

## Transactions and locking

Preserve client and child locks, scoped reads, audit and conversion relationships. This phase used structural movement only.

## Tests

- Use the isolated integration suites and downstream module tests for this feature.
- Relevant guarded suites include [`client-management.e2e-spec.ts`](../../../test/client-management.e2e-spec.ts), [`commercial-browser.e2e-spec.ts`](../../../test/commercial-browser.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
