# Roles

Role lifecycle and permission delegation.

The role repository owns queries. Lifecycle, delegation and grant services own role business rules and scope checks.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/roles.controller.ts`](controllers/roles.controller.ts) |
| Validated request contracts | [`dto/assign-permissions.dto.ts`](dto/assign-permissions.dto.ts), [`dto/create-role.dto.ts`](dto/create-role.dto.ts), [`dto/permission-assignment-item.dto.ts`](dto/permission-assignment-item.dto.ts), [`dto/role-query.dto.ts`](dto/role-query.dto.ts), [`dto/update-role.dto.ts`](dto/update-role.dto.ts) |
| Nest module registration, controller order and exports | [`roles.module.ts`](roles.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/role-query.repository.ts`](repositories/role-query.repository.ts) |
| Route and permission declarations | [`routes/roles.routes.ts`](routes/roles.routes.ts) |
| Business workflows and authorization | [`services/role-delegation.service.ts`](services/role-delegation.service.ts), [`services/role-grant.service.ts`](services/role-grant.service.ts), [`services/role-lifecycle.service.ts`](services/role-lifecycle.service.ts) |
| Reusable validation, projection or computation | [`utils/role-fixture.util.ts`](utils/role-fixture.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| POST | `/api/roles` | `roles.create` | [`RolesController.create`](controllers/roles.controller.ts#L47) |
| GET | `/api/roles` | `roles.view` | [`RolesController.findAll`](controllers/roles.controller.ts#L69) |
| GET | `/api/roles/:id` | `roles.view` | [`RolesController.findOne`](controllers/roles.controller.ts#L85) |
| PATCH | `/api/roles/:id` | `roles.update` | [`RolesController.update`](controllers/roles.controller.ts#L99) |
| DELETE | `/api/roles/:id` | `roles.delete` | [`RolesController.remove`](controllers/roles.controller.ts#L118) |
| PATCH | `/api/roles/:id/restore` | `roles.delete` | [`RolesController.restore`](controllers/roles.controller.ts#L137) |
| GET | `/api/roles/:id/permissions` | `roles.view` | [`RolesController.getPermissions`](controllers/roles.controller.ts#L159) |
| PUT | `/api/roles/:id/permissions` | `roles.assign` | [`RolesController.replacePermissions`](controllers/roles.controller.ts#L172) |
| POST | `/api/roles/:id/permissions` | `roles.assign` | [`RolesController.addPermission`](controllers/roles.controller.ts#L198) |
| DELETE | `/api/roles/:id/permissions/:permissionId` | `roles.assign` | [`RolesController.removePermission`](controllers/roles.controller.ts#L222) |

## Imports and exports

**RolesModule** imports `DatabaseModule`, `AuditModule`, `AuthModule` and exports `RoleQueryRepository`, `RoleDelegationService`, `RoleLifecycleService`, `RoleGrantService`.

## Transactions and locking

Preserve direct DENY, protected Super Admin, delegation limits, audit and lock ordering when grants and roles change.

## Tests

- Existing unit suites include [`role-grants.spec.ts`](role-grants.spec.ts), [`role-lifecycle.spec.ts`](role-lifecycle.spec.ts).
- Relevant guarded suites include [`demo-data-smoke.e2e-spec.ts`](../../../test/demo-data-smoke.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
