# Tasks

Tasks, review, timer, reporting, comments, attachments and shared Media storage.

Separate creation, queries, writes, assignments, timer commands and review jobs retain the established workflow. Report services share completion metrics. Media upload, read and lifecycle own scanning and storage.

## Files and folders

| Responsibility | Files |
| --- | --- |
| Framework configuration | [`storage/config/multer-task-attachment.config.ts`](storage/config/multer-task-attachment.config.ts) |
| Fixed business vocabulary and policies | [`constants/media-file-policy.constants.ts`](constants/media-file-policy.constants.ts), [`constants/task-attachment.constants.ts`](constants/task-attachment.constants.ts) |
| HTTP request validation and responses | [`controllers/task-attachment.controller.ts`](controllers/task-attachment.controller.ts), [`controllers/task-collaboration.controller.ts`](controllers/task-collaboration.controller.ts), [`controllers/task-records.controller.ts`](controllers/task-records.controller.ts), [`controllers/task-reports.controller.ts`](controllers/task-reports.controller.ts), [`controllers/task-review.controller.ts`](controllers/task-review.controller.ts), [`controllers/task-timer.controller.ts`](controllers/task-timer.controller.ts) |
| Validated request contracts | [`dto/approve-task-review.dto.ts`](dto/approve-task-review.dto.ts), [`dto/assign-task.dto.ts`](dto/assign-task.dto.ts), [`dto/create-task-attachment.dto.ts`](dto/create-task-attachment.dto.ts), [`dto/create-task-comment.dto.ts`](dto/create-task-comment.dto.ts), [`dto/create-task-tag.dto.ts`](dto/create-task-tag.dto.ts), [`dto/create-task.dto.ts`](dto/create-task.dto.ts), [`dto/pause-task-timer.dto.ts`](dto/pause-task-timer.dto.ts), [`dto/play-task-timer.dto.ts`](dto/play-task-timer.dto.ts), [`dto/query-employee-performance-report.dto.ts`](dto/query-employee-performance-report.dto.ts), [`dto/query-my-tasks.dto.ts`](dto/query-my-tasks.dto.ts), [`dto/query-my-time-summary.dto.ts`](dto/query-my-time-summary.dto.ts), [`dto/query-overdue-tasks-report.dto.ts`](dto/query-overdue-tasks-report.dto.ts), [`dto/query-review-summary-report.dto.ts`](dto/query-review-summary-report.dto.ts), [`dto/query-task-comments.dto.ts`](dto/query-task-comments.dto.ts), [`dto/query-task-dashboard.dto.ts`](dto/query-task-dashboard.dto.ts), [`dto/query-task-summary-report.dto.ts`](dto/query-task-summary-report.dto.ts), [`dto/query-task-time-entries.dto.ts`](dto/query-task-time-entries.dto.ts), [`dto/query-task-time-summary.dto.ts`](dto/query-task-time-summary.dto.ts), [`dto/query-tasks.dto.ts`](dto/query-tasks.dto.ts), [`dto/query-working-hours-report.dto.ts`](dto/query-working-hours-report.dto.ts), [`dto/reject-task-review.dto.ts`](dto/reject-task-review.dto.ts), [`dto/request-changes.dto.ts`](dto/request-changes.dto.ts), [`dto/resume-task-timer.dto.ts`](dto/resume-task-timer.dto.ts), [`dto/stop-task-timer.dto.ts`](dto/stop-task-timer.dto.ts), [`dto/submit-task.dto.ts`](dto/submit-task.dto.ts), [`dto/task-execution.dto.ts`](dto/task-execution.dto.ts), [`dto/update-task-comment.dto.ts`](dto/update-task-comment.dto.ts), [`dto/update-task.dto.ts`](dto/update-task.dto.ts) |
| Nest module registration, controller order and exports | [`task-timer-auto-pause.module.ts`](task-timer-auto-pause.module.ts), [`tasks.module.ts`](tasks.module.ts) |
| Native storage injection adapter | [`storage/local-storage.provider.ts`](storage/local-storage.provider.ts) |
| Route and permission declarations | [`routes/tasks.routes.ts`](routes/tasks.routes.ts) |
| Business workflows and authorization | [`services/task-assignment.service.ts`](services/task-assignment.service.ts), [`services/task-attachment.service.ts`](services/task-attachment.service.ts), [`services/task-comment.service.ts`](services/task-comment.service.ts), [`services/task-completion-metrics.service.ts`](services/task-completion-metrics.service.ts), [`services/task-create.service.ts`](services/task-create.service.ts), [`services/task-lifecycle.service.ts`](services/task-lifecycle.service.ts), [`services/task-organization-dashboard.service.ts`](services/task-organization-dashboard.service.ts), [`services/task-outcome-report.service.ts`](services/task-outcome-report.service.ts), [`services/task-performance-report.service.ts`](services/task-performance-report.service.ts), [`services/task-personal-dashboard.service.ts`](services/task-personal-dashboard.service.ts), [`services/task-read.service.ts`](services/task-read.service.ts), [`services/task-record-access.service.ts`](services/task-record-access.service.ts), [`services/task-record-write.service.ts`](services/task-record-write.service.ts), [`services/task-review-decision.service.ts`](services/task-review-decision.service.ts), [`services/task-review.service.ts`](services/task-review.service.ts), [`services/task-tag.service.ts`](services/task-tag.service.ts), [`services/task-team-dashboard.service.ts`](services/task-team-dashboard.service.ts), [`services/task-time-query.service.ts`](services/task-time-query.service.ts), [`services/task-timer-access.service.ts`](services/task-timer-access.service.ts), [`services/task-timer-start.service.ts`](services/task-timer-start.service.ts), [`services/task-timer-status.service.ts`](services/task-timer-status.service.ts), [`services/task-timer-stop.service.ts`](services/task-timer-stop.service.ts), [`services/task-workflow-access.service.ts`](services/task-workflow-access.service.ts), [`services/task-working-hours.service.ts`](services/task-working-hours.service.ts), [`storage/services/clamav-scanner.service.ts`](storage/services/clamav-scanner.service.ts), [`storage/services/media-download.service.ts`](storage/services/media-download.service.ts), [`storage/services/media-lifecycle.service.ts`](storage/services/media-lifecycle.service.ts), [`storage/services/media-upload.service.ts`](storage/services/media-upload.service.ts), [`storage/services/tasks-storage-reconciliation.service.ts`](storage/services/tasks-storage-reconciliation.service.ts), [`services/task-code.service.ts`](services/task-code.service.ts), [`services/task-timer-auto-pause.service.ts`](services/task-timer-auto-pause.service.ts) |
| Shared type contracts | [`storage/types/media-storage.types.ts`](storage/types/media-storage.types.ts), [`storage/types/storage.types.ts`](storage/types/storage.types.ts), [`types/task-assignment-conflict.types.ts`](types/task-assignment-conflict.types.ts), [`types/task-attachment.types.ts`](types/task-attachment.types.ts) |
| Reusable validation, projection or computation | [`storage/utils/media-archive-validation.util.ts`](storage/utils/media-archive-validation.util.ts), [`storage/utils/media-file-validation.util.ts`](storage/utils/media-file-validation.util.ts), [`storage/utils/media-format-validation.util.ts`](storage/utils/media-format-validation.util.ts), [`utils/task-record-fixture.util.ts`](utils/task-record-fixture.util.ts), [`utils/task-time.util.ts`](utils/task-time.util.ts), [`utils/task-timer-fixture.util.ts`](utils/task-timer-fixture.util.ts), [`utils/task-visibility.util.ts`](utils/task-visibility.util.ts), [`utils/task-workflow-fixture.util.ts`](utils/task-workflow-fixture.util.ts), [`utils/task-calendar-date.util.ts`](utils/task-calendar-date.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`services/task-record-access.service.ts`](services/task-record-access.service.ts), [`services/task-timer-access.service.ts`](services/task-timer-access.service.ts), [`services/task-workflow-access.service.ts`](services/task-workflow-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/tasks/timer/active` | `tasks.timer.view_active` | [`TaskTimerController.getActiveTimer`](controllers/task-timer.controller.ts#L33) |
| GET | `/api/tasks/my-time-summary` | `tasks.time.view_own` or `tasks.time.view_summary` | [`TaskTimerController.getMyTimeSummary`](controllers/task-timer.controller.ts#L45) |
| POST | `/api/tasks/:id/timer/play` | `tasks.timer.play` | [`TaskTimerController.playTimer`](controllers/task-timer.controller.ts#L60) |
| POST | `/api/tasks/:id/timer/pause` | `tasks.timer.pause` | [`TaskTimerController.pauseTimer`](controllers/task-timer.controller.ts#L82) |
| POST | `/api/tasks/:id/timer/resume` | `tasks.timer.resume` | [`TaskTimerController.resumeTimer`](controllers/task-timer.controller.ts#L102) |
| POST | `/api/tasks/:id/timer/stop` | `tasks.timer.stop` | [`TaskTimerController.stopTimer`](controllers/task-timer.controller.ts#L122) |
| GET | `/api/tasks/:id/time-entries` | `tasks.time.view` or `tasks.time.view_own` | [`TaskTimerController.getTimeEntries`](controllers/task-timer.controller.ts#L142) |
| GET | `/api/tasks/:id/time-summary` | `tasks.time.view_summary` or `tasks.time.view_own` | [`TaskTimerController.getTimeSummary`](controllers/task-timer.controller.ts#L160) |
| GET | `/api/tasks/dashboard/my` | `dashboard.view` or `tasks.view_own` | [`TaskReportsController.getEmployeeDashboard`](controllers/task-reports.controller.ts#L39) |
| GET | `/api/tasks/dashboard/team` | `reports.view` or `tasks.view` | [`TaskReportsController.getTeamDashboard`](controllers/task-reports.controller.ts#L55) |
| GET | `/api/tasks/dashboard/organization` | `reports.view` | [`TaskReportsController.getOrganizationDashboard`](controllers/task-reports.controller.ts#L71) |
| GET | `/api/tasks/reports/summary` | `reports.view` or `tasks.view` | [`TaskReportsController.getTaskSummaryReport`](controllers/task-reports.controller.ts#L87) |
| GET | `/api/tasks/reports/working-hours` | `tasks.time.view` or `tasks.time.view_summary` or `reports.view` | [`TaskReportsController.getWorkingHoursReport`](controllers/task-reports.controller.ts#L102) |
| GET | `/api/tasks/reports/employee-performance` | `reports.view` or `tasks.view` | [`TaskReportsController.getEmployeePerformanceReport`](controllers/task-reports.controller.ts#L118) |
| GET | `/api/tasks/reports/overdue` | `reports.view` or `tasks.view` | [`TaskReportsController.getOverdueTasksReport`](controllers/task-reports.controller.ts#L134) |
| GET | `/api/tasks/reports/reviews` | `reports.view` or `tasks.review` or `tasks.approve` | [`TaskReportsController.getReviewSummaryReport`](controllers/task-reports.controller.ts#L149) |
| POST | `/api/tasks` | `tasks.create` | [`TaskRecordsController.createTask`](controllers/task-records.controller.ts#L34) |
| GET | `/api/tasks` | `tasks.view` | [`TaskRecordsController.findTasks`](controllers/task-records.controller.ts#L51) |
| GET | `/api/tasks/my-tasks` | `tasks.view_own` | [`TaskRecordsController.findMyTasks`](controllers/task-records.controller.ts#L67) |
| GET | `/api/tasks/tags` | `tasks.view` or `tasks.manage_tags` | [`TaskRecordsController.listTags`](controllers/task-records.controller.ts#L82) |
| POST | `/api/tasks/tags` | `tasks.manage_tags` | [`TaskRecordsController.createTag`](controllers/task-records.controller.ts#L93) |
| DELETE | `/api/tasks/tags/:tagId` | `tasks.manage_tags` | [`TaskRecordsController.deleteTag`](controllers/task-records.controller.ts#L106) |
| GET | `/api/tasks/:id` | `tasks.view` or `tasks.view_own` | [`TaskRecordsController.findTaskById`](controllers/task-records.controller.ts#L120) |
| PATCH | `/api/tasks/:id` | `tasks.update` | [`TaskRecordsController.updateTask`](controllers/task-records.controller.ts#L137) |
| PATCH | `/api/tasks/:id/assign` | `tasks.assign` | [`TaskRecordsController.reassignTask`](controllers/task-records.controller.ts#L156) |
| DELETE | `/api/tasks/:id` | `tasks.delete` | [`TaskRecordsController.deleteTask`](controllers/task-records.controller.ts#L176) |
| GET | `/api/tasks/:id/history` | `tasks.view_history` or `tasks.view_own` | [`TaskRecordsController.getTaskHistory`](controllers/task-records.controller.ts#L195) |
| POST | `/api/tasks/:id/submit` | `tasks.submit` | [`TaskReviewController.submitTask`](controllers/task-review.controller.ts#L31) |
| POST | `/api/tasks/:id/approve` | `tasks.approve` | [`TaskReviewController.approveTask`](controllers/task-review.controller.ts#L52) |
| POST | `/api/tasks/:id/reviews/:reviewId/approve` | `tasks.approve` | [`TaskReviewController.approveTaskReview`](controllers/task-review.controller.ts#L73) |
| POST | `/api/tasks/:id/request-changes` | `tasks.review` or `tasks.approve` | [`TaskReviewController.requestChanges`](controllers/task-review.controller.ts#L94) |
| POST | `/api/tasks/:id/reviews/:reviewId/request-changes` | `tasks.review` or `tasks.approve` | [`TaskReviewController.requestChangesOnReview`](controllers/task-review.controller.ts#L115) |
| POST | `/api/tasks/:id/reject` | `tasks.approve` | [`TaskReviewController.rejectTask`](controllers/task-review.controller.ts#L132) |
| POST | `/api/tasks/:id/reviews/:reviewId/reject` | `tasks.approve` | [`TaskReviewController.rejectTaskReview`](controllers/task-review.controller.ts#L151) |
| GET | `/api/tasks/:id/reviews` | `tasks.view` or `tasks.view_own` | [`TaskReviewController.listReviews`](controllers/task-review.controller.ts#L168) |
| POST | `/api/tasks/:id/cancel` | `tasks.update` | [`TaskReviewController.cancelTask`](controllers/task-review.controller.ts#L185) |
| POST | `/api/tasks/:id/reopen` | `tasks.approve` | [`TaskReviewController.reopenTask`](controllers/task-review.controller.ts#L204) |
| POST | `/api/tasks/:id/comments` | `tasks.comment` | [`TaskCollaborationController.addComment`](controllers/task-collaboration.controller.ts#L26) |
| GET | `/api/tasks/:id/comments` | `tasks.view` or `tasks.view_own` | [`TaskCollaborationController.listComments`](controllers/task-collaboration.controller.ts#L44) |
| PATCH | `/api/tasks/:id/comments/:commentId` | `tasks.comment` | [`TaskCollaborationController.updateComment`](controllers/task-collaboration.controller.ts#L61) |
| DELETE | `/api/tasks/:id/comments/:commentId` | `tasks.comment` | [`TaskCollaborationController.deleteComment`](controllers/task-collaboration.controller.ts#L81) |
| POST | `/api/tasks/:id/attachments` | `tasks.attachment` | [`TaskAttachmentController.addAttachment`](controllers/task-attachment.controller.ts#L28) |
| GET | `/api/tasks/:id/attachments` | `tasks.view` or `tasks.view_own` | [`TaskAttachmentController.listAttachments`](controllers/task-attachment.controller.ts#L53) |
| GET | `/api/tasks/:id/attachments/:attachmentId/download` | `tasks.view` or `tasks.view_own` | [`TaskAttachmentController.downloadAttachment`](controllers/task-attachment.controller.ts#L70) |
| GET | `/api/tasks/:id/attachments/:attachmentId/preview` | `tasks.view` or `tasks.view_own` | [`TaskAttachmentController.previewAttachment`](controllers/task-attachment.controller.ts#L108) |
| POST | `/api/tasks/:id/attachments/:attachmentId/rescan` | `tasks.approve` or `tasks.review` | [`TaskAttachmentController.rescanAttachment`](controllers/task-attachment.controller.ts#L148) |
| DELETE | `/api/tasks/:id/attachments/:attachmentId` | `tasks.attachment` | [`TaskAttachmentController.deleteAttachment`](controllers/task-attachment.controller.ts#L170) |

## Imports and exports

**TasksModule** imports `DatabaseModule`, `UsersModule`, `AuthModule`, `AuditModule`, `TaskTimerAutoPauseModule`, `ProjectAccessModule` and exports `TaskRecordAccessService`, `TaskCreateService`, `TaskCodeService`, `TaskTimerStatusService`, `TaskWorkflowAccessService`, `TaskPersonalDashboardService`, `TaskTeamDashboardService`, `TaskOrganizationDashboardService`, `TaskOutcomeReportService`, `TaskWorkingHoursService`, `TaskPerformanceReportService`, `LocalStorageProvider`, `ClamAvScannerService`, `MediaUploadService`, `TasksStorageReconciliationService`.

## Transactions and locking

Preserve task and worker locks, serialized auto-pause, work-log consistency, review audit, report visibility and fail-closed uploads.

## Tests

- Existing unit suites include [`storage/clamav-scanner.service.spec.ts`](storage/clamav-scanner.service.spec.ts), [`storage/local-storage.provider.spec.ts`](storage/local-storage.provider.spec.ts), [`storage/media-archive-validation.spec.ts`](storage/media-archive-validation.spec.ts), [`storage/media-format-validation.spec.ts`](storage/media-format-validation.spec.ts), [`storage/tasks-storage-reconciliation.service.spec.ts`](storage/tasks-storage-reconciliation.service.spec.ts), [`task-code.service.spec.ts`](task-code.service.spec.ts), [`task-collaboration.spec.ts`](task-collaboration.spec.ts), [`task-review-workflow.spec.ts`](task-review-workflow.spec.ts), [`task-terminal-lifecycle.spec.ts`](task-terminal-lifecycle.spec.ts), [`task-time.utils.spec.ts`](task-time.utils.spec.ts), [`task-timer-auto-pause.service.spec.ts`](task-timer-auto-pause.service.spec.ts), [`task-timer-start.spec.ts`](task-timer-start.spec.ts), [`task-timer-status.spec.ts`](task-timer-status.spec.ts), [`task-timer-stop.spec.ts`](task-timer-stop.spec.ts), [`tasks-reports.service.spec.ts`](tasks-reports.service.spec.ts), [`tasks-tags.spec.ts`](tasks-tags.spec.ts), [`tasks-visibility-and-workflow.spec.ts`](tasks-visibility-and-workflow.spec.ts), [`tasks-visibility.helper.spec.ts`](tasks-visibility.helper.spec.ts), [`tasks.service.spec.ts`](tasks.service.spec.ts).
- Relevant guarded suites include [`tasks-phase6-3-2.e2e-spec.ts`](../../../test/tasks-phase6-3-2.e2e-spec.ts), [`tasks-phase6-3-3.e2e-spec.ts`](../../../test/tasks-phase6-3-3.e2e-spec.ts), [`tasks-phase6-3-4.e2e-spec.ts`](../../../test/tasks-phase6-3-4.e2e-spec.ts), [`tasks-phase6-3-5.e2e-spec.ts`](../../../test/tasks-phase6-3-5.e2e-spec.ts), [`tasks-phase6-3-6.e2e-spec.ts`](../../../test/tasks-phase6-3-6.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
