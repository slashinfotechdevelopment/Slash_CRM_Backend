# Phase 17.1C checkpoint progress

## Checkpoint 1 · Original baseline and permanent guardrails

- Candidate: `scratch/phase17.1c/candidate`
- Runnable baseline: `scratch/phase17.1c/baseline`
- Evidence and recovery manifest: `scratch/phase17.1c/evidence`
- Verified recovery commit: `5143f5849a19eb0fae3a6a6c5899f07f2de03e24`
- Recovery source manifest: `7f88e08a81adf55acd879babf26b47a0dea5c3e048c1cdb9c8556477be927359` (SHA-256)
- Dependency snapshot is isolated from normal development. The source and candidate MySQL connection settings are intentionally absent.

Measured baseline: 955 maintained files, 26 features, 35 modules, 67 controllers, 80 service-named classes, one repository-named class and 41 repository files. There are 20 oversized files, 107 typed-this functions and bindings, 12 forwarding candidates, 264 explicit any nodes, three emitted file cycles and zero Nest module cycles. The installed guard checks found 304 naming and 26 primary-class alignment violations under their documented conventions. Metadata captured 726 operations and 88 overlap pairs. The production build and 389 unit tests passed. Full TypeScript found 19 historical diagnostics, and lint found 78 warnings. The development database was read only and matched its recorded invariant counts. The API and web ports had no listeners when checked.

Implemented proposed architecture rules, six repository skills, parser-based counting and progressive enforcement, and reproducible metadata extraction. No application source changes at this checkpoint.

Next action: Checkpoint 2 Pass A, separate Task and Leave transport by business job while preserving relative precedence. Keep protected Pass A-only modules for the final structural group. Defer full E2E, concurrency, frontend and financial regression to Antigravity. No isolated database URL was present during baseline checks.

## Checkpoint 2 · Task and Leave transport · Pass A

Split the two oversized controllers by existing transport responsibility and centralized their route and permission constants. The affected 73 operations and five overlaps matched the baseline metadata. Task attachment interceptor argument expressions matched directly. All 25 affected unit suites passed with 200 tests. The full typecheck retained 19 baseline diagnostics, targeted lint had zero warnings, and architecture enforcement reported no increased debt and 18 overages.

Next action: extract attendance time workflow services and leave existing calculation and lock ownership intact.

## Checkpoint 2 · Attendance time and shift responsibilities · Pass A

Moved seven operations from typed-this functions into constructor-injected services and separated shift definition, assignment and query ownership. The original shift projections are shared pure functions. The 44 Attendance routes and both affected precedence pairs matched. Existing affected suites passed 119 tests. Nest compiled all provider wiring with lifecycle disabled and an unreachable database target. No architecture violations increased. The full typecheck retained its original 19 diagnostics after normalizing a TypeScript union-order difference. There are 17 backend overages.

Next action: move Leave workflows to directly injected job services while preserving its unit spies and the activity ledger.

## Checkpoint 2 · Leave job services · Pass A

Replaced 28 typed-this bindings with nine constructor-injected Leave responsibilities. Preserved the existing review eligibility check as a shared pure function and updated only the dependent Notification import. Existing Leave spies now point to the actual workday service. All 36 affected tests passed. The 26 Leave routes and their overlap pair matched, the 19 baseline diagnostics remained unchanged and architecture enforcement reported no increased debt.

Next action: separate Task reports and sever task source cycles by moving the existing shared values to their owning layers.

## Checkpoint 2 · Task reports and import ownership · Pass A

Separated six report and dashboard jobs and preserved the shared completion calculation. Moved calendar parsing, the stale-assignee error and attachment constants out of their consuming service files, removing the two Task runtime cycles. Existing affected suites passed 240 tests. All 47 Task routes and four overlap pairs matched, targeted lint added no warnings, 19 historical diagnostics remained and the overage count fell to 16.

Next action: separate role delegation, permission writes, role lifecycle and department queries under their existing access boundaries.

## Checkpoint 2 · Role and department responsibilities · Pass A

