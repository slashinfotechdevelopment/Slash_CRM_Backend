# Insights

Permission-scoped summaries, reports, filters, layout and exports.

Source repositories handle workforce, sales, finance, training, support and notification scopes. The authorization provider and widget registry govern widget and drilldown access.

## Files and folders

| Responsibility | Files |
| --- | --- |
| Fixed business vocabulary and policies | [`constants/insight-report-catalog.constants.ts`](constants/insight-report-catalog.constants.ts), [`constants/insight-widget-registry.constants.ts`](constants/insight-widget-registry.constants.ts) |
| HTTP request validation and responses | [`controllers/insights.controller.ts`](controllers/insights.controller.ts) |
| Nest module registration, controller order and exports | [`insights.module.ts`](insights.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/approval-metrics.repository.ts`](repositories/approval-metrics.repository.ts), [`repositories/approval-queue-filters.repository.ts`](repositories/approval-queue-filters.repository.ts), [`repositories/billing-service-projection.repository.ts`](repositories/billing-service-projection.repository.ts), [`repositories/execution-metrics.repository.ts`](repositories/execution-metrics.repository.ts), [`repositories/execution-scope.repository.ts`](repositories/execution-scope.repository.ts), [`repositories/filter-options.repository.ts`](repositories/filter-options.repository.ts), [`repositories/finance-metrics.repository.ts`](repositories/finance-metrics.repository.ts), [`repositories/finance-report-rows.repository.ts`](repositories/finance-report-rows.repository.ts), [`repositories/finance-reports.repository.ts`](repositories/finance-reports.repository.ts), [`repositories/insight-layout.repository.ts`](repositories/insight-layout.repository.ts), [`repositories/management-exceptions.repository.ts`](repositories/management-exceptions.repository.ts), [`repositories/notification-metrics.repository.ts`](repositories/notification-metrics.repository.ts), [`repositories/notification-report-scan.repository.ts`](repositories/notification-report-scan.repository.ts), [`repositories/notification-source-scope.repository.ts`](repositories/notification-source-scope.repository.ts), [`repositories/operational-approvals.repository.ts`](repositories/operational-approvals.repository.ts), [`repositories/payment-project-scope.repository.ts`](repositories/payment-project-scope.repository.ts), [`repositories/personal-contributions.repository.ts`](repositories/personal-contributions.repository.ts), [`repositories/personal-metrics.repository.ts`](repositories/personal-metrics.repository.ts), [`repositories/personal-performance-report.repository.ts`](repositories/personal-performance-report.repository.ts), [`repositories/project-cost-reports.repository.ts`](repositories/project-cost-reports.repository.ts), [`repositories/project-record-reports.repository.ts`](repositories/project-record-reports.repository.ts), [`repositories/project-risk-projections.repository.ts`](repositories/project-risk-projections.repository.ts), [`repositories/report-rows.repository.ts`](repositories/report-rows.repository.ts), [`repositories/sales-attribution.repository.ts`](repositories/sales-attribution.repository.ts), [`repositories/sales-metrics.repository.ts`](repositories/sales-metrics.repository.ts), [`repositories/sales-performance.repository.ts`](repositories/sales-performance.repository.ts), [`repositories/sales-record-reports.repository.ts`](repositories/sales-record-reports.repository.ts), [`repositories/sales-scope.repository.ts`](repositories/sales-scope.repository.ts), [`repositories/sales-staff-report.repository.ts`](repositories/sales-staff-report.repository.ts), [`repositories/support-metrics.repository.ts`](repositories/support-metrics.repository.ts), [`repositories/support-report-rows.repository.ts`](repositories/support-report-rows.repository.ts), [`repositories/training-financial-scope.repository.ts`](repositories/training-financial-scope.repository.ts), [`repositories/training-linked-report.repository.ts`](repositories/training-linked-report.repository.ts), [`repositories/training-metrics.repository.ts`](repositories/training-metrics.repository.ts), [`repositories/training-record-reports.repository.ts`](repositories/training-record-reports.repository.ts), [`repositories/training-staff-report.repository.ts`](repositories/training-staff-report.repository.ts), [`repositories/training-stipend-report.repository.ts`](repositories/training-stipend-report.repository.ts), [`repositories/training-workload.repository.ts`](repositories/training-workload.repository.ts), [`repositories/workforce-availability.repository.ts`](repositories/workforce-availability.repository.ts), [`repositories/workforce-metrics.repository.ts`](repositories/workforce-metrics.repository.ts), [`repositories/workforce-record-reports.repository.ts`](repositories/workforce-record-reports.repository.ts), [`repositories/workforce-scope.repository.ts`](repositories/workforce-scope.repository.ts) |
| Route and permission declarations | [`routes/insights.routes.ts`](routes/insights.routes.ts) |
| Business workflows and authorization | [`services/dashboard.service.ts`](services/dashboard.service.ts), [`services/layout.service.ts`](services/layout.service.ts), [`services/reports.service.ts`](services/reports.service.ts), [`services/insight-access.service.ts`](services/insight-access.service.ts), [`services/insights-export.service.ts`](services/insights-export.service.ts) |
| Shared type contracts | [`types/insight-contract.types.ts`](types/insight-contract.types.ts) |
| Reusable validation, projection or computation | [`utils/insight-aging.util.ts`](utils/insight-aging.util.ts), [`utils/insight-layout-resolution.util.ts`](utils/insight-layout-resolution.util.ts), [`utils/insight-lookup.util.ts`](utils/insight-lookup.util.ts), [`utils/insight-period.util.ts`](utils/insight-period.util.ts), [`utils/insight-query.util.ts`](utils/insight-query.util.ts), [`utils/insight-widget-drilldowns.util.ts`](utils/insight-widget-drilldowns.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`services/insight-access.service.ts`](services/insight-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/insights` | Authenticated actor and applicable service scope | [`InsightsController.overview`](controllers/insights.controller.ts#L18) |
| GET | `/api/insights/dashboard/:section` | Authenticated actor and applicable service scope | [`InsightsController.section`](controllers/insights.controller.ts#L22) |
| GET | `/api/insights/dashboard/:section/filters` | Authenticated actor and applicable service scope | [`InsightsController.dashboardOptions`](controllers/insights.controller.ts#L28) |
| PUT | `/api/insights/preferences` | Authenticated actor and applicable service scope | [`InsightsController.preferences`](controllers/insights.controller.ts#L34) |
| POST | `/api/insights/preferences/reset` | Authenticated actor and applicable service scope | [`InsightsController.resetPreferences`](controllers/insights.controller.ts#L38) |
| GET | `/api/insights/layouts/targets/:type` | Authenticated actor and applicable service scope | [`InsightsController.targets`](controllers/insights.controller.ts#L42) |
| GET | `/api/insights/layouts/:type/:id` | Authenticated actor and applicable service scope | [`InsightsController.configuration`](controllers/insights.controller.ts#L48) |
| PUT | `/api/insights/layouts/:type/:id` | Authenticated actor and applicable service scope | [`InsightsController.save`](controllers/insights.controller.ts#L54) |
| POST | `/api/insights/layouts/:type/:id/reset` | Authenticated actor and applicable service scope | [`InsightsController.reset`](controllers/insights.controller.ts#L60) |
| POST | `/api/insights/layouts/preview/:employee` | Authenticated actor and applicable service scope | [`InsightsController.preview`](controllers/insights.controller.ts#L66) |
| GET | `/api/insights/reports/:key` | Authenticated actor and applicable service scope | [`InsightsController.read`](controllers/insights.controller.ts#L72) |
| GET | `/api/insights/reports/:key/filters/:filter` | Authenticated actor and applicable service scope | [`InsightsController.reportOptions`](controllers/insights.controller.ts#L78) |
| GET | `/api/insights/reports/:key/export/:format` | Authenticated actor and applicable service scope | [`InsightsController.export`](controllers/insights.controller.ts#L84) |

## Imports and exports

**InsightsModule** imports `AuthModule`, `ClientModule`, `LeadsModule`, `DealsModule`, `QuotationModule`, `ProjectAccessModule`, `ProjectsModule`, `TasksModule`, `UsersModule`, `BillingModule`, `PaymentsModule`, `ChangeOrdersModule`, `SupportModule`, `NotificationsModule`, `CommercialDocumentsModule`, `TrainingModule` and has no public providers.

## Transactions and locking

Read calculations use caller-owned snapshot context and per-source permissions. Keep scoped filters, suppressed projections and saved layout version checks.

## Tests

- Existing unit suites include [`insight-rules.spec.ts`](insight-rules.spec.ts), [`insights-export.spec.ts`](insights-export.spec.ts), [`repositories/training-workload.spec.ts`](repositories/training-workload.spec.ts).
- Relevant guarded suites include [`phase16-insights.e2e-spec.ts`](../../../test/phase16-insights.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
