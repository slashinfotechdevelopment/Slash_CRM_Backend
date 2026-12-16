# Departments

Department directory, hierarchy and administrative lifecycle.

Separate read and lifecycle services share department projections and stay behind the registered permissions.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/departments.controller.ts`](controllers/departments.controller.ts) |
| Validated request contracts | [`dto/create-department.dto.ts`](dto/create-department.dto.ts), [`dto/query-departments.dto.ts`](dto/query-departments.dto.ts), [`dto/update-department.dto.ts`](dto/update-department.dto.ts) |
| Nest module registration, controller order and exports | [`departments.module.ts`](departments.module.ts) |
| Route and permission declarations | [`routes/departments.routes.ts`](routes/departments.routes.ts) |
| Business workflows and authorization | [`services/department-lifecycle.service.ts`](services/department-lifecycle.service.ts), [`services/department-query.service.ts`](services/department-query.service.ts) |
| Reusable validation, projection or computation | [`utils/department-projection.util.ts`](utils/department-projection.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/departments` | `departments.view` | [`DepartmentsController.getDepartments`](controllers/departments.controller.ts#L42) |
| GET | `/api/departments/:id` | `departments.view` | [`DepartmentsController.getDepartmentById`](controllers/departments.controller.ts#L65) |
| POST | `/api/departments` | `departments.create` | [`DepartmentsController.createDepartment`](controllers/departments.controller.ts#L81) |
| PATCH | `/api/departments/:id` | `departments.update` | [`DepartmentsController.updateDepartment`](controllers/departments.controller.ts#L103) |
| DELETE | `/api/departments/:id` | `departments.delete` | [`DepartmentsController.deleteDepartment`](controllers/departments.controller.ts#L125) |

## Imports and exports

**DepartmentsModule** imports `DatabaseModule`, `AuditModule`, `AuthModule` and exports `DepartmentQueryService`, `DepartmentLifecycleService`.

## Transactions and locking

Preserve hierarchy checks, status transitions and scoped Prisma writes and audits.

## Tests

- Use the isolated integration suites and downstream module tests for this feature.
- Relevant guarded suites include [`demo-data-smoke.e2e-spec.ts`](../../../test/demo-data-smoke.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