Separate role delegation, queries, lifecycle, and permission writes. Direct consumers use the delegation token. Department queries and writes use the same pure projections. Existing role cases remain in two focused suites. All 107 affected tests passed. The 31 affected API routes and two overlap pairs matched. Architecture enforcement reported no increase, with 13 overages remaining. The 19 baseline TypeScript diagnostics are stable.

Next action: separate Attendance approvals and scoped reads, and move the existing pure calculation without changing lock or write ownership.

## Checkpoint 2 · Attendance calculation, overtime and WFH · Pass A

Separated request, review and query responsibilities in Overtime and WFH. Moved the existing attendance computation and break allocation behind pure function boundaries, leaving transactions and lock ordering with the same service. Preserved historical snapshot and grace logic. The 44 operations and two overlap pairs matched. The 42 affected tests passed, the typecheck retained 19 historical diagnostics, and there are 10 overages.

Next action: split timer starts, finishes, access and scoped reads while preserving user locking and auto-pause.

## Checkpoint 2 · Task timer responsibilities · Pass A

Separated start/resume, pause/stop, status, scoped query and access ownership. Continued to use the existing auto-pause transaction. Timer tests follow the original start, stop and status cases through a shared fixture. All 157 affected tests passed, the 47 Task operations and four overlap pairs matched and the typecheck retained only the 19 historical diagnostics. Eight overages remain.

Next action: separate workforce date and break utilities and shared Media format and archive validation.

## Checkpoint 2 · Workforce and Media utilities · Pass A

Separated calendar, display, break policy and interval utilities. Kept Media validation checks and limits intact while separating format, archive and file checks. All 18 existing scanner assertions were retained in two suites with independent temporary directories. The 189 affected tests passed and TypeScript retained 19 historical issues. The production build passed, and compiled metadata matched 263 affected operations and 67 affected overlap pairs. The source-only transpile mode reports different enum decorator metadata on some unchanged Catalog routes; compiled metadata resolves that difference. Five files exceed 300 code lines.

Next action: finish Task workflow and Media responsibilities, then address Attendance correction and reconciliation.

## Checkpoint 2 · Task workflow and Media services · Pass A

Replaced 22 bound Task workflow functions with access, review, decision, comment, attachment and terminal-state services. Separated upload, protected download/preview and Media lifecycle with scanner, compensation and storage semantics unchanged. Existing Task workflow cases remain in three focused suites. All 166 affected tests passed. The affected 175 API routes and 65 overlap pairs matched using the same metadata emission mode. Full typecheck retained 19 baseline diagnostics. Three files exceed 300 lines.

Next action: extract Attendance correction evidence/session persistence and its reconciliation record writer while preserving the caller transaction, then reorganize the existing schema and overtime tests.

## Checkpoint 2 · Correction and reconciliation · Pass A

Separated Attendance correction intake, queries, review and caller-owned session persistence. Extracted per-record reconciliation and calculation outcome handling while retaining the original transaction, retry and lock ordering at each call site. Reorganized the 16 existing Stage 6.1 cases without executing E2E. The schema cases now inspect the verified connected database. The 44 Attendance routes and two overlaps matched and all 42 affected unit tests passed. Full typecheck retained 19 historical diagnostics. No file exceeds the 300-code-line cap. The new measured maximum is 290.

Next action: remove the 14 Task record bindings and validate access, creation and workflow integration.

## Checkpoint 2 · Task record ownership · Pass A

Replaced 14 Task record bindings with explicit access, creation, read, write, assignment and tag services. Existing consumers use the service that owns each operation. All 145 affected tests passed, 178 operations and eight overlap pairs matched, and the typecheck retained 19 historical diagnostics. No maintained file exceeds 300 lines.

## Checkpoint 2 · Shared Task access and typed actor bindings · Pass B

Task record, workflow and timer queries now share actor scope construction and the identical direct-DENY-before-role permission lookup. The workflow and timer retain their distinct access checks. Task and Attendance controllers use the current actor payload contract. All 191 affected tests passed and the complete Nest provider graph compiled. The production build passed. Compiled API metadata matched all 726 operations and 88 overlap pairs. The typecheck retained 19 baseline diagnostics and architecture introduced no new findings.

Next action is to replace Auth, Users and Admin Dashboard typed-this bindings and resolve the remaining emitted Insights cycle.

