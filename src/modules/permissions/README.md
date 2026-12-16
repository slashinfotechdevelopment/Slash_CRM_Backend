# Permissions

Permission catalog and protected permission definitions.

Expose permission definitions through the dedicated service. Assignment of roles and direct overrides is owned by Roles and Users.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/permissions.controller.ts`](controllers/permissions.controller.ts) |
| Validated request contracts | [`dto/create-permission.dto.ts`](dto/create-permission.dto.ts), [`dto/permission-query.dto.ts`](dto/permission-query.dto.ts), [`dto/update-permission.dto.ts`](dto/update-permission.dto.ts) |
| Nest module registration, controller order and exports | [`permissions.module.ts`](permissions.module.ts) |
| Route and permission declarations | [`routes/permissions.routes.ts`](routes/permissions.routes.ts) |
| Business workflows and authorization | [`services/permissions.service.ts`](services/permissions.service.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| POST | `/api/permissions` | `permissions.assign` | [`PermissionsController.create`](controllers/permissions.controller.ts#L38) |
| GET | `/api/permissions` | `permissions.view` | [`PermissionsController.findAll`](controllers/permissions.controller.ts#L59) |
| GET | `/api/permissions/modules` | `permissions.view` | [`PermissionsController.findGroupedByModule`](controllers/permissions.controller.ts#L75) |
| GET | `/api/permissions/:id` | `permissions.view` | [`PermissionsController.findOne`](controllers/permissions.controller.ts#L94) |
| PATCH | `/api/permissions/:id` | `permissions.assign` | [`PermissionsController.update`](controllers/permissions.controller.ts#L108) |
| DELETE | `/api/permissions/:id` | `permissions.assign` | [`PermissionsController.remove`](controllers/permissions.controller.ts#L126) |

## Imports and exports

**PermissionsModule** imports `DatabaseModule`, `AuditModule`, `AuthModule` and exports `PermissionsService`.

## Transactions and locking

Preserve audit and server authorization, and keep definition provisioning and grant decisions separate.

## Tests

- Existing unit suites include [`permissions.service.spec.ts`](permissions.service.spec.ts).
- Relevant guarded suites include [`demo-data-smoke.e2e-spec.ts`](../../../test/demo-data-smoke.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
