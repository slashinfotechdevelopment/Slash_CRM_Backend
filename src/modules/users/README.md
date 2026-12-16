# Users

Employee accounts, access scope, and role, department and permission assignments.

Account lifecycle, create, read, update, role assignment, department assignment, permission assignment and queries use explicit providers. The protected-admin repository owns the caller-transaction guard.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/users.controller.ts`](controllers/users.controller.ts) |
| Inherited controller handlers and constructor support | [`controllers/user-accounts.controller.ts`](controllers/user-accounts.controller.ts), [`controllers/user-assignments.controller.ts`](controllers/user-assignments.controller.ts), [`controllers/user-base.controller.ts`](controllers/user-base.controller.ts), [`controllers/user-lifecycle.controller.ts`](controllers/user-lifecycle.controller.ts) |
| Native NestJS request metadata | [`decorators/is-valid-user-profile.decorator.ts`](decorators/is-valid-user-profile.decorator.ts) |
| Validated request contracts | [`dto/assign-user-departments.dto.ts`](dto/assign-user-departments.dto.ts), [`dto/assign-user-permissions.dto.ts`](dto/assign-user-permissions.dto.ts), [`dto/assign-user-roles.dto.ts`](dto/assign-user-roles.dto.ts), [`dto/create-user.dto.ts`](dto/create-user.dto.ts), [`dto/employee-profile.dto.ts`](dto/employee-profile.dto.ts), [`dto/restore-user.dto.ts`](dto/restore-user.dto.ts), [`dto/update-employee-profile.dto.ts`](dto/update-employee-profile.dto.ts), [`dto/update-user-status.dto.ts`](dto/update-user-status.dto.ts), [`dto/update-user.dto.ts`](dto/update-user.dto.ts), [`dto/user-query.dto.ts`](dto/user-query.dto.ts) |
| Nest module registration, controller order and exports | [`users.module.ts`](users.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/user-admin-protection.repository.ts`](repositories/user-admin-protection.repository.ts) |
| Route and permission declarations | [`routes/user-accounts-http.routes.ts`](routes/user-accounts-http.routes.ts), [`routes/user-assignments-http.routes.ts`](routes/user-assignments-http.routes.ts), [`routes/user-lifecycle-http.routes.ts`](routes/user-lifecycle-http.routes.ts), [`routes/users.routes.ts`](routes/users.routes.ts) |
| Business workflows and authorization | [`services/user-create.service.ts`](services/user-create.service.ts), [`services/user-department-assignment.service.ts`](services/user-department-assignment.service.ts), [`services/user-lifecycle.service.ts`](services/user-lifecycle.service.ts), [`services/user-permission-assignment.service.ts`](services/user-permission-assignment.service.ts), [`services/user-permission-query.service.ts`](services/user-permission-query.service.ts), [`services/user-read.service.ts`](services/user-read.service.ts), [`services/user-role-assignment.service.ts`](services/user-role-assignment.service.ts), [`services/user-scope.service.ts`](services/user-scope.service.ts), [`services/user-update.service.ts`](services/user-update.service.ts) |
| Reusable validation, projection or computation | [`utils/user-test-fixture.util.ts`](utils/user-test-fixture.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| POST | `/api/users` | `users.create` | [`UsersController.create`](controllers/user-accounts.controller.ts#L14) |
| GET | `/api/users` | `users.view` | [`UsersController.findAll`](controllers/user-accounts.controller.ts#L57) |
| GET | `/api/users/me` | Authenticated actor and applicable service scope | [`UsersController.getMe`](controllers/user-accounts.controller.ts#L93) |
| PATCH | `/api/users/me` | Authenticated actor and applicable service scope | [`UsersController.updateMe`](controllers/user-accounts.controller.ts#L117) |
| GET | `/api/users/:id` | `users.view` | [`UsersController.findOne`](controllers/user-accounts.controller.ts#L145) |
| PATCH | `/api/users/:id` | `users.update` | [`UsersController.update`](controllers/user-accounts.controller.ts#L182) |
| PATCH | `/api/users/:id/status` | `users.update` | [`UsersController.updateStatus`](controllers/user-accounts.controller.ts#L232) |
| DELETE | `/api/users/:id` | `users.delete` | [`UsersController.remove`](controllers/user-lifecycle.controller.ts#L12) |
| POST | `/api/users/restore` | `users.delete` | [`UsersController.restoreByIdentifier`](controllers/user-lifecycle.controller.ts#L53) |
| PATCH | `/api/users/:id/restore` | `users.delete` | [`UsersController.restore`](controllers/user-lifecycle.controller.ts#L97) |
| PUT | `/api/users/:id/roles` | `roles.assign` | [`UsersController.replaceRoles`](controllers/user-lifecycle.controller.ts#L157) |
| POST | `/api/users/:id/roles` | `roles.assign` | [`UsersController.addRoles`](controllers/user-lifecycle.controller.ts#L201) |
| DELETE | `/api/users/:id/roles/:roleId` | `roles.assign` | [`UsersController.removeRole`](controllers/user-lifecycle.controller.ts#L246) |
| PUT | `/api/users/:id/departments` | `departments.update` | [`UsersController.replaceDepartments`](controllers/user-assignments.controller.ts#L12) |
| PUT | `/api/users/:id/permissions` | `permissions.assign` | [`UsersController.replacePermissions`](controllers/user-assignments.controller.ts#L57) |
| GET | `/api/users/:id/permissions` | `users.view` | [`UsersController.getEffectivePermissions`](controllers/user-assignments.controller.ts#L101) |

## Imports and exports

**UsersModule** imports `DatabaseModule`, `AuditModule`, `AuthModule`, `RolesModule` and exports `UserScopeService`.

## Transactions and locking

Preserve employee-only user creation, protected Super Admin, explicit DENY, locked operational admin checks, audit and sequence ownership.

## Tests

- Existing unit suites include [`users-add-and-remove-roles.spec.ts`](users-add-and-remove-roles.spec.ts), [`users-creation-validation.spec.ts`](users-creation-validation.spec.ts), [`users-department-assignment.spec.ts`](users-department-assignment.spec.ts), [`users-details.spec.ts`](users-details.spec.ts), [`users-effective-permissions.spec.ts`](users-effective-permissions.spec.ts), [`users-legacy-client-creation.spec.ts`](users-legacy-client-creation.spec.ts), [`users-lifecycle.spec.ts`](users-lifecycle.spec.ts), [`users-listing.spec.ts`](users-listing.spec.ts), [`users-replace-permissions.spec.ts`](users-replace-permissions.spec.ts), [`users-replace-roles.spec.ts`](users-replace-roles.spec.ts), [`users-restoration.spec.ts`](users-restoration.spec.ts), [`users.service.spec.ts`](users.service.spec.ts).
- Relevant guarded suites include [`demo-data-smoke.e2e-spec.ts`](../../../test/demo-data-smoke.e2e-spec.ts), [`user-lifecycle.e2e-spec.ts`](../../../test/user-lifecycle.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
