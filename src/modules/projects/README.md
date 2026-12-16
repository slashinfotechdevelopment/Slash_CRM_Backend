# Projects

Projects, milestones, work context, work logs, timers, documents and project costs.

The access submodule exposes reusable work scope. Separate project services own commercial links, schedule and delivery. Work services preserve interval and timer calculations.

## Files and folders

| Responsibility | Files |
| --- | --- |
| Fixed business vocabulary and policies | [`constants/execution-permissions.constants.ts`](constants/execution-permissions.constants.ts) |
| HTTP request validation and responses | [`controllers/project-documents.controller.ts`](controllers/project-documents.controller.ts), [`controllers/projects.controller.ts`](controllers/projects.controller.ts), [`controllers/work-logs.controller.ts`](controllers/work-logs.controller.ts) |
| Nest module registration, controller order and exports | [`project-access.module.ts`](project-access.module.ts), [`projects.module.ts`](projects.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/execution-audit.repository.ts`](repositories/execution-audit.repository.ts), [`repositories/work-intervals.repository.ts`](repositories/work-intervals.repository.ts) |
| Route and permission declarations | [`routes/project-documents.routes.ts`](routes/project-documents.routes.ts), [`routes/projects.routes.ts`](routes/projects.routes.ts), [`routes/work-logs.routes.ts`](routes/work-logs.routes.ts) |
| Business workflows and authorization | [`services/project-access.service.ts`](services/project-access.service.ts), [`services/project-commercial.service.ts`](services/project-commercial.service.ts), [`services/project-costing.service.ts`](services/project-costing.service.ts), [`services/project-deliverables.service.ts`](services/project-deliverables.service.ts), [`services/project-documents.service.ts`](services/project-documents.service.ts), [`services/project-lifecycle.service.ts`](services/project-lifecycle.service.ts), [`services/project-lookups.service.ts`](services/project-lookups.service.ts), [`services/project-milestones.service.ts`](services/project-milestones.service.ts), [`services/project-overview.service.ts`](services/project-overview.service.ts), [`services/project-team.service.ts`](services/project-team.service.ts), [`services/projects.service.ts`](services/projects.service.ts), [`services/task-execution.service.ts`](services/task-execution.service.ts), [`services/work-context.service.ts`](services/work-context.service.ts), [`services/work-logs.service.ts`](services/work-logs.service.ts), [`services/work-timers.service.ts`](services/work-timers.service.ts) |
| Reusable validation, projection or computation | [`utils/project-commercial-values.util.ts`](utils/project-commercial-values.util.ts), [`utils/project-input.util.ts`](utils/project-input.util.ts), [`utils/project-progress.util.ts`](utils/project-progress.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`constants/execution-permissions.constants.ts`](constants/execution-permissions.constants.ts), [`services/project-access.service.ts`](services/project-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/projects` | Authenticated actor and applicable service scope | [`ProjectsController.list`](controllers/projects.controller.ts#L27) |
| POST | `/api/projects` | Authenticated actor and applicable service scope | [`ProjectsController.create`](controllers/projects.controller.ts#L30) |
| GET | `/api/projects/overview` | Authenticated actor and applicable service scope | [`ProjectsController.summary`](controllers/projects.controller.ts#L33) |
| GET | `/api/projects/milestone-presets` | Authenticated actor and applicable service scope | [`ProjectsController.presets`](controllers/projects.controller.ts#L36) |
| GET | `/api/projects/lookups` | Authenticated actor and applicable service scope | [`ProjectsController.lookup`](controllers/projects.controller.ts#L39) |
| GET | `/api/projects/:id/history` | Authenticated actor and applicable service scope | [`ProjectsController.history`](controllers/projects.controller.ts#L45) |
| GET | `/api/projects/:id` | Authenticated actor and applicable service scope | [`ProjectsController.detail`](controllers/projects.controller.ts#L50) |
| PATCH | `/api/projects/:id` | Authenticated actor and applicable service scope | [`ProjectsController.update`](controllers/projects.controller.ts#L53) |
| GET | `/api/projects/:id/commercial` | Authenticated actor and applicable service scope | [`ProjectsController.commercial`](controllers/projects.controller.ts#L58) |
| GET | `/api/projects/:id/costing` | Authenticated actor and applicable service scope | [`ProjectsController.costs`](controllers/projects.controller.ts#L61) |
| PATCH | `/api/projects/:id/costing` | Authenticated actor and applicable service scope | [`ProjectsController.estimate`](controllers/projects.controller.ts#L64) |
| POST | `/api/projects/:id/expenses` | Authenticated actor and applicable service scope | [`ProjectsController.expense`](controllers/projects.controller.ts#L69) |
| POST | `/api/projects/:id/lifecycle` | Authenticated actor and applicable service scope | [`ProjectsController.transition`](controllers/projects.controller.ts#L74) |
| POST | `/api/projects/:id/progress` | Authenticated actor and applicable service scope | [`ProjectsController.progress`](controllers/projects.controller.ts#L79) |
| POST | `/api/projects/:id/team` | Authenticated actor and applicable service scope | [`ProjectsController.addMember`](controllers/projects.controller.ts#L84) |
| POST | `/api/projects/:id/team/:member/end` | Authenticated actor and applicable service scope | [`ProjectsController.endMember`](controllers/projects.controller.ts#L89) |
| POST | `/api/projects/:id/milestones` | Authenticated actor and applicable service scope | [`ProjectsController.addMilestone`](controllers/projects.controller.ts#L94) |
| PATCH | `/api/projects/:id/milestones/:milestone` | Authenticated actor and applicable service scope | [`ProjectsController.editMilestone`](controllers/projects.controller.ts#L99) |
| POST | `/api/projects/:id/milestone-presets` | Authenticated actor and applicable service scope | [`ProjectsController.importPresets`](controllers/projects.controller.ts#L104) |
| POST | `/api/projects/:id/dependencies` | Authenticated actor and applicable service scope | [`ProjectsController.dependency`](controllers/projects.controller.ts#L109) |
| POST | `/api/projects/:id/milestones/:milestone/dependencies` | Authenticated actor and applicable service scope | [`ProjectsController.milestoneDependency`](controllers/projects.controller.ts#L114) |
| POST | `/api/projects/:id/deliverables` | Authenticated actor and applicable service scope | [`ProjectsController.addDeliverable`](controllers/projects.controller.ts#L119) |
| PATCH | `/api/projects/:id/deliverables/:deliverable` | Authenticated actor and applicable service scope | [`ProjectsController.editDeliverable`](controllers/projects.controller.ts#L124) |
| POST | `/api/projects/:id/deliverables/:deliverable/submit` | Authenticated actor and applicable service scope | [`ProjectsController.submit`](controllers/projects.controller.ts#L129) |
| POST | `/api/projects/:id/deliverables/:deliverable/review` | Authenticated actor and applicable service scope | [`ProjectsController.review`](controllers/projects.controller.ts#L134) |
| GET | `/api/work-logs` | Authenticated actor and applicable service scope | [`WorkLogsController.list`](controllers/work-logs.controller.ts#L19) |
| GET | `/api/work-logs/review` | Authenticated actor and applicable service scope | [`WorkLogsController.pending`](controllers/work-logs.controller.ts#L22) |
| GET | `/api/work-logs/active` | Authenticated actor and applicable service scope | [`WorkLogsController.active`](controllers/work-logs.controller.ts#L25) |
| POST | `/api/work-logs/timers` | Authenticated actor and applicable service scope | [`WorkLogsController.start`](controllers/work-logs.controller.ts#L28) |
| POST | `/api/work-logs/cost-rates` | Authenticated actor and applicable service scope | [`WorkLogsController.rate`](controllers/work-logs.controller.ts#L31) |
| GET | `/api/work-logs/cost-rates/:employee` | Authenticated actor and applicable service scope | [`WorkLogsController.rates`](controllers/work-logs.controller.ts#L34) |
| POST | `/api/work-logs` | Authenticated actor and applicable service scope | [`WorkLogsController.create`](controllers/work-logs.controller.ts#L39) |
| PATCH | `/api/work-logs/:id` | Authenticated actor and applicable service scope | [`WorkLogsController.edit`](controllers/work-logs.controller.ts#L42) |
| POST | `/api/work-logs/:id/submit` | Authenticated actor and applicable service scope | [`WorkLogsController.submit`](controllers/work-logs.controller.ts#L47) |
| POST | `/api/work-logs/:id/review` | Authenticated actor and applicable service scope | [`WorkLogsController.review`](controllers/work-logs.controller.ts#L52) |
| POST | `/api/work-logs/:id/correct` | Authenticated actor and applicable service scope | [`WorkLogsController.correct`](controllers/work-logs.controller.ts#L57) |
| POST | `/api/work-logs/:id/reconcile-timer` | Authenticated actor and applicable service scope | [`WorkLogsController.reconcile`](controllers/work-logs.controller.ts#L62) |
| POST | `/api/work-logs/:id/timer` | Authenticated actor and applicable service scope | [`WorkLogsController.timer`](controllers/work-logs.controller.ts#L67) |
| GET | `/api/projects/:id/documents` | Authenticated actor and applicable service scope | [`ProjectDocumentsController.list`](controllers/project-documents.controller.ts#L19) |
| POST | `/api/projects/:id/documents` | Authenticated actor and applicable service scope | [`ProjectDocumentsController.upload`](controllers/project-documents.controller.ts#L24) |
| POST | `/api/projects/:id/documents/deliverables/:deliverable` | Authenticated actor and applicable service scope | [`ProjectDocumentsController.uploadDeliverable`](controllers/project-documents.controller.ts#L31) |
| POST | `/api/projects/:id/documents/expenses/:expense` | Authenticated actor and applicable service scope | [`ProjectDocumentsController.uploadExpense`](controllers/project-documents.controller.ts#L39) |
| GET | `/api/projects/:id/documents/:document` | Authenticated actor and applicable service scope | [`ProjectDocumentsController.download`](controllers/project-documents.controller.ts#L47) |

## Imports and exports

**ProjectsModule** imports `AuthModule`, `ProjectAccessModule`, `ClientModule`, `DealsModule`, `QuotationModule`, `SettingsModule`, `CommercialDocumentsModule`, `TasksModule`, `TrainingAccessModule` and exports `WorkContextService`, `ProjectCostingService`, `ProjectsService`.
**ProjectAccessModule** imports `ClientModule`, `TrainingAccessModule` and exports `ProjectAccessService`, `TaskExecutionService`, `TrainingAccessModule`.

## Transactions and locking

Preserve project and worker lock ordering, versioning, approved work history and staged document cleanup. Do not allocate official numbers from preview.

## Tests

- Existing unit suites include [`execution-integrity.spec.ts`](execution-integrity.spec.ts).
- Relevant guarded suites include [`phase111-browser.e2e-spec.ts`](../../../test/phase111-browser.e2e-spec.ts), [`phase111-change-orders.e2e-spec.ts`](../../../test/phase111-change-orders.e2e-spec.ts), [`phase111-legacy-timer.e2e-spec.ts`](../../../test/phase111-legacy-timer.e2e-spec.ts), [`phase111-projects-work.e2e-spec.ts`](../../../test/phase111-projects-work.e2e-spec.ts), [`phase16-p3-project.e2e-spec.ts`](../../../test/phase16-p3-project.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
