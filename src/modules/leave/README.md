# Leave

Leave policies, entitlements, balances, holidays, employee requests and review.

Dedicated services own calendar, balance, request, adjustment, lifecycle and review jobs. Preserve shared review and ledger contracts.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/leave-balance.controller.ts`](controllers/leave-balance.controller.ts), [`controllers/leave-holiday.controller.ts`](controllers/leave-holiday.controller.ts), [`controllers/leave-policy.controller.ts`](controllers/leave-policy.controller.ts), [`controllers/leave-request.controller.ts`](controllers/leave-request.controller.ts) |
| Validated request contracts | [`dto/adjust-leave-balance.dto.ts`](dto/adjust-leave-balance.dto.ts), [`dto/apply-leave-request.dto.ts`](dto/apply-leave-request.dto.ts), [`dto/create-cancellation-request.dto.ts`](dto/create-cancellation-request.dto.ts), [`dto/create-holiday.dto.ts`](dto/create-holiday.dto.ts), [`dto/create-leave-type.dto.ts`](dto/create-leave-type.dto.ts), [`dto/create-policy-version.dto.ts`](dto/create-policy-version.dto.ts), [`dto/create-weekly-off-policy.dto.ts`](dto/create-weekly-off-policy.dto.ts), [`dto/query-leave.dto.ts`](dto/query-leave.dto.ts), [`dto/review-cancellation-request.dto.ts`](dto/review-cancellation-request.dto.ts), [`dto/review-leave-request.dto.ts`](dto/review-leave-request.dto.ts), [`dto/sync-google-holidays.dto.ts`](dto/sync-google-holidays.dto.ts), [`dto/update-holiday.dto.ts`](dto/update-holiday.dto.ts), [`dto/update-leave-type.dto.ts`](dto/update-leave-type.dto.ts) |
| Nest module registration, controller order and exports | [`leave.module.ts`](leave.module.ts) |
| Route and permission declarations | [`routes/leave.routes.ts`](routes/leave.routes.ts) |
| Business workflows and authorization | [`services/leave-application.service.ts`](services/leave-application.service.ts), [`services/leave-balance.service.ts`](services/leave-balance.service.ts), [`services/leave-cancellation.service.ts`](services/leave-cancellation.service.ts), [`services/leave-holiday-feed.service.ts`](services/leave-holiday-feed.service.ts), [`services/leave-holiday.service.ts`](services/leave-holiday.service.ts), [`services/leave-policy.service.ts`](services/leave-policy.service.ts), [`services/leave-query.service.ts`](services/leave-query.service.ts), [`services/leave-review.service.ts`](services/leave-review.service.ts), [`services/leave-workday.service.ts`](services/leave-workday.service.ts) |
| Reusable validation, projection or computation | [`utils/leave-calendar-rules.util.ts`](utils/leave-calendar-rules.util.ts), [`utils/leave-service-fixture.util.ts`](utils/leave-service-fixture.util.ts), [`utils/leave.util.ts`](utils/leave.util.ts), [`utils/leave-review-policy.util.ts`](utils/leave-review-policy.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| POST | `/api/leave/types` | `leave.manage_types` | [`LeavePolicyController.createLeaveType`](controllers/leave-policy.controller.ts#L28) |
| GET | `/api/leave/types` | Authenticated actor and applicable service scope | [`LeavePolicyController.getLeaveTypes`](controllers/leave-policy.controller.ts#L44) |
| GET | `/api/leave/types/:id` | Authenticated actor and applicable service scope | [`LeavePolicyController.getLeaveTypeById`](controllers/leave-policy.controller.ts#L56) |
| PATCH | `/api/leave/types/:id` | `leave.manage_types` | [`LeavePolicyController.updateLeaveType`](controllers/leave-policy.controller.ts#L68) |
| POST | `/api/leave/types/:id/versions` | `leave.manage_policies` | [`LeavePolicyController.createPolicyVersion`](controllers/leave-policy.controller.ts#L85) |
| POST | `/api/leave/weekly-off-policies` | `leave.manage_weekly_offs` | [`LeavePolicyController.createWeeklyOffPolicy`](controllers/leave-policy.controller.ts#L102) |
| GET | `/api/leave/weekly-off-policies` | Authenticated actor and applicable service scope | [`LeavePolicyController.getWeeklyOffPolicies`](controllers/leave-policy.controller.ts#L118) |
| POST | `/api/leave/holidays` | `leave.manage_holidays` | [`LeaveHolidayController.createHoliday`](controllers/leave-holiday.controller.ts#L30) |
| GET | `/api/leave/holidays` | Authenticated actor and applicable service scope | [`LeaveHolidayController.getHolidays`](controllers/leave-holiday.controller.ts#L46) |
| GET | `/api/leave/holidays/calendar.ics` | Authenticated actor and applicable service scope | [`LeaveHolidayController.getHolidaysIcsFeed`](controllers/leave-holiday.controller.ts#L58) |
| POST | `/api/leave/holidays/sync-google-calendar` | `leave.manage_holidays` | [`LeaveHolidayController.syncGoogleCalendarHolidays`](controllers/leave-holiday.controller.ts#L72) |
| PATCH | `/api/leave/holidays/:id` | `leave.manage_holidays` | [`LeaveHolidayController.updateHoliday`](controllers/leave-holiday.controller.ts#L88) |
| DELETE | `/api/leave/holidays/:id` | `leave.manage_holidays` | [`LeaveHolidayController.deleteHoliday`](controllers/leave-holiday.controller.ts#L106) |
| POST | `/api/leave/requests` | `leave.apply` | [`LeaveRequestController.applyLeaveRequest`](controllers/leave-request.controller.ts#L34) |
| GET | `/api/leave/requests/my` | Authenticated actor and applicable service scope | [`LeaveRequestController.getMyLeaveRequests`](controllers/leave-request.controller.ts#L50) |
| GET | `/api/leave/requests` | `leave.view_requests` | [`LeaveRequestController.getLeaveRequests`](controllers/leave-request.controller.ts#L66) |
| GET | `/api/leave/requests/:id` | Authenticated actor and applicable service scope | [`LeaveRequestController.getLeaveRequestById`](controllers/leave-request.controller.ts#L79) |
| POST | `/api/leave/requests/:id/review` | `leave.approve` | [`LeaveRequestController.reviewLeaveRequest`](controllers/leave-request.controller.ts#L91) |
| POST | `/api/leave/requests/:id/cancel` | Authenticated actor and applicable service scope | [`LeaveRequestController.cancelLeaveRequest`](controllers/leave-request.controller.ts#L108) |
| POST | `/api/leave/cancellations/:id/review` | `leave.approve` | [`LeaveRequestController.reviewCancellationRequest`](controllers/leave-request.controller.ts#L124) |
| GET | `/api/leave/balances/my` | Authenticated actor and applicable service scope | [`LeaveBalanceController.getMyBalances`](controllers/leave-balance.controller.ts#L27) |
| GET | `/api/leave/balances` | `leave.view_balances` | [`LeaveBalanceController.getEmployeeBalances`](controllers/leave-balance.controller.ts#L43) |
| POST | `/api/leave/balances/adjust` | `leave.adjust_balances` | [`LeaveBalanceController.adjustLeaveBalance`](controllers/leave-balance.controller.ts#L64) |
| GET | `/api/leave/transactions` | `leave.view_balances` | [`LeaveBalanceController.getTransactions`](controllers/leave-balance.controller.ts#L80) |
| GET | `/api/leave/calendar` | Authenticated actor and applicable service scope | [`LeaveBalanceController.getLeaveCalendar`](controllers/leave-balance.controller.ts#L96) |
| GET | `/api/leave/reports/summary` | `leave.view_reports` | [`LeaveBalanceController.getLeaveReportSummary`](controllers/leave-balance.controller.ts#L108) |

## Imports and exports

**LeaveModule** imports `DatabaseModule`, `AuditModule`, `AuthModule`, `UsersModule`, `RolesModule`, `PermissionsModule` and exports `LeavePolicyService`, `LeaveHolidayService`, `LeaveHolidayFeedService`, `LeaveWorkdayService`, `LeaveApplicationService`, `LeaveCancellationService`, `LeaveReviewService`, `LeaveBalanceService`, `LeaveQueryService`.

## Transactions and locking

Preserve policy and balance locks, pending reservation and approved consumption, immutable transaction ledger and compensation.

## Tests

- Existing unit suites include [`leave-balance-adjustment.spec.ts`](leave-balance-adjustment.spec.ts), [`leave-cancellation.spec.ts`](leave-cancellation.spec.ts), [`leave-requests-1.spec.ts`](leave-requests-1.spec.ts), [`leave-requests-2.spec.ts`](leave-requests-2.spec.ts), [`leave-review.spec.ts`](leave-review.spec.ts), [`leave.service.spec.ts`](leave.service.spec.ts).
- Relevant guarded suites include [`leave-compatibility.e2e-spec.ts`](../../../test/leave-compatibility.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