## Checkpoint 3 · Auth, Admin Dashboard and Insights · Pass A

Separated authentication initiation, session lifecycle and profile queries. Replaced eight Admin Dashboard bindings with four query services. Moved shared Insight workforce predicates into a caller-owned scope repository, removing the final detected emitted runtime cycle. The 302 affected tests passed, the Nest provider graph compiled and 264 operations and 15 overlap pairs matched. Typecheck retained only the 19 historical diagnostics.

## Checkpoint 3 · User workflows · Pass A

Separated account creation, reads, updates, lifecycle, scope, role and department assignment, permission assignment and permission queries. The protected-admin persistence guard retains its caller transaction. The final 18 typed-this functions were removed. The 242 affected tests passed, the Nest provider graph compiled, and 120 API operations and nine overlaps matched. Typecheck retained only 19 historical diagnostics.

## Checkpoint 3 · Document and Settings controller workflows · Pass A

Moved the seven identified business workflows into injectable services. Transport decorators, status handling, locks, scopes, audit, numbering preview and upload compensation retain their original execution order. The 20 affected tests passed, the provider graph compiled, and 178 affected operations and seven overlaps matched. A moved inline transaction type import was corrected and verification retained only 19 baseline diagnostics.

## Checkpoint 3 · Leads dependencies and Auth/Users request contracts · Pass B

Removed four Leads read forwards and five pipeline selection, metrics, assignment and CSV forwards. Callers use the existing owning services and preserve the Lead write actor adapter and transaction rules. Typed the authenticated request and user-scope Prisma inputs. The 276 affected tests passed, including retained negative retired account cases. The provider graph compiled and 149 operations and ten overlap pairs matched. The TypeScript no-emit run passed with zero diagnostics. Guarded E2E fixture type changes were compiled only.

## Checkpoint 3 · Feature filenames, layers and route constants · Pass A

Aligned 179 source files and primary-class names by responsibility, rewired consumers and introduced feature route and permission constants for 52 controllers and route classes. The Commercial Documents module name changed with its filename and is attributed consistently in the API comparator. Fixed generated Prisma paths and import preamble byte markers after the initial move. All 383 affected tests passed, typecheck passed with zero diagnostics, the Nest graph compiled, and all 726 operations and 88 overlaps matched. Only the six protected features retain naming and class-alignment work.

## Checkpoint 3 · Historical lint · Pass B

Cleared historical lint findings outside the protected financial sources. Removed unused imports and bindings while retaining awaited fixture and business calls. The guarded shift fixture now passes its newly created identity to its existing teardown. The 336 affected unit cases passed, 390 API operations and 72 overlaps matched, and the corrected typecheck passed. Four Billing warnings remain under the structural-only restriction.

## Checkpoint 3 · Typed Prisma filters and uploads · Pass B

Typed Attendance history, reconciliation and review filters against their existing Prisma queries, added the shared Task upload contract and tightened User read and update types. The 236 affected tests passed, 107 API operations and eight overlap pairs matched, and TypeScript and targeted lint were clean.

## Checkpoint 3 · Protected modules · Pass A

Completed responsibility-based moves and class names for 106 Billing, Payments, Deals, Clients, Notifications and Support files. Extracted route constants for 11 protected controllers and preserved transactional, financial, access and integration behavior. The 153 affected unit tests passed. Billing and Notifications have no colocated unit suites; the shared affected tests and guarded E2E coverage remain available. The Nest graph and production build passed after aligning two historic logger categories, all 726 operations and 88 overlaps matched, and no TypeScript diagnostics or architecture findings remain. Four historical Billing warnings were retained under Pass A.

## Checkpoint 4 · Strict enforcement and documentation

Added a README for each of the 26 features and documented the public root handlers in the architecture reference. The architecture gate now fails on remaining debt by default, and checks for inline route permissions and persistence in controllers. The strict gate has zero findings, the maximum is 293 code lines, and all five gate self-tests passed.

The guarded comparison confirmed 130 protected source files have equivalent syntax after normalizing import, route and class-name moves. Read-only checks matched development invariants, and all 1,265 original and baseline files and 39 candidate migration files matched their recorded hashes. Final verification is the gate for sealing.

