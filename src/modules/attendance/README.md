# Attendance

Shift assignment, punches, breaks, correction, overtime, work-from-home and reconciliation.

Services own lifecycle and review. The correction session repository uses its caller transaction. Calendar, break-allocation and calculation utilities preserve historical snapshots and confirmed duration rules.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/attendance-correction.controller.ts`](controllers/attendance-correction.controller.ts), [`controllers/attendance-overtime.controller.ts`](controllers/attendance-overtime.controller.ts), [`controllers/attendance-reconciliation.controller.ts`](controllers/attendance-reconciliation.controller.ts), [`controllers/attendance-shifts.controller.ts`](controllers/attendance-shifts.controller.ts), [`controllers/attendance-wfh.controller.ts`](controllers/attendance-wfh.controller.ts), [`controllers/attendance.controller.ts`](controllers/attendance.controller.ts) |
| Validated request contracts | [`dto/approve-correction-request.dto.ts`](dto/approve-correction-request.dto.ts), [`dto/approve-overtime-request.dto.ts`](dto/approve-overtime-request.dto.ts), [`dto/assign-shift.dto.ts`](dto/assign-shift.dto.ts), [`dto/break-policy.dto.ts`](dto/break-policy.dto.ts), [`dto/check-in.dto.ts`](dto/check-in.dto.ts), [`dto/check-out.dto.ts`](dto/check-out.dto.ts), [`dto/create-correction-request.dto.ts`](dto/create-correction-request.dto.ts), [`dto/create-overtime-request.dto.ts`](dto/create-overtime-request.dto.ts), [`dto/create-shift-definition.dto.ts`](dto/create-shift-definition.dto.ts), [`dto/create-wfh-request.dto.ts`](dto/create-wfh-request.dto.ts), [`dto/query-anomalies.dto.ts`](dto/query-anomalies.dto.ts), [`dto/query-attendance-history.dto.ts`](dto/query-attendance-history.dto.ts), [`dto/query-correction-requests.dto.ts`](dto/query-correction-requests.dto.ts), [`dto/query-overtime-requests.dto.ts`](dto/query-overtime-requests.dto.ts), [`dto/query-reconciliation-runs.dto.ts`](dto/query-reconciliation-runs.dto.ts), [`dto/query-reconciliation-status.dto.ts`](dto/query-reconciliation-status.dto.ts), [`dto/query-shifts.dto.ts`](dto/query-shifts.dto.ts), [`dto/query-wfh-requests.dto.ts`](dto/query-wfh-requests.dto.ts), [`dto/recalculate-attendance.dto.ts`](dto/recalculate-attendance.dto.ts), [`dto/reject-correction-request.dto.ts`](dto/reject-correction-request.dto.ts), [`dto/reject-overtime-request.dto.ts`](dto/reject-overtime-request.dto.ts), [`dto/reject-wfh-request.dto.ts`](dto/reject-wfh-request.dto.ts), [`dto/resolve-anomaly.dto.ts`](dto/resolve-anomaly.dto.ts), [`dto/start-break.dto.ts`](dto/start-break.dto.ts), [`dto/trigger-reconciliation.dto.ts`](dto/trigger-reconciliation.dto.ts), [`dto/update-shift-definition.dto.ts`](dto/update-shift-definition.dto.ts) |
| Nest module registration, controller order and exports | [`attendance.module.ts`](attendance.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/attendance-correction-session.repository.ts`](repositories/attendance-correction-session.repository.ts) |
| Route and permission declarations | [`routes/attendance-correction.routes.ts`](routes/attendance-correction.routes.ts), [`routes/attendance-overtime.routes.ts`](routes/attendance-overtime.routes.ts), [`routes/attendance-reconciliation.routes.ts`](routes/attendance-reconciliation.routes.ts), [`routes/attendance-shifts.routes.ts`](routes/attendance-shifts.routes.ts), [`routes/attendance-wfh.routes.ts`](routes/attendance-wfh.routes.ts), [`routes/attendance.routes.ts`](routes/attendance.routes.ts) |
| Business workflows and authorization | [`services/attendance-access.service.ts`](services/attendance-access.service.ts), [`services/attendance-calculation.service.ts`](services/attendance-calculation.service.ts), [`services/attendance-anomaly-query.service.ts`](services/attendance-anomaly-query.service.ts), [`services/attendance-anomaly-resolution.service.ts`](services/attendance-anomaly-resolution.service.ts), [`services/attendance-break.service.ts`](services/attendance-break.service.ts), [`services/attendance-check-in.service.ts`](services/attendance-check-in.service.ts), [`services/attendance-check-out.service.ts`](services/attendance-check-out.service.ts), [`services/attendance-correction-query.service.ts`](services/attendance-correction-query.service.ts), [`services/attendance-correction-record.service.ts`](services/attendance-correction-record.service.ts), [`services/attendance-correction-request.service.ts`](services/attendance-correction-request.service.ts), [`services/attendance-correction-review.service.ts`](services/attendance-correction-review.service.ts), [`services/attendance-history.service.ts`](services/attendance-history.service.ts), [`services/attendance-overtime-query.service.ts`](services/attendance-overtime-query.service.ts), [`services/attendance-overtime-request.service.ts`](services/attendance-overtime-request.service.ts), [`services/attendance-overtime-review.service.ts`](services/attendance-overtime-review.service.ts), [`services/attendance-reconciliation-outcome.service.ts`](services/attendance-reconciliation-outcome.service.ts), [`services/attendance-reconciliation-query.service.ts`](services/attendance-reconciliation-query.service.ts), [`services/attendance-reconciliation-run.service.ts`](services/attendance-reconciliation-run.service.ts), [`services/attendance-record-recalculation.service.ts`](services/attendance-record-recalculation.service.ts), [`services/attendance-record-reconciliation.service.ts`](services/attendance-record-reconciliation.service.ts), [`services/attendance-shift-assignment.service.ts`](services/attendance-shift-assignment.service.ts), [`services/attendance-shift-definition.service.ts`](services/attendance-shift-definition.service.ts), [`services/attendance-shift-query.service.ts`](services/attendance-shift-query.service.ts), [`services/attendance-today.service.ts`](services/attendance-today.service.ts), [`services/attendance-wfh-query.service.ts`](services/attendance-wfh-query.service.ts), [`services/attendance-wfh-request.service.ts`](services/attendance-wfh-request.service.ts), [`services/attendance-wfh-review.service.ts`](services/attendance-wfh-review.service.ts) |
| Shared type contracts | [`types/attendance-calculation.types.ts`](types/attendance-calculation.types.ts), [`types/attendance-record-reconciliation.types.ts`](types/attendance-record-reconciliation.types.ts) |
| Reusable validation, projection or computation | [`utils/attendance-break-allocation.util.ts`](utils/attendance-break-allocation.util.ts), [`utils/attendance-break-policy.util.ts`](utils/attendance-break-policy.util.ts), [`utils/attendance-calculation.util.ts`](utils/attendance-calculation.util.ts), [`utils/attendance-calendar.util.ts`](utils/attendance-calendar.util.ts), [`utils/attendance-correction-projection.util.ts`](utils/attendance-correction-projection.util.ts), [`utils/attendance-correction-time.util.ts`](utils/attendance-correction-time.util.ts), [`utils/attendance-display.util.ts`](utils/attendance-display.util.ts), [`utils/attendance-interval.util.ts`](utils/attendance-interval.util.ts), [`utils/attendance-overtime-projection.util.ts`](utils/attendance-overtime-projection.util.ts), [`utils/attendance-reconciliation-retry.util.ts`](utils/attendance-reconciliation-retry.util.ts), [`utils/attendance-shift-projection.util.ts`](utils/attendance-shift-projection.util.ts), [`utils/attendance-wfh-projection.util.ts`](utils/attendance-wfh-projection.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`services/attendance-access.service.ts`](services/attendance-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| POST | `/api/attendance/shifts` | `attendance.manage_shifts` | [`AttendanceShiftsController.createShift`](controllers/attendance-shifts.controller.ts#L53) |
| GET | `/api/attendance/shifts` | `attendance.view` | [`AttendanceShiftsController.listShifts`](controllers/attendance-shifts.controller.ts#L70) |
| GET | `/api/attendance/shifts/my-assignments` | `attendance.view` | [`AttendanceShiftsController.getMyAssignments`](controllers/attendance-shifts.controller.ts#L81) |
| GET | `/api/attendance/shifts/effective/:userId` | `attendance.view` | [`AttendanceShiftsController.getEffectiveShift`](controllers/attendance-shifts.controller.ts#L96) |
| GET | `/api/attendance/shifts/assignments/:userId` | `attendance.view` | [`AttendanceShiftsController.getEmployeeAssignments`](controllers/attendance-shifts.controller.ts#L125) |
| POST | `/api/attendance/shifts/assign` | `attendance.manage_shifts` | [`AttendanceShiftsController.assignShift`](controllers/attendance-shifts.controller.ts#L146) |
| PATCH | `/api/attendance/shifts/assignments/:assignmentId` | `attendance.manage_shifts` | [`AttendanceShiftsController.updateAssignment`](controllers/attendance-shifts.controller.ts#L167) |
| DELETE | `/api/attendance/shifts/assignments/:assignmentId` | `attendance.manage_shifts` | [`AttendanceShiftsController.deleteAssignment`](controllers/attendance-shifts.controller.ts#L190) |
| GET | `/api/attendance/shifts/:id` | `attendance.view` | [`AttendanceShiftsController.getShiftById`](controllers/attendance-shifts.controller.ts#L212) |
| PATCH | `/api/attendance/shifts/:id` | `attendance.manage_shifts` | [`AttendanceShiftsController.updateShift`](controllers/attendance-shifts.controller.ts#L225) |
| DELETE | `/api/attendance/shifts/:id` | `attendance.manage_shifts` | [`AttendanceShiftsController.deleteShift`](controllers/attendance-shifts.controller.ts#L242) |
| POST | `/api/attendance/check-in` | `attendance.check_in` | [`AttendanceController.checkIn`](controllers/attendance.controller.ts#L48) |
| POST | `/api/attendance/check-out` | `attendance.check_out` | [`AttendanceController.checkOut`](controllers/attendance.controller.ts#L62) |
| POST | `/api/attendance/breaks/start` | `attendance.break_manage` | [`AttendanceController.startBreak`](controllers/attendance.controller.ts#L76) |
| POST | `/api/attendance/breaks/end` | `attendance.break_manage` | [`AttendanceController.endBreak`](controllers/attendance.controller.ts#L90) |
| GET | `/api/attendance/today` | `attendance.view` | [`AttendanceController.getToday`](controllers/attendance.controller.ts#L104) |
| GET | `/api/attendance/history` | `attendance.view` | [`AttendanceController.getHistory`](controllers/attendance.controller.ts#L116) |
| POST | `/api/attendance/records/:recordId/recalculate` | `attendance.manage_shifts` | [`AttendanceController.recalculate`](controllers/attendance.controller.ts#L136) |
| POST | `/api/attendance/overtime` | `attendance.request_overtime` | [`AttendanceOvertimeController.createRequest`](controllers/attendance-overtime.controller.ts#L44) |
| GET | `/api/attendance/overtime/my-requests` | `attendance.request_overtime` | [`AttendanceOvertimeController.getMyRequests`](controllers/attendance-overtime.controller.ts#L66) |
| GET | `/api/attendance/overtime` | `attendance.view_overtime` | [`AttendanceOvertimeController.getScopedRequests`](controllers/attendance-overtime.controller.ts#L81) |
| POST | `/api/attendance/overtime/:id/approve` | `attendance.approve_overtime` | [`AttendanceOvertimeController.approveRequest`](controllers/attendance-overtime.controller.ts#L101) |
| POST | `/api/attendance/overtime/:id/reject` | `attendance.approve_overtime` | [`AttendanceOvertimeController.rejectRequest`](controllers/attendance-overtime.controller.ts#L127) |
| POST | `/api/attendance/overtime/:id/cancel` | `attendance.request_overtime` | [`AttendanceOvertimeController.cancelRequest`](controllers/attendance-overtime.controller.ts#L153) |
| POST | `/api/attendance/wfh` | `attendance.request_wfh` | [`AttendanceWfhController.createRequest`](controllers/attendance-wfh.controller.ts#L41) |
| GET | `/api/attendance/wfh/my-requests` | `attendance.request_wfh` | [`AttendanceWfhController.getMyRequests`](controllers/attendance-wfh.controller.ts#L58) |
| GET | `/api/attendance/wfh` | `attendance.view_wfh` | [`AttendanceWfhController.getScopedRequests`](controllers/attendance-wfh.controller.ts#L73) |
| POST | `/api/attendance/wfh/:id/approve` | `attendance.approve_wfh` | [`AttendanceWfhController.approveRequest`](controllers/attendance-wfh.controller.ts#L93) |
| POST | `/api/attendance/wfh/:id/reject` | `attendance.approve_wfh` | [`AttendanceWfhController.rejectRequest`](controllers/attendance-wfh.controller.ts#L110) |
| POST | `/api/attendance/wfh/:id/cancel` | `attendance.request_wfh` | [`AttendanceWfhController.cancelRequest`](controllers/attendance-wfh.controller.ts#L131) |
| POST | `/api/attendance/corrections` | `attendance.correct_own` | [`AttendanceCorrectionController.createRequest`](controllers/attendance-correction.controller.ts#L45) |
| GET | `/api/attendance/corrections/my-requests` | `attendance.correct_own` | [`AttendanceCorrectionController.getMyRequests`](controllers/attendance-correction.controller.ts#L62) |
| GET | `/api/attendance/corrections` | `attendance.review_correction` | [`AttendanceCorrectionController.getScopedRequests`](controllers/attendance-correction.controller.ts#L77) |
| GET | `/api/attendance/corrections/:id` | Authenticated actor and applicable service scope | [`AttendanceCorrectionController.getRequestById`](controllers/attendance-correction.controller.ts#L97) |
| POST | `/api/attendance/corrections/:id/cancel` | `attendance.correct_own` | [`AttendanceCorrectionController.cancelRequest`](controllers/attendance-correction.controller.ts#L117) |
| POST | `/api/attendance/corrections/:id/approve` | `attendance.approve_correction` | [`AttendanceCorrectionController.approveRequest`](controllers/attendance-correction.controller.ts#L135) |
| POST | `/api/attendance/corrections/:id/reject` | `attendance.approve_correction` | [`AttendanceCorrectionController.rejectRequest`](controllers/attendance-correction.controller.ts#L161) |
| POST | `/api/attendance/reconciliation/run` | `attendance.reconcile` | [`AttendanceReconciliationController.triggerReconciliation`](controllers/attendance-reconciliation.controller.ts#L46) |
| GET | `/api/attendance/reconciliation/runs` | `attendance.reconcile` | [`AttendanceReconciliationController.listRuns`](controllers/attendance-reconciliation.controller.ts#L77) |
| GET | `/api/attendance/reconciliation/runs/:id` | `attendance.reconcile` | [`AttendanceReconciliationController.getRunDetails`](controllers/attendance-reconciliation.controller.ts#L97) |
| GET | `/api/attendance/reconciliation/status` | `attendance.view` | [`AttendanceReconciliationController.getReconciliationStatus`](controllers/attendance-reconciliation.controller.ts#L118) |
| GET | `/api/attendance/anomalies` | `attendance.view_anomalies` | [`AttendanceReconciliationController.listAnomalies`](controllers/attendance-reconciliation.controller.ts#L139) |
| GET | `/api/attendance/anomalies/:recordId` | `attendance.view_anomalies` | [`AttendanceReconciliationController.getAnomalyDetails`](controllers/attendance-reconciliation.controller.ts#L159) |
| POST | `/api/attendance/anomalies/:recordId/resolve` | `attendance.resolve_incident` | [`AttendanceReconciliationController.resolveAnomaly`](controllers/attendance-reconciliation.controller.ts#L183) |

## Imports and exports

**AttendanceModule** imports `DatabaseModule`, `AuditModule`, `AuthModule`, `UsersModule`, `RolesModule`, `PermissionsModule` and exports `AttendanceShiftDefinitionService`, `AttendanceShiftAssignmentService`, `AttendanceShiftQueryService`, `AttendanceAccessService`, `AttendanceCheckInService`, `AttendanceCheckOutService`, `AttendanceBreakService`, `AttendanceTodayService`, `AttendanceHistoryService`, `AttendanceRecordRecalculationService`, `AttendanceCalculationService`, `AttendanceOvertimeRequestService`, `AttendanceOvertimeReviewService`, `AttendanceOvertimeQueryService`, `AttendanceWfhRequestService`, `AttendanceWfhReviewService`, `AttendanceWfhQueryService`, `AttendanceCorrectionRequestService`, `AttendanceCorrectionQueryService`, `AttendanceCorrectionReviewService`, `AttendanceReconciliationRunService`, `AttendanceReconciliationQueryService`, `AttendanceAnomalyQueryService`, `AttendanceAnomalyResolutionService`.

## Transactions and locking

Preserve the attendance lock hierarchy, attendance and work-log reconciliation, bounded retries and immutable shift and break snapshots. Reuse the existing recalculation service from write paths.

## Tests

- Existing unit suites include [`attendance.utils.spec.ts`](attendance.utils.spec.ts).
- Relevant guarded suites include [`attendance-phase6-2-1.e2e-spec.ts`](../../../test/attendance-phase6-2-1.e2e-spec.ts), [`attendance-phase6-2-2.e2e-spec.ts`](../../../test/attendance-phase6-2-2.e2e-spec.ts), [`attendance-phase6-2-3.e2e-spec.ts`](../../../test/attendance-phase6-2-3.e2e-spec.ts), [`attendance-phase6-2-4.e2e-spec.ts`](../../../test/attendance-phase6-2-4.e2e-spec.ts), [`attendance-phase6-2-5.e2e-spec.ts`](../../../test/attendance-phase6-2-5.e2e-spec.ts), [`attendance-phase6-2-6.e2e-spec.ts`](../../../test/attendance-phase6-2-6.e2e-spec.ts), [`attendance-phase6-2-7.e2e-spec.ts`](../../../test/attendance-phase6-2-7.e2e-spec.ts), [`attendance-phase6-2-8.e2e-spec.ts`](../../../test/attendance-phase6-2-8.e2e-spec.ts), [`attendance-stage6-1-verification.e2e-spec.ts`](../../../test/attendance-stage6-1-verification.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
