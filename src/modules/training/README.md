# Training

Training batches, enrollment, learning, attendance, placements, documents and stipends.

The access submodule exposes scoped training context. Dedicated batch, enrollment, schedule, learning and document services own business work and immutable progress projections.

## Files and folders

| Responsibility | Files |
| --- | --- |
| Fixed business vocabulary and policies | [`constants/training-permissions.constants.ts`](constants/training-permissions.constants.ts) |
| HTTP request validation and responses | [`controllers/training-batches.controller.ts`](controllers/training-batches.controller.ts), [`controllers/training-documents.controller.ts`](controllers/training-documents.controller.ts), [`controllers/training-operations.controller.ts`](controllers/training-operations.controller.ts), [`controllers/training-queries.controller.ts`](controllers/training-queries.controller.ts) |
| Validated request contracts | [`dto/training.dto.ts`](dto/training.dto.ts) |
| Nest module registration, controller order and exports | [`training-access.module.ts`](training-access.module.ts), [`training.module.ts`](training.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/training-conflicts.repository.ts`](repositories/training-conflicts.repository.ts), [`repositories/training-payment-source.repository.ts`](repositories/training-payment-source.repository.ts), [`repositories/training-progress-projection.repository.ts`](repositories/training-progress-projection.repository.ts) |
| Route and permission declarations | [`routes/training-batches.routes.ts`](routes/training-batches.routes.ts), [`routes/training-documents.routes.ts`](routes/training-documents.routes.ts), [`routes/training-operations.routes.ts`](routes/training-operations.routes.ts), [`routes/training-queries.routes.ts`](routes/training-queries.routes.ts) |
| Business workflows and authorization | [`services/training-access.service.ts`](services/training-access.service.ts), [`services/training-attendance.service.ts`](services/training-attendance.service.ts), [`services/training-batches.service.ts`](services/training-batches.service.ts), [`services/training-commercial.service.ts`](services/training-commercial.service.ts), [`services/training-documents.service.ts`](services/training-documents.service.ts), [`services/training-enrollments.service.ts`](services/training-enrollments.service.ts), [`services/training-learning.service.ts`](services/training-learning.service.ts), [`services/training-progress.service.ts`](services/training-progress.service.ts), [`services/training-queries.service.ts`](services/training-queries.service.ts), [`services/training-schedule.service.ts`](services/training-schedule.service.ts), [`services/training-stipends.service.ts`](services/training-stipends.service.ts), [`services/training-work-context.service.ts`](services/training-work-context.service.ts) |
| Reusable validation, projection or computation | [`utils/training-dates.util.ts`](utils/training-dates.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`constants/training-permissions.constants.ts`](constants/training-permissions.constants.ts), [`services/training-access.service.ts`](services/training-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/training/batches` | Authenticated actor and applicable service scope | [`TrainingBatchesController.list`](controllers/training-batches.controller.ts#L24) |
| POST | `/api/training/batches` | Authenticated actor and applicable service scope | [`TrainingBatchesController.create`](controllers/training-batches.controller.ts#L29) |
| GET | `/api/training/batches/:batchId` | Authenticated actor and applicable service scope | [`TrainingBatchesController.detail`](controllers/training-batches.controller.ts#L34) |
| PATCH | `/api/training/batches/:batchId` | Authenticated actor and applicable service scope | [`TrainingBatchesController.update`](controllers/training-batches.controller.ts#L39) |
| POST | `/api/training/batches/:batchId/lifecycle` | Authenticated actor and applicable service scope | [`TrainingBatchesController.lifecycle`](controllers/training-batches.controller.ts#L44) |
| POST | `/api/training/batches/:batchId/trainers` | Authenticated actor and applicable service scope | [`TrainingBatchesController.trainers`](controllers/training-batches.controller.ts#L49) |
| GET | `/api/training/batches/:batchId/history` | Authenticated actor and applicable service scope | [`TrainingBatchesController.history`](controllers/training-batches.controller.ts#L54) |
| GET | `/api/training/batches/:batchId/enrollments` | Authenticated actor and applicable service scope | [`TrainingBatchesController.enrollments`](controllers/training-batches.controller.ts#L59) |
| POST | `/api/training/batches/:batchId/enrollments` | Authenticated actor and applicable service scope | [`TrainingBatchesController.createEnrollment`](controllers/training-batches.controller.ts#L64) |
| POST | `/api/training/batches/:batchId/participants` | Authenticated actor and applicable service scope | [`TrainingBatchesController.participant`](controllers/training-batches.controller.ts#L69) |
| PATCH | `/api/training/batches/:batchId/participants/:id` | Authenticated actor and applicable service scope | [`TrainingBatchesController.editProfile`](controllers/training-batches.controller.ts#L74) |
| GET | `/api/training/batches/:batchId/enrollments/:id/commercial` | Authenticated actor and applicable service scope | [`TrainingBatchesController.commercial`](controllers/training-batches.controller.ts#L79) |
| POST | `/api/training/batches/:batchId/enrollments/:id/change` | Authenticated actor and applicable service scope | [`TrainingBatchesController.change`](controllers/training-batches.controller.ts#L84) |
| GET | `/api/training/batches/:batchId/sessions` | Authenticated actor and applicable service scope | [`TrainingBatchesController.sessions`](controllers/training-batches.controller.ts#L89) |
| POST | `/api/training/batches/:batchId/sessions` | Authenticated actor and applicable service scope | [`TrainingBatchesController.session`](controllers/training-batches.controller.ts#L94) |
| PATCH | `/api/training/batches/:batchId/sessions/:id` | Authenticated actor and applicable service scope | [`TrainingBatchesController.editSession`](controllers/training-batches.controller.ts#L99) |
| POST | `/api/training/batches/:batchId/sessions/:id/status` | Authenticated actor and applicable service scope | [`TrainingBatchesController.sessionStatus`](controllers/training-batches.controller.ts#L104) |
| POST | `/api/training/batches/:batchId/rules` | Authenticated actor and applicable service scope | [`TrainingBatchesController.rule`](controllers/training-batches.controller.ts#L109) |
| POST | `/api/training/batches/:batchId/rules/:id` | Authenticated actor and applicable service scope | [`TrainingBatchesController.ruleAction`](controllers/training-batches.controller.ts#L114) |
| GET | `/api/training/batches/:batchId/attendance` | Authenticated actor and applicable service scope | [`TrainingOperationsController.attendance`](controllers/training-operations.controller.ts#L23) |
| POST | `/api/training/batches/:batchId/attendance` | Authenticated actor and applicable service scope | [`TrainingOperationsController.mark`](controllers/training-operations.controller.ts#L28) |
| GET | `/api/training/batches/:batchId/learning` | Authenticated actor and applicable service scope | [`TrainingOperationsController.learningDetail`](controllers/training-operations.controller.ts#L33) |
| POST | `/api/training/batches/:batchId/topics/:id` | Authenticated actor and applicable service scope | [`TrainingOperationsController.topic`](controllers/training-operations.controller.ts#L38) |
| POST | `/api/training/batches/:batchId/activities` | Authenticated actor and applicable service scope | [`TrainingOperationsController.activity`](controllers/training-operations.controller.ts#L43) |
| POST | `/api/training/batches/:batchId/activities/:id/submissions/:placement` | Authenticated actor and applicable service scope | [`TrainingOperationsController.submission`](controllers/training-operations.controller.ts#L48) |
| POST | `/api/training/batches/:batchId/assessments` | Authenticated actor and applicable service scope | [`TrainingOperationsController.assessment`](controllers/training-operations.controller.ts#L53) |
| POST | `/api/training/batches/:batchId/assessments/:id/evaluations/:placement` | Authenticated actor and applicable service scope | [`TrainingOperationsController.evaluation`](controllers/training-operations.controller.ts#L58) |
| GET | `/api/training/batches/:batchId/progress` | Authenticated actor and applicable service scope | [`TrainingOperationsController.progressSummary`](controllers/training-operations.controller.ts#L63) |
| POST | `/api/training/batches/:batchId/enrollments/:id/complete` | Authenticated actor and applicable service scope | [`TrainingOperationsController.finish`](controllers/training-operations.controller.ts#L68) |
| GET | `/api/training/batches/:batchId/enrollments/:id/stipends` | Authenticated actor and applicable service scope | [`TrainingOperationsController.stipendDetails`](controllers/training-operations.controller.ts#L73) |
| POST | `/api/training/batches/:batchId/enrollments/:id/stipend-policy` | Authenticated actor and applicable service scope | [`TrainingOperationsController.policy`](controllers/training-operations.controller.ts#L78) |
| POST | `/api/training/batches/:batchId/enrollments/:id/stipends` | Authenticated actor and applicable service scope | [`TrainingOperationsController.calculate`](controllers/training-operations.controller.ts#L83) |
| POST | `/api/training/batches/:batchId/enrollments/:id/stipends/:stipendId` | Authenticated actor and applicable service scope | [`TrainingOperationsController.decision`](controllers/training-operations.controller.ts#L88) |
| GET | `/api/training/lookups` | Authenticated actor and applicable service scope | [`TrainingQueriesController.lookups`](controllers/training-queries.controller.ts#L14) |
| GET | `/api/training/participants` | Authenticated actor and applicable service scope | [`TrainingQueriesController.profiles`](controllers/training-queries.controller.ts#L17) |
| GET | `/api/training/participants/:id` | Authenticated actor and applicable service scope | [`TrainingQueriesController.profile`](controllers/training-queries.controller.ts#L20) |
| GET | `/api/training/related/:entity/:id` | Authenticated actor and applicable service scope | [`TrainingQueriesController.related`](controllers/training-queries.controller.ts#L23) |
| GET | `/api/training/batches/:batchId/documents` | Authenticated actor and applicable service scope | [`TrainingDocumentsController.list`](controllers/training-documents.controller.ts#L18) |
| POST | `/api/training/batches/:batchId/documents` | Authenticated actor and applicable service scope | [`TrainingDocumentsController.upload`](controllers/training-documents.controller.ts#L23) |
| GET | `/api/training/batches/:batchId/documents/:documentId` | Authenticated actor and applicable service scope | [`TrainingDocumentsController.download`](controllers/training-documents.controller.ts#L31) |

## Imports and exports

**TrainingModule** imports `AuthModule`, `ClientModule`, `DealsModule`, `QuotationModule`, `CommercialDocumentsModule`, `TrainingAccessModule`, `TasksModule` and exports `TrainingProgressService`.
**TrainingAccessModule** imports `ClientModule` and exports `TrainingAccessService`, `TrainingWorkContextService`.

## Transactions and locking

Preserve batch and enrollment locks, participant conflicts, scoped training evidence, history and existing transaction and compensation rules.

## Tests

- Use the isolated integration suites and downstream module tests for this feature.
- Relevant guarded suites include [`phase111-browser.e2e-spec.ts`](../../../test/phase111-browser.e2e-spec.ts), [`phase111-change-orders.e2e-spec.ts`](../../../test/phase111-change-orders.e2e-spec.ts), [`phase111-legacy-timer.e2e-spec.ts`](../../../test/phase111-legacy-timer.e2e-spec.ts), [`phase111-projects-work.e2e-spec.ts`](../../../test/phase111-projects-work.e2e-spec.ts), [`phase112-training.e2e-spec.ts`](../../../test/phase112-training.e2e-spec.ts), [`phase13-final-training.e2e-spec.ts`](../../../test/phase13-final-training.e2e-spec.ts), [`phase16-p5-training-scale.e2e-spec.ts`](../../../test/phase16-p5-training-scale.e2e-spec.ts), [`phase16-training-parity.e2e-spec.ts`](../../../test/phase16-training-parity.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
