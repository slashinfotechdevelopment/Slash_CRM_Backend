# Phase 17.1 historical E2E maintenance inventory

Independent QA returned **PASS WITH DOCUMENTED LIMITATIONS**. The accepted verdict records **76 historical failures in 14 suites** across the original and candidate. Phase 17.1E tracks these cases for a separate maintenance pass. Each row links the local results available for that suite. The QA verdict covers rows where a separate original rerun artifact is absent from the handoff directory.

| Maintenance area | Suite | Failing cases | Observed issue | Evidence |
| --- | --- | ---: | --- | --- |
| Backend fixture problems | `test/demo-data-smoke.e2e-spec.ts` | 35 | TaskTimeEntry fixture setup aborts the suite. Retired account cases are also embedded in its assertions. | [Original](../scratch/phase17.1d-qa/e2e-results/recheck/base-demo-data-smoke.json) · [Candidate](../scratch/phase17.1d-qa/e2e-results/regular-4.json) |
| Hardcoded dates | `test/attendance-phase6-2-7.e2e-spec.ts` | 1 | Before-cutoff case expects 400 and receives 200. Review how the fixture derives the time and active shift. | [Original](../scratch/phase17.1d-qa/e2e-results/recheck/base-attendance-6-2-7.json) · [Candidate](../scratch/phase17.1d-qa/e2e-results/regular-2.json) |
| Hardcoded dates | `test/phase13-coverage.e2e-spec.ts` | 1 | Allocation returns 409. The fixture supplies fixed 6 December 2026 dates for payment and allocation. Confirm the date and finance preconditions in maintenance. | QA verdict · [Candidate](../scratch/phase17.1d-qa/e2e-results/recheck/cand-phase13-coverage.json) |
| Hardcoded dates | `test/phase13-qa-regressions.e2e-spec.ts` | 2 | Two allocation paths return 409. Fixed December payment, allocation and cheque dates require review against the seeded period. | QA verdict · [Candidate](../scratch/phase17.1d-qa/e2e-results/recheck/cand-phase13-qa-regressions.json) |
| Obsolete schema assertions | `test/deal-conversion.e2e-spec.ts` | 1 | Concurrent conversion assertion expects the retired clientProfileId property to be present with a null value. | QA verdict · [Candidate](../scratch/phase17.1d-qa/e2e-results/regular-4.json) |
| Retired CLIENT/ADMIN assumptions | `test/tasks-phase6-3-2.e2e-spec.ts` | 3 | Retired CLIENT authentication now returns 401. Two cases expect the legacy tasks.view_own behavior. | [Original](../scratch/phase17.1d-qa/e2e-results/recheck/base-tasks-6-3-2.json) · [Candidate](../scratch/phase17.1d-qa/e2e-results/regular-8.json) |
| Retired CLIENT/ADMIN assumptions | `test/tasks-phase6-3-4.e2e-spec.ts` | 2 | Both internal collaboration cases expect 403 from a retired CLIENT identity and receive 401. | [Original](../scratch/phase17.1d-qa/e2e-results/recheck/base-tasks-6-3-4.json) · [Candidate](../scratch/phase17.1d-qa/e2e-results/regular-9.json) |
| Retired CLIENT/ADMIN assumptions and friendly sanitizer | `test/tasks-phase6-3-5.e2e-spec.ts` | 2 | The retired CLIENT request returns 401. An OWN-scope assertion expects an internal detail that the friendly error envelope omits. | [Original](../scratch/phase17.1d-qa/e2e-results/recheck/base-tasks-6-3-5.json) · [Candidate](../scratch/phase17.1d-qa/e2e-results/regular-9.json) |
| Friendly error sanitizer assertions | `test/attendance-phase6-2-4.e2e-spec.ts` | 1 | Authorization still rejects with 403. The old assertion expects the internal attendance.resolve_incident identifier in the public error. | [Original](../scratch/phase17.1d-qa/e2e-results/recheck/base-attendance-6-2-4.json) · [Candidate](../scratch/phase17.1d-qa/e2e-results/regular-1.json) |
| Settings expectations | `test/settings.e2e-spec.ts` | 3 | Existing profile revision, tax publication fixture state, and test encryption-key configuration differ from fixture assumptions. | [Original](../scratch/phase17.1d-qa/e2e-results/recheck/base-settings.json) · [Candidate](../scratch/phase17.1d-qa/e2e-results/special-settings.json) |
| Numbering expectations | `test/document-settings.e2e-spec.ts` | 4 | Policy inventory length, explicit numbering configuration, stale-update code, and default preview format differ from historical assertions. | [Original](../scratch/phase17.1d-qa/e2e-results/recheck/base-document-settings.json) · [Candidate](../scratch/phase17.1d-qa/e2e-results/special-document-settings.json) |
| Foreign-key fixture cleanup | `test/attendance-phase6-2-8.e2e-spec.ts` | 19 | AttendanceSession fixture teardown/setup hits a foreign-key constraint before assertions can establish concurrency behavior. | [Original](../scratch/phase17.1d-qa/e2e-results/recheck/base-attendance-6-2-8.json) · [Candidate](../scratch/phase17.1d-qa/e2e-results/regular-2.json) |
| Browser selectors | `test/phase86-browser.e2e-spec.ts` | 1 | Scoped catalog Lead form wait times out on both original and candidate. The browser investigation stays outside this backend promotion. | [Original](../scratch/phase17.1d-qa/e2e-results/browser-recheck/base-phase86-browser.json) · [Candidate](../scratch/phase17.1d-qa/e2e-results/browser-recheck/cand-phase86-browser.json) |
| Browser selectors | `test/phase9c-accounts-browser.e2e-spec.ts` | 1 | Responsive employee/client/Settings flow retains one selector or navigation wait timeout after the isolated retry. | QA verdict · [Candidate](../scratch/phase17.1d-qa/e2e-results/browser-recheck/cand-phase9c-accounts-browser.json) |

