# Admin dashboard

Administrative workforce, task and lead summaries.

The four read services own employee sessions and activity, task summaries, lead funnel summaries and lead attribution. The Super Admin guard gates these cross-feature reads. Keep each aggregation with its source business job.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/admin-dashboard.controller.ts`](controllers/admin-dashboard.controller.ts) |
| Validated request contracts | [`dto/admin-dashboard.dto.ts`](dto/admin-dashboard.dto.ts), [`dto/query-date-range.dto.ts`](dto/query-date-range.dto.ts), [`dto/query-employee-activity.dto.ts`](dto/query-employee-activity.dto.ts), [`dto/query-employee-sessions.dto.ts`](dto/query-employee-sessions.dto.ts), [`dto/query-employee-tasks.dto.ts`](dto/query-employee-tasks.dto.ts), [`dto/query-lead-trend.dto.ts`](dto/query-lead-trend.dto.ts) |
| Native authorization or readiness checks | [`guards/super-admin.guard.ts`](guards/super-admin.guard.ts) |
| Nest module registration, controller order and exports | [`admin-dashboard.module.ts`](admin-dashboard.module.ts) |
| Route and permission declarations | [`routes/admin-dashboard.routes.ts`](routes/admin-dashboard.routes.ts) |
| Business workflows and authorization | [`services/admin-dashboard-employee-activity.service.ts`](services/admin-dashboard-employee-activity.service.ts), [`services/admin-dashboard-employee-tasks.service.ts`](services/admin-dashboard-employee-tasks.service.ts), [`services/admin-dashboard-leads-by-source.service.ts`](services/admin-dashboard-leads-by-source.service.ts), [`services/admin-dashboard-leads-summary.service.ts`](services/admin-dashboard-leads-summary.service.ts) |
| Reusable validation, projection or computation | [`utils/admin-dashboard.util.ts`](utils/admin-dashboard.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/admin/employees/activity` | `SUPER_ADMIN` | [`AdminDashboardController.getEmployeeActivity`](controllers/admin-dashboard.controller.ts#L40) |
| GET | `/api/admin/employees/:id/sessions` | `SUPER_ADMIN` | [`AdminDashboardController.getEmployeeSessions`](controllers/admin-dashboard.controller.ts#L57) |
| GET | `/api/admin/employees/:id/tasks` | `SUPER_ADMIN` | [`AdminDashboardController.getEmployeeTasks`](controllers/admin-dashboard.controller.ts#L82) |
| GET | `/api/admin/tasks/summary` | `SUPER_ADMIN` | [`AdminDashboardController.getTasksSummary`](controllers/admin-dashboard.controller.ts#L103) |
| GET | `/api/admin/leads/summary` | `SUPER_ADMIN` | [`AdminDashboardController.getLeadsSummary`](controllers/admin-dashboard.controller.ts#L123) |
| GET | `/api/admin/leads/by-employee` | `SUPER_ADMIN` | [`AdminDashboardController.getLeadsByEmployee`](controllers/admin-dashboard.controller.ts#L139) |
| GET | `/api/admin/leads/trend` | `SUPER_ADMIN` | [`AdminDashboardController.getLeadsTrend`](controllers/admin-dashboard.controller.ts#L155) |
| GET | `/api/admin/leads/by-source` | `SUPER_ADMIN` | [`AdminDashboardController.getLeadsBySource`](controllers/admin-dashboard.controller.ts#L171) |

## Imports and exports

**AdminDashboardModule** imports `DatabaseModule`, `AuthModule` and exports `AdminDashboardEmployeeActivityService`, `AdminDashboardEmployeeTasksService`, `AdminDashboardLeadsSummaryService`, `AdminDashboardLeadsBySourceService`.

## Transactions and locking

Read-only queries. Keep existing aggregation windows and absence semantics.

## Tests

- Existing unit suites include [`admin-dashboard.service.spec.ts`](admin-dashboard.service.spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