## Final handoff · Implementation verified

Production build, strict architecture and full TypeScript passed. All 389 existing unit cases passed across 60 suites. The compiled API comparison matched all 726 operations and 88 overlap pairs. Four protected Billing warnings remain recorded. No candidate architecture finding remains. The verified source and exact artifact digests accompany the Antigravity handoff.

RESTRUCTURED AND COMPILED — INDEPENDENT QA PENDING. Phase 17.1 remains open.

## Phase 17.4 development closure

**PHASE 17.4 CLOSED — INFRASTRUCTURE AND RELIABILITY DEVELOPMENT DEPLOYED WITH DOCUMENTED PRODUCTION LIMITATIONS.**

Backend d94ad03a384973ed3dc3e5766b7bacad95ef9cfe and frontend baseline 9d741178e656a8a9dd055dc560c57ace486fecbc are the verified development release. [Development closure](phase17-infrastructure-development-closure.md) · [Phase 17.5 acceptance requirements](phase17.5-remaining-acceptance.md)

## Phase 17.5 final development acceptance

The Phase 17.5 candidate is isolated under `D:/Slash-Projects/Slash_CRM_Workspaces/Phase17.5/`. It derives from approved backend `d94ad03a384973ed3dc3e5766b7bacad95ef9cfe` and frontend `9d741178e656a8a9dd055dc560c57ace486fecbc`. The original release and working trees were preserved.

- Dashboard scope and filter validation reuse the existing transaction. Authorized notification rollups and report pages use grouped reads with the existing keyset scan for diverse sources.
- The before-and-after receipt uses the same populated isolated schema and filters. The release retains the ordered 727-operation API, 88 overlap pairs, and the guarded development and optional activation settings.
- The protected workspace contains the candidate seals, exact source changes, capacity measurements, integrated cases, production-readiness classifications and Antigravity handoff.
- Independent Final QA is the next gate. Live production promotion remains subject to the target Linux evidence and separate operator approval.

## Phase 17.5 user-facing language and presentation

The acceptance candidates were reopened under the protected Phase 17.5 UI acceptance workspace. This pass covers permission descriptions, business-readable navigation and workflow labels, scoped record selection, activity details, exports and safe error messages. The restricted Sales retest used a disposable schema and 30 requests per version after warm-up. Every response matched, SQL statements remained at 106 before and 77 after, and the earlier median increase did not reproduce.

The UI acceptance record, coverage inventory, rendered evidence and sealed manifests accompany independent final QA. The original Phase 17.5 custody, recovery and infrastructure evidence remains applicable.

## Phase 17.5 consolidated functional corrections

The isolated consolidated candidate starts from the verified UI acceptance seal. The Team Attendance dialog reads the effective assignment?s nested shift definition and the selected authorized employee row. Dashboard options now follow the visible calculations and own-record behavior of My Work. Team employee discovery respects the selected department and the existing source scopes. A scoped empty calculation has its own presentation.

The consolidation receipt records the focused guarded fixtures, rendered flows, custody and production limitations. The post-closure maintenance plan belongs to the window following independent acceptance and controlled development promotion.

## Final controlled development promotion

Independent QA and the operator approved the final consolidated candidates. The normal Stable backend and frontend passed live smoke. See the [final development closure](phase17-final-development-closure.md) for exact candidate hashes, the four-component maintenance diff, fresh recovery, and preservation.

## Final development Git checkpoint

The operator accepted the account recovery, shared confirmation safety, cross-module corrections, and final Lead conversion and commercial selector verification. The backend candidate is the independently verified backend checkout on hari-dev. The frontend has its own checkout and commit.

Build, lint, strict architecture, focused tests, API metadata comparison and the guarded business verification passed. The isolated checks covered the accepted workflows, including concurrent Lead conversion, confirmation cancellation and the fresh business lifecycle through invoicing, payment and reporting. Normal database and Media preservation was verified separately.

Publish each reviewed candidate to its own origin/hari-dev branch. The external closure report records the synchronized commit IDs. Keep private verification artifacts and synthetic records in the separate audit workspace.