## Runner memory and isolation

The independent E2E run hit memory or worker limits in larger batches. Fresh database rechecks and smaller batches distinguished runner failures from repeatable test findings. The 76 count represents the accepted historical cases. The [nonbrowser batches](../scratch/phase17.1d-qa/e2e-results/nonbrowser-summary.json), [browser batches](../scratch/phase17.1d-qa/e2e-results/browser-summary.json), [isolated rechecks](../scratch/phase17.1d-qa/e2e-results/recheck/recheck-summary.json) and [browser rechecks](../scratch/phase17.1d-qa/e2e-results/browser-recheck/browser-finish-summary.json) preserve the run history.

## Case-level index

### `test/demo-data-smoke.e2e-spec.ts`

- Demo Data & Role-Based API Access Smoke Tests (e2e) Super Admin (SA001) Access should retrieve own profile with SUPER_ADMIN privileges via /api/auth/me
- Demo Data & Role-Based API Access Smoke Tests (e2e) Super Admin (SA001) Access should retrieve all active users across all types and departments via /api/users
- Demo Data & Role-Based API Access Smoke Tests (e2e) Super Admin (SA001) Access should list all tasks across the company via /api/tasks
- Demo Data & Role-Based API Access Smoke Tests (e2e) Super Admin (SA001) Access should list all system roles via /api/roles
- Demo Data & Role-Based API Access Smoke Tests (e2e) Admin (A001 - Vikram Singhal) Access should retrieve profile with ADMIN role via /api/auth/me
- Demo Data & Role-Based API Access Smoke Tests (e2e) Admin (A001 - Vikram Singhal) Access should retrieve users list via /api/users
- Demo Data & Role-Based API Access Smoke Tests (e2e) Project Manager (EMP027 - Rajesh Sharma) Access should retrieve profile with PROJECT_MANAGER role via /api/auth/me
- Demo Data & Role-Based API Access Smoke Tests (e2e) Project Manager (EMP027 - Rajesh Sharma) Access should view tasks via /api/tasks
- Demo Data & Role-Based API Access Smoke Tests (e2e) Project Manager (EMP027 - Rajesh Sharma) Access should view attendance history via /api/attendance/history
- Demo Data & Role-Based API Access Smoke Tests (e2e) Developer (EMP030 - Karthik Raman) Access should retrieve profile with DEVELOPER role via /api/auth/me
- Demo Data & Role-Based API Access Smoke Tests (e2e) Developer (EMP030 - Karthik Raman) Access should see the fixture task’s active running timer via /api/tasks/timer/active
- Demo Data & Role-Based API Access Smoke Tests (e2e) Developer (EMP030 - Karthik Raman) Access should view assigned tasks via /api/tasks/my-tasks
- Demo Data & Role-Based API Access Smoke Tests (e2e) Developer (EMP030 - Karthik Raman) Access should be FORBIDDEN (403) from creating users via /api/users
- Demo Data & Role-Based API Access Smoke Tests (e2e) HR Role (EMP037 - Sunita Rao) Access should retrieve profile with HR role via /api/auth/me
- Demo Data & Role-Based API Access Smoke Tests (e2e) HR Role (EMP037 - Sunita Rao) Access should view employee directory via /api/users
- Demo Data & Role-Based API Access Smoke Tests (e2e) HR Role (EMP037 - Sunita Rao) Access should view attendance history via /api/attendance/history
- Demo Data & Role-Based API Access Smoke Tests (e2e) HR Role (EMP037 - Sunita Rao) Access should be FORBIDDEN (403) from creating system roles via /api/roles
- Demo Data & Role-Based API Access Smoke Tests (e2e) Sales Role (EMP040 - Amit Deshmukh) Access should retrieve profile with SALES role via /api/auth/me
- Demo Data & Role-Based API Access Smoke Tests (e2e) Sales Role (EMP040 - Amit Deshmukh) Access should be FORBIDDEN (403) from creating users via /api/users
- Demo Data & Role-Based API Access Smoke Tests (e2e) Sales Role (EMP040 - Amit Deshmukh) Access should be FORBIDDEN (403) from creating system roles via /api/roles
- Demo Data & Role-Based API Access Smoke Tests (e2e) Accounts Role (EMP043 - Kavita Menon) Access should retrieve profile with ACCOUNTS role via /api/auth/me
- Demo Data & Role-Based API Access Smoke Tests (e2e) Accounts Role (EMP043 - Kavita Menon) Access should be FORBIDDEN (403) from deleting roles via /api/roles
- Demo Data & Role-Based API Access Smoke Tests (e2e) Support Role (EMP046 - Arjun Pillai) Access should retrieve profile with SUPPORT role via /api/auth/me
- Demo Data & Role-Based API Access Smoke Tests (e2e) Support Role (EMP046 - Arjun Pillai) Access should view attendance records via /api/attendance/today
- Demo Data & Role-Based API Access Smoke Tests (e2e) Support Role (EMP046 - Arjun Pillai) Access should be FORBIDDEN (403) from creating users via /api/users
- Demo Data & Role-Based API Access Smoke Tests (e2e) Employee Self-Service Access (EMP033 - Priya Sundaram) should retrieve today’s attendance status and shift snapshot via /api/attendance/today
- Demo Data & Role-Based API Access Smoke Tests (e2e) Employee Self-Service Access (EMP033 - Priya Sundaram) should check active timer status via /api/tasks/timer/active
- Demo Data & Role-Based API Access Smoke Tests (e2e) Employee Self-Service Access (EMP033 - Priya Sundaram) should view personal assigned tasks via /api/tasks/my-tasks
- Demo Data & Role-Based API Access Smoke Tests (e2e) Department-Level Data Isolation should see development department tasks when querying /api/tasks
- Demo Data & Role-Based API Access Smoke Tests (e2e) Client (CLI001 - Alok Verma) Access & Isolation should retrieve own profile via /api/auth/me with CLIENT user type and 0 internal roles
- Demo Data & Role-Based API Access Smoke Tests (e2e) Client (CLI001 - Alok Verma) Access & Isolation should be FORBIDDEN (403) from listing internal CRM users via /api/users
- Demo Data & Role-Based API Access Smoke Tests (e2e) Client (CLI001 - Alok Verma) Access & Isolation should be FORBIDDEN (403) from accessing internal tasks list via /api/tasks
- Demo Data & Role-Based API Access Smoke Tests (e2e) Client (CLI001 - Alok Verma) Access & Isolation should be FORBIDDEN (403) from accessing system roles via /api/roles
- Demo Data & Role-Based API Access Smoke Tests (e2e) Client (CLI001 - Alok Verma) Access & Isolation should be FORBIDDEN (403) from accessing employee attendance via /api/attendance/today
- Demo Data & Role-Based API Access Smoke Tests (e2e) Inactive Test User Block (EMP001) should reject access (401 Unauthorized) for inactive user

### `test/attendance-phase6-2-7.e2e-spec.ts`

- Phase 6.2.7: EOD Reconciliation & Anomaly Quarantine (e2e) 1. EOD Reconciliation Core & Cutoff Enforcement 1.2 Before-cutoff trigger rejection throws 400 Bad Request when grace period has not elapsed

### `test/phase13-coverage.e2e-spec.ts`

- Phase 13 Extended Coverage: Debit Notes, XLSX, PDF Retry/Email, Scopes & Restrictions (e2e) handles Debit Note issuance, payment allocation, project report attribution & XLSX recon upload

### `test/phase13-qa-regressions.e2e-spec.ts`

- Phase 13 QA Confirmed Defects Regression Suite (e2e) fixes #2 & #3: 0.05 advance 5x0.01 slices, time-of-supply rate, INVOICE_PAYMENT reject, and Credit Note vs Refund Voucher guard
- Phase 13 QA Confirmed Defects Regression Suite (e2e) fixes #4 & #9: historical cutoffs, pre/post-clearance cheque bounce & allocation idempotency replay/conflict

### `test/deal-conversion.e2e-spec.ts`

- Atomic Lead conversion and legacy reconciliation serializes concurrent new Client conversions with no orphan Client or login

### `test/tasks-phase6-3-2.e2e-spec.ts`

- Phase 6.3.2: Task Management & Assignment (e2e & MySQL Concurrency) 1. Task Creation & Atomic Task Code Generation should reject task creation by CLIENT users
- Phase 6.3.2: Task Management & Assignment (e2e & MySQL Concurrency) 9. tasks.view_own Permission Access Consistency employee with only tasks.view_own CAN access their own task via GET /api/tasks/:id
- Phase 6.3.2: Task Management & Assignment (e2e & MySQL Concurrency) 9. tasks.view_own Permission Access Consistency employee with only tasks.view_own CANNOT access another user’s task via GET /api/tasks/:id

### `test/tasks-phase6-3-4.e2e-spec.ts`

- Phase 6.3.4: Task Workflow & Collaboration (e2e & MySQL Integration) 6. Task Comments & Collaboration Scenario 26: Client account blocked from internal comments
- Phase 6.3.4: Task Workflow & Collaboration (e2e & MySQL Integration) 8. Security Scopes & Cross-Department Isolation Scenario 33: Client user cannot submit reviews, post comments, or view internal attachments (403 Forbidden)

### `test/tasks-phase6-3-5.e2e-spec.ts`

- Phase 6.3.5: Employee Task Dashboard & Reports (e2e & MySQL Integration) 4. Client Account Isolation Scenario 8: CLIENT users are rejected with 403 Forbidden across all dashboards and reports
- Phase 6.3.5: Employee Task Dashboard & Reports (e2e & MySQL Integration) 6. Working Hours Report (GET /api/tasks/reports/working-hours) Scenario 12: Employee with OWN scope is forbidden from querying another employee’s hours (403 Forbidden)

### `test/attendance-phase6-2-4.e2e-spec.ts`

- Phase 6.2.4: Deterministic Attendance Interval Calculation Engine (e2e) 4. Attendance Status, Reconciliation & Snapshots 4.6 should reject reconciliation finalization by ordinary shift manager lacking attendance.resolve_incident (403 Forbidden)

### `test/settings.e2e-spec.ts`

- Phase 9.1 Settings against isolated MySQL initializes once, rejects a stale update, and separates profile and shell fields
- Phase 9.1 Settings against isolated MySQL publishes only one concurrent overlapping version and reconciles exact component totals
- Phase 9.1 Settings against isolated MySQL encrypts bank secrets and keeps default replacement consistent

### `test/document-settings.e2e-spec.ts`

- Phase 9.2 document configuration on isolated MySQL shows six sample policies, validates settings and never consumes a number in preview
- Phase 9.2 document configuration on isolated MySQL allocates unique numbers concurrently with an exact Kolkata rollover and idempotent retries
- Phase 9.2 document configuration on isolated MySQL preserves issued numbers, reserves historical prefixes across types and supports a continuous policy
- Phase 9.2 document configuration on isolated MySQL uses configured defaults and overrides while keeping preview banking masked and writes auditable

### `test/attendance-phase6-2-8.e2e-spec.ts`

- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 1: Two simultaneous check-ins for one employee (exactly one 201, one 409; single active session in DB)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 2: Two simultaneous check-outs for one active session (exactly one 200, one 400; duration counted once)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 3: Two simultaneous break starts (exactly one 201, one 409; single active break in DB)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 4: Two simultaneous break endings (exactly one 200, one 400; paid/unpaid allocated once)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 5: Check-out versus break start (ACID serialization prevents orphan breaks or checkout during active break)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 6: Correction approval versus check-out (Level 3/4/7/8 locks serialize without deadlocks)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 7: Correction approval versus reconciliation (Level 3 locks serialize safely without deadlocks)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 8: Overtime approval versus reconciliation (Level 3 -> 5 locks serialize; overtime duration credited)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 9: Concurrent overtime requests exceeding the daily limit (Level 5 lock: exactly one 201, one 400)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 10: Concurrent reconciliation runs for the same date and department (serialize cleanly without deadlocks)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 11: Concurrent anomaly resolution attempts (Level 3 lock: exactly one succeeds, second gets 400)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 1: Real MySQL Concurrency Verification (12 Mandated Scenarios) Scenario 12: Recalculation versus correction approval (Level 3/4/5/7/8 locks serialize without deadlocks)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 2: Subsystem-Wide API Integration & Security Verification 2.1 Shift Management: Rejects overlapping shift assignments with 409 Conflict
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 2: Subsystem-Wide API Integration & Security Verification 2.2 Today Attendance & History: Employee can query own, but rejected from querying other without permission
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 2: Subsystem-Wide API Integration & Security Verification 2.3 Anti-Self-Approval: Manager cannot approve their own overtime request (403 Forbidden)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 2: Subsystem-Wide API Integration & Security Verification 2.4 Anti-Self-Approval: Manager cannot approve their own WFH request (403 Forbidden)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 2: Subsystem-Wide API Integration & Security Verification 2.5 Anti-Self-Resolution: Actor cannot resolve their own attendance anomaly (403 Forbidden)
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 2: Subsystem-Wide API Integration & Security Verification 2.6 Immutability of Raw Telemetry: Recalculation and reconciliation never mutate raw punch timestamps
- Phase 6.2.8: Comprehensive Integration & MySQL Concurrency Testing (e2e) Part 2: Subsystem-Wide API Integration & Security Verification 2.7 Force Reconciliation: Bypasses cutoff with permission and reason, logs audit record

### `test/phase86-browser.e2e-spec.ts`

- Phase 8.6 browser with actual isolated API loads scoped catalog options and creates a classified Lead through the existing web form

### `test/phase9c-accounts-browser.e2e-spec.ts`

- Phase 9C isolated web application creates an employee and preserves client and Settings pages at responsive widths

Deferring this inventory preserves the existing tests and assertions. Browser and frontend changes, fixture corrections, and runner configuration changes require their own approval.
