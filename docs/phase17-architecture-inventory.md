# Slash CRM Phase 17.1B architecture inventory and restructuring proposal

**7 December 2026 · Revised planning deliverable for operator approval**

Phase 16 remains closed with development deployed. Preserve the accepted historical shift-grace limitation and the deferred production capacity work. The Phase 17.1B correction governs naming and file-size checks wherever they differ from the prior Phase 17 instructions. The application and database observations date to the Phase 17.1A read-only checks on 5 December. The code counts reflect the current backend and web worktrees. [Phase 17 contract](phase17-production-readiness-contract.md) · [Phase 16 closure](phase16-development-closure.md) · [Roadmap](active-roadmap.md)

[Baseline and counts](#1-verified-development-baseline) · [Oversized files](#4-backend-files-over-300-code-lines) · [Module plan](#5-target-architecture-and-module-by-module-plan) · [Diagnostics](#7-historical-typescript-and-test-corrections) · [Regression gates](#8-api-and-business-compatibility-gates) · [Implementation checkpoints](#10-implementation-checkpoints-risks-and-rollback) · [Module and file manifest](#appendix-a--module-registrations-and-file-inventory) · [API routes](#appendix-d--exact-api-operation-inventory) · [Response types](#appendix-e--controller-return-type-inventory) · [Naming and placement audit](#appendix-f--naming-placement-and-binding-audit)

## 1. Verified development baseline

| Check | Observed on 5 December 2026 |
|---|---|
| Backend and web | HTTP 200 on backend port 5000 at `/api`, `/api/health` and `/api/docs-json`, and web port 5173 at `/`. |
| Runtime and build dependencies | MySQL 8.0.46, Node.js 26.13.0, NestJS 12.3.2, Prisma 7.10.1, backend TypeScript 6.0.3. Installed web dependencies include React 18.3.1, Vite 5.4.21 and TypeScript 5.9.3. Web documentation still says React 19 and 177 APIs. |
| Migration ledger | 39 successful, one historical rolled-back attempt for `20261110120000_add_lead_management_module`, zero failed, zero pending, zero missing local SQL for successful migrations. Each successful checksum matched local SQL as stored or after line-ending normalization. |
| Database | 197 business tables, 198 including the migration ledger, 309 permission definitions, 497 role grants, zero direct grants, one active protected `SUPER_ADMIN` and four active Media records. |
| Operational state | Zero numbering policies or issued numbers, two notification events and zero deliveries, zero dashboard layout or preference rows, and zero role grants for the three Insights definitions. Notification processing, external email and retention flags are disabled. Stored live payment, simulator and Project commencement gate flags are disabled. |
| Backend production build input | `tsc -p tsconfig.build.json --noEmit --incremental false` passed. The compiler emitted 2,472 JS, declaration and map outputs in memory with zero diagnostics. The retained Phase 16 evidence records a successful standard Nest production build and Prisma generation. |
| Backend full typecheck and lint | `tsc --noEmit --incremental false` reproduced all 19 historical diagnostics at the Phase 16 locations. Oxlint exited 0 with 78 warnings and zero errors. |
| Tests | All 54 co-located backend Jest suites passed, 389 tests, with database and SMTP directed to unused loopback endpoints and no development environment injection. The session had no configured guarded E2E target. Database, browser E2E and concurrency suites were inventoried and their historical evidence reviewed. Fresh execution of the write-capable suites requires a separately prepared isolated database. |
| Web verification | Typecheck and ESLint passed. Vite production bundling with the checked-in configuration values and `write: false` produced 156 outputs in memory. API error mapping passed all 17 Node tests. |
| Development working trees | Backend started with 91 modified, 15 deleted and 377 untracked status entries, web with 50 modified, 94 deleted and 73 untracked. The inventory includes current untracked maintained files. |

Database counts used a consistent read-only transaction against the documented local development schema. No OTP, authenticated smoke write, file download, job activation or public-link action was needed. Phase 16 provides the last verified authenticated and browser smoke, including nine sections, 137 widgets, 50 centralized reports, exports and both protected and employee actors. The current reachability check establishes service availability. [Phase 16 verification](phase16-development-closure.md)

## 2. Inventory scope and exact counts

The backend inventory covers hand-maintained TypeScript, JavaScript and PowerShell under `src/`, `test/`, `scripts/`, `ops/` and `prisma/` and root executable TypeScript tooling. It includes test fixtures, harnesses and setup files. `test/jest-e2e.json` and `test/e2e/reference-data.json` are listed as test configuration and fixture data. Prisma schema and historical SQL are managed through the migration workflow. Generated Prisma, compiled output, caches, scratch releases and evidence, backups, storage, dependencies, lockfiles and declarative tool metadata are outside the maintained code denominator. One PNG in the web tree is a binary asset. The appendices give the inventory by exact file, Nest module and endpoint. The corrected metric counts each line occupied by code once and excludes blank lines, comment-only lines and documentation blocks. TypeScript and PostCSS token/span checks and native PowerShell parser extents were used across 955 backend and 435 web files. The counter distinguishes actual comments from comment markers in literals, and skips comment-only JSX expressions. Before/after tables retain prior physical counts for comparison.

| Backend metric | Exact count and counting rule |
|---|---|
| Maintained code files | **955**, comprising 673 under `src/`, 266 under `test/` and 16 executable maintenance or configuration sources elsewhere. |
| Production application sources | **619**, the `src/` code files after excluding co-located specs. |
| Test code | **320** files, including 54 co-located specs and 266 under `test/`. **138 runnable suites** comprise 54 co-located unit specs and 84 E2E entry points. The other **182** under `test/` are fixtures, case registrars and support code. |
| Modules | **35** Nest `@Module` classes, all reachable from `AppModule`, grouped across **26** feature directories and shared infrastructure. |
| Controllers | **67** registered `@Controller` classes. The Users route inheritance chain is included under the registered controller. |
| Services | **80** production classes named `*Service`, 78 of which appear as bare class identifiers in Nest provider arrays. **217** distinct class identifiers in provider arrays resolve to source classes across all layers, including extensionless workflow classes. **86** files match `*.service.ts` or a `services/` directory. Provider factories and tokens are listed with their owning module. |
| Repositories | **41** production files named `*.repository.ts` or in `repositories/`. **1** class is named `*Repository`. Function implementations and inline Prisma accesses explain the difference between the layer and class counts. |
| DTOs | **192** classes across **120** DTO files, counted by `dto/` or `*.dto.ts`. This includes input and response models and derived classes. Runtime validation is a separate assessment. |
| Types | **209** top-level interface or type-alias declarations in production code. |
| Utilities | **11** production files with a `util(s)` or `helper(s)` suffix or in `utils/`. Pure helpers also occur in workflow and calculation files. |
| Constants | **43** exported top-level string, array or object literal declarations. **0** dedicated `constant(s)` files or directories under the naming convention. Permissions, registries and other fixed values are often co-located. |
| API | **726** distinct method/path pairs on **592** paths, generated by **690** distinct handlers. **315 GET**, **280 POST**, **82 PATCH**, **31 DELETE**, **18 PUT**. Source and live Swagger operation sets match exactly. |

Documentation located in `docs/` supplies cross-cutting decisions, detailed release evidence and the recovery sequence. None of the 26 feature directories has a root README. All 35 module registrations, including the core module splits, are recorded in Appendix A.

The maintenance surface has 16 executable files outside application and test source. The Windows launcher owns DPAPI initialization/start checks and inherited development configuration. Prisma tooling includes the seed entry, separated definitions and role-grant lists, five permission provisioners and two Phase 9C bundle/cutover programs. The scripts directory has two count verifiers and a privileged Super Admin bootstrap. Jest and Prisma root TypeScript configs complete the list. Keep administrative writes out of the architecture checks and preserve tooling intent during the line-limit rollout. [Windows launcher](../ops/Start-SlashDevelopment.ps1) · [Seed definitions](../prisma/seed-definitions.ts) · [Role-grant seed](../prisma/seed-role-grants.ts) · [Cutover tool](../prisma/phase9c-cutover.cjs) · [Guarded database target](../test/e2e/database.cjs)

## 3. Runtime architecture, dependencies and defects

### Request and persistence boundaries

- `AppModule` loads global config and a global `ThrottlerGuard` with a 100-request per minute default, with local route overrides. Bootstrap installs Helmet, credentialed origin reflection, the `/api` prefix, a global `ValidationPipe` with whitelist, rejection of extraneous properties, transformation and implicit conversion disabled, then the response interceptor and global exception filter. No application `NestMiddleware` registration was found. Swagger is mounted separately. [Bootstrap](../src/main.ts#L44) · [AppModule](../src/app.module.ts#L39)
- The success interceptor passes through existing envelopes and `StreamableFile`, otherwise supplies `success`, `message` and `data`. The exception filter is part of the wire contract. Per-handler `@Res`, binary streams, HEAD on GET, CORS OPTIONS and Swagger adapter resources require separate checks. [Success transform](../src/common/interceptors/transform.interceptor.ts) · [Exception filter](../src/common/filters/http-exception.filter.ts)
- `JwtAuthGuard` verifies the bearer token and live user/session eligibility, attaches a canonical user type to request context, and denies retired accounts. `PermissionsGuard` evaluates all/any handler metadata, active role definitions and direct overrides. Domain access providers then apply data scope and entity-specific policy. The protected Super Admin bypass and protection against losing the last active Super Admin must remain aligned with account lifecycle transactions. Client organizations and contacts remain business records. [JWT guard](../src/modules/auth/guards/jwt-auth.guard.ts#L18) · [Permissions guard](../src/common/guards/permissions.guard.ts#L17) · [Account architecture](architecture-and-auth.md)
- One shared Nest `PrismaService` initializes the database pool. Existing infrastructure carries different transaction contracts. `QuotationTransactions` uses a bounded retry and `ReadCommitted`, `SettingsStore` scopes access and locks the profile row for configuration writes, and `TaskTimerAutoPauseService` supports user-row-first locking and session logout. Preserve business locks, isolation, retry eligibility and audit placement when relocating queries. The Task auto-pause module, Project core, Training core and Commercial core are intentional reusable provider boundaries. [Shared Prisma](../src/database/prisma.service.ts) · [Quotation transactions](../src/modules/quotations/quotation-transactions.ts) · [Settings store](../src/modules/settings/settings-store.ts) · [Task auto-pause](../src/modules/tasks/services/task-timer-auto-pause.service.ts#L15)
- Two production lifecycle providers schedule periodic work with `setInterval`. `BillingSchedules` polls every 60 seconds using its policy and occurrence/recovery rules. `NotificationWorker` ticks every 30 seconds behind environment and policy gates and coordinates dispatch, reminders and retention. Attendance reconciliation is an explicitly invoked workflow with its own locks. The storage provider initializes directory trees and storage reconciliation handles stale artifacts. Job providers must remain singular with the same startup and shutdown hooks. [Billing scheduler](../src/modules/billing/billing-schedules.ts#L20) · [Notification worker](../src/modules/notifications/notification-worker.ts#L18) · [Storage reconciliation](../src/modules/tasks/storage/services/tasks-storage-reconciliation.service.ts)

### Dependency graph

There are **193** local Nest module import edges, **zero cyclic Nest module components** and **zero `forwardRef` uses** in maintained production. Cross-boundary source imports and re-exports number **1,416 statements across 256 directed boundary pairs**, with type imports included. The feature-level runtime graph contains one 18-feature component when all files are grouped by feature. This is a coupling signal. The emitted file graph has **three actual circular components**, while the all-import file graph has **ten**, including type-only or elided imports. Appendix A records the complete declared Nest edges and Appendix B includes boundary edges and source cycles.

| Confirmed emitted cycle | Consequence and proposed correction |
|---|---|
| Tasks lifecycle group with five files | Create, list, reassign and update import the service entry point for values such as calendar parsing or the stale-assignee exception. Move these to `utils/task-calendar-date.util.ts` and `types/task-assignment-conflict.types.ts`, then let the relevant injected providers own the workflows. [Tasks service](../src/modules/tasks/tasks.service.ts#L17) · [Reassignment](../src/modules/tasks/tasks-reassign-task.ts) |
| Task workflow and comment operations | The comment operation file imports a value from the service that binds it. Give comments an injected `TaskCommentService` with a narrowly owned policy or type from the workflow provider. Keep reviewer/author rules and edit evidence. [Workflow](../src/modules/tasks/tasks-workflow.service.ts) · [Comments](../src/modules/tasks/tasks-workflow-list-comments.ts) |
| Insights workforce availability and metrics | Move the shared scoped attendance result contract and query to `WorkforceAttendanceRepository`. Keep current historical availability and Business Day filtering; compare report and dashboard totals and ordering. [Availability](../src/modules/insights/repositories/workforce-availability.ts) · [Metrics](../src/modules/insights/repositories/workforce-metrics.ts) |

The grouped feature cycle arises from practical dependencies such as Auth → timer auto-pause and Tasks → Auth, Catalog and Settings → Task storage, and Projects/Training/Commercial/Billing/Payments importing each other's domain helpers. Preserve the core modules that already break Nest provider cycles. Move general input parsing and infrastructure reused from Settings or Quotations to suitable shared ownership only if caller semantics match. Keep Decimal calculations, pricing policy, official issuance and scoped record projections under their domain owners. Insights and Notifications are downstream consumers of source-domain APIs. Recheck the complete import graph and avoid introducing a feature dependency solely to share a type or constant.

### Confirmed findings and review candidates

| Finding | Evidence and disposition |
|---|---|
| Oversized code | **11 services**, **2 controllers**, **2 utilities** and **5 test files** exceed 300 code lines. Reports, timer, reconciliation, media and Roles mix distinct responsibilities. Section 4 traces each file to a target and verification. |
| Controllers owning business workflows and querying via a transaction client | **Seven confirmed controllers**, with zero direct injection of `PrismaService` or `PrismaClient` into registered controller classes. Quotation documents own preview and historical rendering, Proposal attachments and Project/Training documents own upload limits and persistence, Acceptance Evidence owns eligibility, counts and audit, Settings owns audit projection, and Document Settings builds a numbering preview and queries profile. Move transactions and business decisions to feature services and delegate scoped queries to repositories. The schema guard in the Document Settings file is a separately registered guard. [Quotation docs](../src/modules/quotations/controllers/quotation-documents.controller.ts#L30) · [Proposal attachments](../src/modules/proposals/controllers/proposal-attachments.controller.ts#L18) · [Project docs](../src/modules/projects/controllers/project-documents.controller.ts#L24) · [Training docs](../src/modules/training/controllers/training-documents.controller.ts#L23) · [Acceptance evidence](../src/modules/commercial-engagement/controllers/acceptance-evidence.controller.ts#L19) · [Settings](../src/modules/settings/controllers/settings.controller.ts#L127) · [Document Settings](../src/modules/settings/documents/controllers/document-settings.controller.ts#L61) |
| HTTP validation mixed with orchestration | Attendance correction rejection manually checks required notes, Leave balances checks the selected user, and public document routes mix request parsing with link operations. Relocate pure boundary validation after comparing existing error messages. Status, headers, content disposition and streaming are legitimate controller responsibilities. [Attendance correction](../src/modules/attendance/controllers/attendance-correction.controller.ts#L155) · [Leave balances](../src/modules/leave/leave.controller.ts#L388) · [Public documents](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L18) |
| Artificial `this` service splitting | **107** loose functions with a typed `this` and **107** matching instance-field assignments in **7** services. Leave 28, Tasks Workflow 22, Users 18, Tasks 14, Auth 10, legacy Admin Dashboard 8, Attendance 7. Replace indirect access to provider internals with injected collaborators and functions that take their actual inputs. Type-only imports avoid some runtime cycles while retaining design coupling. [Auth service](../src/modules/auth/auth.service.ts#L36) · [Tasks service](../src/modules/tasks/tasks.service.ts#L35) · [Leave service](../src/modules/leave/leave.service.ts) · [Binding register](#appendix-c--service-bindings-and-architecture-review-register) |
| Forwarding and naming | **12** plain service-method forwarding candidates with unchanged arguments, including **9** in Leads. Remove dead indirection once consumer contracts move to scoped read/write providers, especially the legacy Lead facades. Check `ClientPersistence.read` and `CommercialMedia.discard` for stable capability or adapter ownership before removing them. `ClientModule` vs `clients/`, `QuotationModule` vs `quotations/`, and class/file mismatches such as `CommercialMedia` in `commercial-media.service.ts` are representative naming inconsistencies. `UsersController` inherits three route classes plus a base injection class. Prefer explicit small controllers and freeze inherited route order first. [Lead pipeline](../src/modules/leads/services/lead-pipeline.service.ts#L17) · [Leads facade](../src/modules/leads/services/leads.service.ts#L10) · [Users controller](../src/modules/users/controllers/users.controller.ts#L10) |
| Validation coverage | **215** controller arguments currently typed `unknown` at the Nest boundary, **172 bodies** and **43 queries**. These lack class DTO validation via the global pipe. Many call explicit downstream parsers, for example Billing draft and Settings input, which reject extras and enforce Decimal/domain limits. The selector pass also found **655** `@Param`/`@Query` bindings without an explicit DTO/pipe marker, including opaque string IDs with appropriate downstream handling. Treat both counts as the review set. Inspect scalar values, discriminators, dates, arrays and action-specific bodies first. Add route-level DTOs or focused pipes only after characterizing the success and failure behavior. [Billing draft parser](../src/modules/billing/billing-drafts.ts#L20) · [Settings parsers](../src/modules/settings/settings-input.ts#L5) · [Insights controller](../src/modules/insights/controllers/insights.controller.ts#L23) |
| Request and actor typing | **18** `@Req`/`@Request` bindings use `any`. **609** `@CurrentUser` bindings use five spellings, Actor 338, CatalogActor 114, any 102, JwtPayload 31 and ClientActor 24. Production has **264** explicit `any` type nodes in **63** files. Replace broad request shapes and the auth payload dependency with a typed common current-user contract. Keep narrower domain actor projections where meaningful. Type response pass-through and Multer payloads without changing what they accept. [CurrentUser decorator](../src/modules/auth/decorators/current-user.decorator.ts#L4) · [Catalog actor](../src/modules/catalog/services/catalog-access.service.ts#L29) · [JWT payload](../src/modules/auth/auth.service.ts#L13) |
| Repeated business rules | Three repeated rule groups are confirmed: active-grant set evaluation in Guard, Auth and Roles; task actor assembly across Tasks, Workflow and Timer; and strict interval overlap on valid spans in Attendance reconciliation and the interval utility. Section 4 records the differing contexts and the approvals needed before consolidation. Characterize active rows, `DENY`, requested scopes and join behavior, assignee and creator scopes, adjacent interval boundaries and invalid ranges before sharing. Keep date-only formatting and report time/Decimal models separate where their input or rounding contracts differ. [Permission resolution](../src/common/guards/permissions.guard.ts#L80) · [Roles delegation](../src/modules/roles/roles.service.ts#L32) · [Task timer scope](../src/modules/tasks/tasks-timer.service.ts#L1112) · [Attendance reconciliation](../src/modules/attendance/attendance-reconciliation.service.ts#L64) · [Interval helper](../src/modules/attendance/attendance-interval.utils.ts#L46) |
| Docs, lint and tests | **26 of 26** feature directories lack a README. Backend lint has 56 unused-variable, 15 `this` alias, three unnecessary-escape, two spread-fallback and two control-regex warnings. Test baseline and diagnostic-specific fixes are in Sections 7 and 8. Characterize deliberate validation regexes before changing them. |
| Startup CORS and export defense in depth | Bootstrap reflects origins with credentials. The contract requires a validated trusted-origin list. Record the current behavior in 17.1 and take the runtime CORS change in 17.2 or obtain explicit scope approval to move it. Preserve the accepted XLSX inline-string behavior. Approve the recorded normalization behavior separately from parity because it can change displayed string data. [Bootstrap](../src/main.ts#L53) · [Export test](../src/modules/insights/insights-export.spec.ts#L20) · [Contract](phase17-production-readiness-contract.md) |


## 4. Backend files over 300 code lines

Targets are relative to the affected feature unless a path starts with `test/`. Each provider name maps to its file. Test changes preserve registered cases and assertions, with fixture code moved only where the next suite shares the same setup and cleanup.

| Current file and code lines (prior physical lines) | Responsibilities and coupling risk | Proposed boundary and regression gate |
|---|---|---|
| [`src/modules/tasks/tasks-reports.service.ts`](../src/modules/tasks/tasks-reports.service.ts) · **1,626** (1,911) | `:60` owns completion metrics, `:258–979` personal/team/org dashboards and summary, `:1144–1765` time, performance, overdue and review reporting. Shared cohort, scope, date slicing and aggregation semantics can diverge. | `services/task-dashboard.service.ts` / `TaskDashboardService` with personal/team/org query providers as needed. `services/task-productivity-report.service.ts` / `TaskProductivityReportService`, `services/task-review-report.service.ts` / `TaskReviewReportService` and `repositories/task-report.repository.ts` / `TaskReportRepository` for scoped rows. Extract one `utils/task-completion-metrics.util.ts`. Run `test/tasks-phase6-3-5.e2e-spec.ts` including empty data, prior completion denominator, both calendar boundaries, creator/assignee dedup and scope parity with Insights. |
| [`src/modules/tasks/tasks-timer.service.ts`](../src/modules/tasks/tasks-timer.service.ts) · **1,018** (1,207) | `:83` starts/resumes and locks user/task, `:352/510` closes work/pause intervals, `:659–984` history and summaries, `:1112` actor context. Project and Training WorkLog integration, attendance independence and logout auto-pause share timing state. | `services/task-timer-command.service.ts` / `TaskTimerCommandService`, `services/task-timer-transition.service.ts` / `TaskTimerTransitionService` for start/resume/switch and explicit pause/stop paths as cohesive providers, `services/task-time-query.service.ts` / `TaskTimeQueryService`, `repositories/task-timer.repository.ts` / `TaskTimerRepository`. Preserve user-first locks, pause reason origin, idempotent start and WorkInterval mapping. Run timer unit suite, `test/tasks-phase6-3-3.e2e-spec.ts`, `test/phase111-legacy-timer.e2e-spec.ts` and a concurrent switch/logout test with one finalized interval. |
| [`src/modules/attendance/attendance-correction.service.ts`](../src/modules/attendance/attendance-correction.service.ts) · **967** (1,126) | `:57` evidence/changes, `:398–614` projections and cancellation, `:660/1009` review writes and recalculation. Risk of changing requester/reviewer scopes, evidence eligibility, lock order and audit snapshots. | `services/attendance-correction-request.service.ts` / `AttendanceCorrectionRequestService`, `services/attendance-correction-review.service.ts` / `AttendanceCorrectionReviewService`, `repositories/attendance-correction.repository.ts` / `AttendanceCorrectionRepository` and `types/attendance-correction-evidence.types.ts`. Run Phase 6.2.6, including duplicate open requests, concurrent approvals, evidence persistence and recalculation rollback. |
| [`src/modules/attendance/attendance-reconciliation.service.ts`](../src/modules/attendance/attendance-reconciliation.service.ts) · **936** (1,123) | `:33` retry, `:98` cutoff/run/write logic, `:623–783` history/status/anomaly queries, `:967` resolves anomalies. Quarantined records, forced closures, retries and ordered locks must agree. | `services/attendance-reconciliation-run.service.ts` / `AttendanceReconciliationRunService`, `services/attendance-session-reconciliation.service.ts` / `AttendanceSessionReconciliationService`, `services/attendance-anomaly.service.ts` / `AttendanceAnomalyService`, `repositories/attendance-reconciliation.repository.ts` / `AttendanceReconciliationRepository` plus a scoped run projection provider if needed. Run Phase 6.2.7–6.2.8 with competing reconciliation/checkout, cutoff boundary, idempotency, quarantine/dispute and actor provenance. |
| [`src/modules/tasks/tasks.controller.ts`](../src/modules/tasks/tasks.controller.ts) · **905** (974) | 47 handlers under one prefix. CRUD/tags, timer, dashboards/reports, reviews, comments and attachments with streaming and rate limits. Literal routes precede `:id` within the controller. | `controllers/task-records.controller.ts` / `TaskRecordsController`, `task-timer.controller.ts` / `TaskTimerController`, `task-reports.controller.ts` / `TaskReportsController`, `task-review.controller.ts` / `TaskReviewController` and `task-collaboration.controller.ts` / `TaskCollaborationController` with an attachment controller where needed. Use `routes/tasks.routes.ts`. Compare all 47 operations, match order and dispatch, verify aliases, multipart field names, status, auth scopes and Flutter flows. |
| [`src/modules/attendance/attendance-shifts.service.ts`](../src/modules/attendance/attendance-shifts.service.ts) · **661** (805) | `:52–432` definition and break policy lifecycle, `:478–784` assignment overlap, lifecycle and effective shift. Historical policy snapshots and deactivation rules rely on both. | `services/attendance-shift-definition.service.ts` / `AttendanceShiftDefinitionService`, `services/attendance-shift-assignment.service.ts` / `AttendanceShiftAssignmentService`, `services/attendance-effective-shift.service.ts` / `AttendanceEffectiveShiftService` with `repositories/attendance-shift.repository.ts` / `AttendanceShiftRepository`. Run Phase 6.2.2 plus nested break policy, concurrent overlapping assignments, boundary dates and protected deletion. |
| [`src/modules/attendance/attendance-calculation.service.ts`](../src/modules/attendance/services/attendance-calculation.service.ts) · **576** (720) | `:69` computes totals and overtime, `:490` hierarchy locks, `:543` writes snapshots. Calculation inputs include sessions, breaks, shift and approvals and serve multiple writers. | Keep a single authoritative `services/attendance-calculation.service.ts` / `AttendanceCalculationService` orchestration entry. Extract `utils/attendance-interval-totals.util.ts` and `utils/attendance-overtime-totals.util.ts` from the existing algorithm, `repositories/attendance-calculation.repository.ts` / `AttendanceCalculationRepository` and `repositories/attendance-lock.repository.ts` / `AttendanceLockRepository`. Preserve rule order, unit and lock sequence. Run Phase 6.2.4–6.2.8, geometric overtime/break allocation, snapshots and Phase 16 attendance parity. |
| [`src/modules/tasks/storage/media-storage.service.ts`](../src/modules/tasks/storage/media-storage.service.ts) · **545** (652) | `:112` staging and scan, `:299–355` protected consumption, `:391` rescan, `:578` deletion. Multiple feature domains rely on the storage contract. Filesystem and database cannot commit atomically. | `services/media-ingest.service.ts` / `MediaIngestService`, `services/media-access.service.ts` / `MediaAccessService`, `services/media-lifecycle.service.ts` / `MediaLifecycleService` and `repositories/media.repository.ts` / `MediaRepository` under shared Media infrastructure once consumers are mapped. Keep storage adapters and compensate on failed writes. Run Phase 6.3.6, Catalog media, commercial attachments, Support attachments and scan failure/download lifecycle with guarded temporary storage. |
| [`src/modules/attendance/attendance-overtime.service.ts`](../src/modules/attendance/attendance-overtime.service.ts) · **527** (634) | `:47` override permission, `:81–312` request and scoped reads, `:376–582` review and cancellation. Policy, recount and history couple to attendance hierarchy and recalculation. | `services/attendance-overtime-request.service.ts` / `AttendanceOvertimeRequestService`, `services/attendance-overtime-review.service.ts` / `AttendanceOvertimeReviewService`, `repositories/attendance-overtime.repository.ts` / `AttendanceOvertimeRepository`. Run Phase 6.2.5 and Stage 6.1 with overlap and union, review/checkout race, denial and exactly-once recalc. |
| [`src/modules/roles/roles.service.ts`](../src/modules/roles/roles.service.ts) · **479** (609) | `:32–79` effective permissions/delegation, `:112–369` lifecycle and role protection, `:415–588` grant management. Risk around explicit `DENY`, delegation, soft-deleted roles and protected privileges. | `services/role-lifecycle.service.ts` / `RoleLifecycleService`, `services/role-grant.service.ts` / `RoleGrantService`, `services/role-delegation.service.ts` / `RoleDelegationService` and `repositories/role.repository.ts` / `RoleRepository`. Keep definition and grant decisions distinct. Run Roles specs and `test/phase9c-accounts.e2e-spec.ts` with protection, delegated replacement, inactive role, audit and concurrent assignment/delete. |
| [`test/attendance-stage6-1-verification.e2e-spec.ts`](../test/attendance-stage6-1-verification.e2e-spec.ts) · **445** (521) | `:105` table/generated column checks, `:175` uniqueness, `:301` service race, `:335` evidence, `:370` synthetic overtime cases. Standalone arithmetic in the test can mask drift from the real service. | `test/attendance-stage6-1-schema.e2e-spec.ts` and `test/attendance-stage6-1-concurrency.e2e-spec.ts` with a `test/attendance-stage6-1/attendance-fixture.util.ts` where shared lifecycle warrants it. Reuse case data for production overtime tests instead of duplicating the engine. Require both guards, schema evidence, owner/evidence linkage, concurrent check-in and all interval boundary expectations. |
| [`src/modules/tasks/tasks-workflow.service.spec.ts`](../src/modules/tasks/tasks-workflow.service.spec.ts) · **435** (489) | `:102–285` state and review, `:317` comments, `:378` attachments, `:443` cancellation/reopen. Shared mocks currently couple otherwise independent rule tests. | Co-locate `task-review.spec.ts`, `task-comment.spec.ts`, `task-attachment.spec.ts` and put lifecycle checks alongside their owning service. Preserve anti-self-approval, historical comment body, validation, terminal-state rules and auto-pause. |
| [`src/modules/tasks/tasks-timer.service.spec.ts`](../src/modules/tasks/tasks-timer.service.spec.ts) · **434** (498) | `:97–363` starts, switches and pauses, `:402–486` stop/live state. Mock setup encodes order and transaction contracts. | Co-locate `task-timer-transition.spec.ts` and `task-time-query.spec.ts` with `task-timer-fixture.util.ts` where genuinely shared. Retain assertions for idempotent start, switch reason, rejected actor, pause history, resume, stop and active/idle shape. |
| [`src/modules/tasks/storage/file-validation.utils.ts`](../src/modules/tasks/storage/file-validation.utils.ts) · **421** (546) | `:65` dispatch, `:121` signature validation, `:269` bounded archive validation, `:498/519` OLE and SVG policy. Exports and upload handling are used by multiple features. | `utils/media-file-validation.util.ts` for pure dispatch plus `utils/media-archive-validation.util.ts` and `utils/media-format-validation.util.ts`. Maintain identical validation limits and results with the existing scanner boundary. Run all existing file validation, upload fixture and supported preview tests. |
| [`src/modules/leave/leave.controller.ts`](../src/modules/leave/leave.controller.ts) · **419** (467) | 26 routes share prefix. `:59–245` types, policy and holidays, `:261–351` requests/cancel, `:372–454` balances and reports. Mixed capability decorators and promise/envelope conventions. | `controllers/leave-policy.controller.ts` / `LeavePolicyController`, `leave-calendar.controller.ts` / `LeaveCalendarController`, `leave-request.controller.ts` / `LeaveRequestController` and `leave-balance.controller.ts` / `LeaveBalanceController`. Freeze `routes/leave.routes.ts` plus status, ICS headers, reporting scope, route order and self-vs-managed balance handling. |
| [`src/modules/attendance/attendance.utils.ts`](../src/modules/attendance/attendance.utils.ts) · **411** (520) | `:8–289` date, timezone and display formatting, `:303` overlap, `:326/501` break normalization/snapshot parsing. Lenient bad-date behavior and overnight shifts are compatibility-sensitive. | `utils/attendance-calendar.util.ts`, `utils/attendance-display-format.util.ts` and `utils/attendance-break-policy.util.ts`. Reuse `attendance-interval.util.ts` after equivalence tests. Verify end-exclusive dates, overnight breaks, malformed dates, historical payload shapes and no different timezone defaults. |
| [`src/modules/attendance/attendance-wfh.service.ts`](../src/modules/attendance/attendance-wfh.service.ts) · **380** (458) | `:41` request, `:99–186` reads, `:249–406` approval, rejection and cancel. Permission and schedule checks are co-located with transaction-specific state changes. | `services/attendance-wfh-request.service.ts` / `AttendanceWfhRequestService`, `services/attendance-wfh-review.service.ts` / `AttendanceWfhReviewService` and `repositories/attendance-wfh.repository.ts` / `AttendanceWfhRepository`. Run Phase 6.2.5 covering duplicate decisions, request scope, manager entitlement, schedule links and audit. |
| [`src/modules/departments/departments.service.ts`](../src/modules/departments/departments.service.ts) · **369** (442) | `:24–109` query/projection, `:163–327` lifecycle and `:428` recursion prevention. Parent cycles, uniqueness, active users and assignments matter when writing. | `services/department-hierarchy.service.ts` / `DepartmentHierarchyService`, `services/department-lifecycle.service.ts` / `DepartmentLifecycleService` and `repositories/department.repository.ts` / `DepartmentRepository`. Verify same list/detail shape, reject ancestor cycles, and test concurrent parent/deletion safety and child/assigned employee rules. |
| [`src/modules/roles/roles.service.spec.ts`](../src/modules/roles/roles.service.spec.ts) · **348** (406) | `:65–303` lifecycle, protected role and restoration, `:326` permission delegation. Mocks combine independent business assertions. | `role-lifecycle.spec.ts` and `role-delegation.spec.ts` near providers, with explicit deny and audit cases retained. Keep fixture protected roles and assert replacement cannot escalate. |
| [`src/modules/tasks/storage/file-validation.utils.spec.ts`](../src/modules/tasks/storage/file-validation.utils.spec.ts) · **312** (384) | `:21–70` supported formats and policy, `:103` test archive factory, `:190` archive safety cases. Test sample construction is shared within the archive scenarios. | `media-format-validation.spec.ts` and `media-archive-validation.spec.ts` with `media-archive-fixture.util.ts` only for reusable test construction. Keep all accepted/rejected cases, byte caps, content type and archive-policy expectations. |

### Responsibilities that need restructuring

All 20 backend overages contain identifiable jobs or test groups. The four web overages contain distinct types or form jobs. Beyond file size, the seven transaction-owning controllers, three emitted cycle groups and seven service binding owners have genuine dependency or responsibility changes. Appendix F records naming and folder signals separately.

Three large methods require a safety decision before changing their internals. Attendance correction `createRequest` has **302 code lines**, reconciliation `executeReconciliation` has **427** and attendance `computeAttendance` has **326**. Their reasonable seams are request and evidence validation, ordered per-session reconciliation, and pure interval and overtime calculation. Keep the transaction owner, lock order, partial-failure behavior and authoritative calculations intact. If characterization leaves no safe seam, record the method, count, invariants and options for approval. [Correction](../src/modules/attendance/attendance-correction.service.ts#L57) · [Reconciliation](../src/modules/attendance/attendance-reconciliation.service.ts#L98) · [Calculation](../src/modules/attendance/services/attendance-calculation.service.ts#L69)

### Naming or folder organization only

| Reviewed source | Proposed name or placement |
|---|---|
| [`attendance/attendance-interval.utils.ts`](../src/modules/attendance/attendance-interval.utils.ts) | `attendance/utils/attendance-interval.util.ts`. Keep the pure operations intact. Apply any reconciliation call-site change separately after the deduplication tests. |
| [`tasks/task-time.utils.ts`](../src/modules/tasks/task-time.utils.ts) | `tasks/utils/task-time.util.ts`. Preserve Kolkata day segmentation and units. |
| [`tasks/storage/storage-provider.interface.ts`](../src/modules/tasks/storage/storage-provider.interface.ts) | `tasks/types/task-media-storage.types.ts`. Preserve the storage interface and result contracts. |
| [`quotations/quotation-calculation.ts`](../src/modules/quotations/quotation-calculation.ts) | `quotations/utils/quotation-calculation.util.ts`. Keep the existing Decimal engine and exports. |
| [`catalog/catalog-media-files.ts`](../src/modules/catalog/catalog-media-files.ts) | `catalog/services/catalog-media-files.service.ts` with `CatalogMediaFilesService`. Preserve scanner behavior and Nest registration. |
| [`deals/deal-audit.service.ts`](../src/modules/deals/services/deal-audit.service.ts) | `deals/services/deal-audit.service.ts` with `DealAuditService`. Preserve audit calls and fields. |
| [`projects/project-core.module.ts`](../src/modules/projects/project-core.module.ts) | `projects/project-execution.module.ts` with `ProjectExecutionModule`. Preserve provider exports and graph. |
| [`training/training-core.module.ts`](../src/modules/training/training-core.module.ts) | `training/training-work-context.module.ts` with `TrainingWorkContextModule`. Preserve existing inputs and exports. |
| [`commercial-documents/commercial-core.module.ts`](../src/modules/commercial-documents/commercial-core.module.ts) | `commercial-documents/commercial-documents.module.ts` with `CommercialDocumentsModule`. Keep template controller order and provider registrations. |
| [`quotations/quotation.controller.ts`](../src/modules/quotations/quotation.controller.ts) | `quotations/controllers/quotations.controller.ts` with `QuotationsController`. Preserve decorators and dispatch order. |

The [Catalog DTO family](../src/modules/catalog/dto/catalog.dto.ts) already has one coherent job and can stay intact. Apply the same test to Appendix F candidates. A measured naming signal can also occur in a file that needs a behavior-sensitive change.

### Artificial bindings, forwards and confirmed duplication

- **40 implementation files contain 107 typed `this` functions** bound through fields on **seven service files**. Appendix C identifies every implementation and assignment. Use Section 5 job services and scoped repositories, with constructor injection of specific dependencies. Keep pure token, formatting and calendar functions in their domain utilities. [Binding register](#appendix-c--service-bindings-and-architecture-review-register)
- **Nine Leads method forwards** have direct alternatives. Four can call `lead-reads.service.ts` with `LeadReadsService` directly. Four pipeline reads can use `lead-pipeline-query.service.ts` with `LeadPipelineQueryService`, and assignment can use `LeadAssignmentService`. Preserve the Leads write actor fallback and audit context before retiring its compatibility API. Preserve pipeline qualification and status transactions in `lead-status.service.ts` with `LeadStatusService`. A remaining temporary adapter must identify its consumer and the equivalent scope, CSV, status and audit tests required before retirement. [Leads](../src/modules/leads/services/leads.service.ts#L12) · [Pipeline](../src/modules/leads/services/lead-pipeline.service.ts#L17)
- Three other exact forwards merit different treatment. `ClientPersistence.read` belongs to a client transaction and audit boundary. `CommercialMedia.discard` expresses a shared storage capability. `CatalogMediaService.list` is a conditional candidate for `catalog-media-query.service.ts` with `CatalogMediaQueryService`, provided scoped list, history and authorization stay at the service boundary. The 12-method review establishes removable indirection and retained architectural boundaries. [Client boundary](../src/modules/clients/services/client-persistence.service.ts#L11) · [Commercial storage](../src/modules/commercial-documents/commercial-media.service.ts#L50) · [Catalog list](../src/modules/catalog/catalog-media-records.ts#L40)
- **Three confirmed rule groups recur.** The Guard, Auth and Roles repeat active role/permission and direct override set logic. Use `permission-effective.service.ts` with `PermissionEffectiveService` and `permission-grant.repository.ts` with `PermissionGrantRepository` for the common behavior. Retain Users-specific scope, rank and projection and protected Super Admin rules. Task records, workflow and timer assemble the same actor, department and subordinate context; share `task-actor.service.ts` with `TaskActorService` and preserve the caller-owned transaction path. Attendance interval utility and reconciliation repeat the strict-overlap test for valid spans. Check invalid, zero-length and adjacent inputs before sharing `attendance-interval.util.ts` because the utility filters intervals. [Guard](../src/common/guards/permissions.guard.ts#L80) · [Auth grants](../src/modules/auth/auth-hash-token.ts#L30) · [Roles grants](../src/modules/roles/roles.service.ts#L32) · [Task records](../src/modules/tasks/tasks-build-actor-context.ts#L9) · [Task workflow](../src/modules/tasks/tasks-workflow-build-actor-context.ts#L9) · [Timer](../src/modules/tasks/tasks-timer.service.ts#L1112) · [Reconciliation](../src/modules/attendance/attendance-reconciliation.service.ts#L64) · [Interval utility](../src/modules/attendance/attendance-interval.utils.ts#L46)

## 5. Target architecture and module-by-module plan

A root `feature.module.ts` declares ordered native Nest controllers and only the needed providers. Route files export path, order-sensitive literal segments and permission constants for the controller decorators. Controllers pass validated request input and a typed actor to services and own transport responses. Services own authorization orchestration, invariants, retries, transactions and audit. Repositories consume the caller's Prisma transaction and own queries and projections. DTO classes and validation pipes preserve boundary semantics, internal types hold contracts, utils contain reusable pure functions, and constants hold fixed values. Co-locate focused tests. Keep cohesive small features flat when their files already have meaningful roles. Section 6 gives the corrected layer vocabulary.

The proposed names below are responsibility boundaries. Use a module's existing provider if it already owns the behavior and fits the line limit. The high-risk file moves and checks in Section 4 apply in addition to this map.

| Current feature group | Proposed ownership and dependency checkpoint |
|---|---|
| App, Database, Health, common Audit/Email/Services | `AppModule` keeps bootstrap and controller order, `DatabaseModule` continues shared Prisma; `CurrentUserActor` and `AuthenticatedRequest` belong to a common auth type surface. Keep Audit, mail, global error and success contracts and user-code allocation stable. `HealthController` stays small. |
| Auth | `AuthOtpSignInService`, `AuthSessionService` and `AuthSuperAdminBootstrapService`, with `AuthSessionRepository` and a pure token helper. Keep OTP/rotation and logout audit atomic with existing timer auto-pause. |
| Permissions | `PermissionDefinitionService` and `PermissionDefinitionRepository` for definition lifecycle. `PermissionEffectiveService` exposes the proven reusable grant evaluation, leaving individual feature scope decisions with their owners. |
| Roles | Use Section 4 role lifecycle, delegation and grant providers. Expose only required role results to Users and workforce modules. |
| Users | `UserAccountsController`, `UserAssignmentsController`, `UserLifecycleController`, `UserAccountService`, `UserAssignmentsService` and `UserLifecycleService`, with `UserRepository` and typed scopes. Preserve `/users` static routes before matching dynamic patterns and protect last Super Admin, session revocation and identity snapshots. |
| Departments | Separate hierarchy queries and lifecycle writes per Section 4. Preserve workforce membership and reporting scopes. |
| Attendance | Group `controllers/` by shifts, presence, overtime, WFH, corrections and reconciliation. `AttendanceSessionService` owns check-in, checkout and breaks. Use the Shift and correction providers plus the sole calculation engine in Section 4. `AttendanceAccessService` continues to orchestrate attendance scopes. |
| Tasks and Task timer auto-pause | Split the transport, timer and reporting providers per Section 4. `TaskCommandService`, `TaskQueryService`, `TaskActorService`, `TaskReviewService` and `TaskCommentService` replace loose bound assignments. Keep `TaskTimerAutoPauseModule` available to Auth without importing the full Tasks feature. Raise shared Media interfaces from Task-specific infrastructure only after validating all consumers. |
| Leave | `LeaveRequestService`, `LeaveReviewService`, `LeaveBalanceService`, `LeavePolicyService` and `LeaveHolidayCalendarService` own current workflows. `LeaveRepository` and `LeaveBalanceRepository` take the caller transaction. Retain Attendance bridge, policy snapshots, balance ledger and calendar interval semantics. |
| Admin Dashboard | `AdminDashboardService` orchestrates `AdminDashboardLeadRepository` and `AdminDashboardEmployeeRepository` while preserving all eight operations. Share authoritative feature projections when parity is proven. Keep legacy routes and Insights distinct. |
| Leads | Make existing `LeadReadsService`, `LeadWritesService`, `LeadAssignmentService` and `LeadImportsService` explicit controller collaborators. Place scoped persistence in `LeadRepository`. Retire the Leads forwards once callers of the existing read, status and assignment surfaces are verified. Preserve write actor fallback and audit. |
| Deals | `DealConversionService`, `DealLifecycleService` and `DealRepository` continue stable lead and client integration. Preserve conversion idempotency, one active conversion behavior, scope, and tax and commercial snapshots. |
| Clients | Keep `ClientAccessService`, promote scoped querying to `ClientRepository`, and make `ClientLifecycleService` own lifecycle plus stable Contact/Address/provider writes. Preserve all business-client APIs and account retirement. |
| Catalog | Keep category, offerings, course/internship syllabus and Media workflows cohesive. `CatalogSyllabusService` and `CatalogMediaRepository` expose existing responsibilities with `catalog-syllabus.routes.ts` alias arrays. Route order and offering ownership across assignments, plan media and master paths warrant targeted checks. Use shared Media through its exported interface. |
| Settings | Keep payment/tax/versioned organization settings and Document Settings under a cohesive Settings module. `SettingsAuditService`, `SettingsAuditRepository`, `DocumentNumberingPreviewService` and `DocumentSettingsSchemaGuard` lift current Settings controller business operations. Keep `DocumentNumbering` and encryption custody authoritative. |
| Quotations | Separate `QuotationDocumentService` and `QuotationDocumentRepository` from transport. Maintain revision, approval and acceptance services and the authoritative `quotation-calculation.util.ts`. Keep the current transaction boundary's retry and isolation semantics while building a narrow exported port for other features. |
| Proposals | `ProposalAttachmentService` and `ProposalAttachmentRepository` extract upload, current draft guards and queries. Keep `ProposalAccess` and revision/issuance logic with the feature. Continue using scoped commercial document services. |
| Commercial Documents | `CommercialMediaService` and existing document/template services retain rendering lease, immutable bytes and file metadata. Keep template writes, rendering and persistence as separate roles. Preserve provider exports and avoid a dependency on downstream consumers. |
| Commercial Engagement | `AcceptanceEvidenceService` and `AcceptanceEvidenceRepository` own staged upload and immutable acceptance linkage. Keep `DocumentLinksService` owned here with scoped token capabilities. `PublicDocumentsController` stays a transport boundary for explicit token and link DTOs. Keep downstream notifications and audit in current transactions. |
| Change Orders | `ChangeOrderWorkflowService` and `ChangeOrderRepository` encapsulate revision/approval and accepted effects against the Project contract. Preserve frozen deltas and original issuance lineage. |
| Projects | Keep the provider-only boundary as `project-execution.module.ts` with `ProjectExecutionModule`. `ProjectDocumentService` and `ProjectDocumentRepository` move existing document rules out of the controller. `WorkLogService`, `WorkIntervalRepository` and current project scope expose one Work Log workflow used by Tasks, Training and Billing. Keep costing and delivery rules with the respective owner. |
| Training | Maintain exported scope and Work Log integration through `training-work-context.module.ts` with `TrainingWorkContextModule`. `TrainingDocumentService` and `TrainingDocumentRepository` handle file operations, while existing batch, enrollment, attendance and evaluation providers keep domain rules. Isolate confidential stipend reads from standard training projections. |
| Billing | Keep the established agreement, draft, approval, scheduling and issuance collaborators. `BillingDocumentRepository` and `BillingOccurrenceRepository` hold scoped persistence. Preserve `BillingSchedules` state machine, existing invoice/credit/debit calculations, the billable Work Log contract, tax snapshots and official numbering. |
| Payments | Keep allocation and reconciliation under their established owners. `PaymentRecordRepository` and `PaymentReconciliationRepository` own scoped queries, `PaymentReceiptService` owns issuance/original bytes, and gateway policy retains existing disabled state. Ledger and reporting consume authoritative allocations, refunds and reversals. |
| Support | `SupportTicketWorkflowService` and `SupportTicketRepository` own ticket lifecycle, `SupportCustomerAccessService` owns scoped public actions and tokens. Continue through task links, shared Media and scoped financial context. |
| Notifications | Keep worker, delivery, retention and policy lifecycle providers distinct. `NotificationEventRepository` and `NotificationDeliveryRepository` take transaction-scoped access. Preserve source-domain access, outbox idempotency, revocation, retries and disabled policy state. |
| Insights | Keep widget/report registries and the existing `repositories/`, break the workforce cycle and share source-owned access projections. `InsightsDashboardService`, `InsightsReportService` and `InsightsExportService` expose registry output. Keep each definition, visibility, report export, layout and preference parity. |


## 6. Proposed permanent AGENTS.md rules and enforcement

1. Organize code around business jobs, dependency boundaries and invariants. Keep cohesive files intact. Extract a service, query repository, DTO, calculation or transport responsibility when it has an independent purpose. If an indivisible responsibility exceeds 300 code lines, record the count, constraints, safe alternatives and regression evidence for operator review before splitting it.
2. Name each maintained backend feature implementation file `<feature>-<job>.<layer>.ts`. The allowed layers are `routes`, `controller`, `service`, `repository`, `dto`, `types`, `util`, `constants`, `spec` and `module`. A genuinely feature-wide file can omit the job, as in `leads.module.ts`, `leads.routes.ts`, `leads.controller.ts` and `leads.types.ts`. Match the primary class to the job and name, as in `lead-create.service.ts` and `LeadCreateService`. Keep related DTOs or framework adapters together when they belong to the same responsibility. Use `.util.ts` inside `utils/`. Prohibit architectural placeholders such as `helper`, `manager`, `handler`, `facade`, `mixin`, `provider`, `orchestrator`, `core`, `part1`, `part2` and `utils2`. Preserve framework-required entries and configuration, generated files, recognized test suffixes such as `*.e2e-spec.ts` and the web conventions for React components, hooks, connectors and framework files.
3. Use feature Nest modules and native decorators. Add `routes/`, `controllers/`, `services/`, `repositories/`, `dto/`, `types/`, `utils/` and `constants/` where each layer has a real job. Include focused tests and a module README. Keep route constants and permissions with the route contract and preserve registration order. Controllers handle validated input and transport. Services own policies, workflows, authorization orchestration, write transactions and audit. Repositories own queries and use the caller's transaction client. Types express contracts, constants hold fixed values and utilities contain pure reusable functions with specific ownership.
4. Use registered `@Injectable()` collaborators with constructor injection. Replace loose `this: SomeService` functions and field aliases with services that depend on a narrow policy, repository or exported capability. Keep pure functions when injection adds no value. Avoid module and runtime source cycles and unnecessary `forwardRef`. Keep native guards, decorators and interceptors with their transport responsibility or in the shared framework boundary, preserving their metadata and order.
5. Inject the appropriate service directly where practical. Remove forwarding layers that add no architectural value. Preserve authorization, transaction, integration and compatibility boundaries. Give any temporary adapter a comment documenting its purpose, dependent consumers and removal condition. Eliminate confirmed duplication through the authoritative domain service or utility after comparing inputs, permissions, date and Decimal rules, and outputs. Keep unrelated logic in its owning feature.
6. Use a shared typed current-user actor and typed requests, DTOs or pipes. Preserve optional and nullable fields, validation/error behavior, status codes, pagination, headers, multipart and opaque capability semantics. Enforce active grants and scopes on the server. Preserve explicit `DENY` precedence, protected Super Admin and separate decisions for permission definitions and grants. Maintain Flutter compatibility and the web Pages → Hooks → Connectors → shared Axios flow.
7. Limit maintained source and tests to **300 code lines** per file. Count a line once if it contains code, including code alongside a comment. Exclude blank lines, comment-only lines and documentation comment blocks. Keep useful comments and readable formatting. Prohibit minification, unrelated statements combined to evade counting, artificial function fragmentation and meaningless forwarding files. Exclude generated Prisma, Prisma schema, migration SQL, lockfiles, approved generated tooling and the non-code inventory items in Section 2.
8. Document module responsibilities, exports, dependencies, routes, scopes, transactions and tests. Run focused and integrated guarded verification. Preserve the shared Prisma client, isolation, lock order, bounded retries, database guards, idempotency, audit, immutable snapshots, Decimal and official numbering, fail-closed scanning and DPAPI. Keep the existing approval and isolated backup/restore rehearsal procedure for migrations. Keep secrets out of code and logs. Take credentialed CORS implementation in its approved phase.

### Automated checks and review gates

| Gate | Proposed check |
|---|---|
| File discovery and code-line counting | Discover tracked files in CI and include untracked maintained work locally via `git ls-files -z --cached --others --exclude-standard` with narrow generated and configuration exclusions. Parse with the installed TypeScript implementation for TS/JS/JSX/TSX and CommonJS, PostCSS for CSS and the native PowerShell parser for `.ps1`. Count occupied nonblank syntax/literal lines, ignore comments and documentation trivia, and exclude empty JSX comment expressions. Emit path, exact code count and violations. Fail visibly on parse errors or unsupported source instead of falling back to a line regex. |
| Counter fixtures | Cover blank/comment-only files, trailing comments, multiline blocks and code next to a closed block, comments inside strings, templates, regexes and JSX text, JSX comment containers, PowerShell here-strings and block comments, CSS literals/comments, BOM, newline forms, absent final newline and 299/300/301 code lines. |
| Naming and dependency checks | Check kebab-case stems, approved layer suffix, explicit feature aliases for singular/plural roots, and AST or Nest metadata for primary class alignment. Keep documented framework and test entries out of the feature-only naming check. Detect typed `this` bindings and assignments to them, new Nest or emitted file cycles, and changed `forwardRef` for review. Check touched actor/DTO bindings for `any`, missing type metadata and drift in validated endpoint contracts. |
| Review criteria | Use exact forwarding and repeated-token signals to guide review. Require a named responsibility and real callers for new files, explicit expiry of temporary compatibility, one authoritative implementation of a business calculation, and evidence of typed inputs, authorization parity, meaningful tests and README coverage. Review transaction, scope and validation behavior in code and guarded tests. |
| Progressive enforcement | Baseline the measured 20 backend and four web overages. Reject new or increased overages. Review baseline changes for renames so debt is traceable, and retire entries as they become compliant. Apply naming, DI and cycle checks to new or touched code first, then to the full feature tree. Enable the full rule through CI or the release runner after approved scope and conflicts are resolved. Use `npm run check:architecture` with the existing lint, build and guarded test gates. |

## 7. Historical TypeScript and test corrections

All 19 diagnostics reproduce on the current full-project typecheck and match the retained Phase 16 after-build log. The production build configuration excludes these test paths. Corrections preserve test intent and model the current API.

| # | Current TypeScript diagnostic | Cause and proposed correction |
|---:|---|---|
| 1 | [`users-legacy-client-creation.spec.ts:18:9 TS2322`](../src/modules/users/users-legacy-client-creation.spec.ts#L18) | The staff rejection test constructs a typed CLIENT input against an employee-only contract. Send retired account type as untrusted JSON and require HTTP 400, no account row and no allocated user code. Keep positive business-client creation in the Clients suite. |
| 2 | [`users-legacy-client-creation.spec.ts:35:13 TS2322`](../src/modules/users/users-legacy-client-creation.spec.ts#L35) | A missing-profile/client-company test supplies the retired CLIENT type to the employee service. Keep the Super Admin legacy payload rejection at the HTTP boundary and cover required company fields through the business-client DTO. |
| 3 | [`users-legacy-client-creation.spec.ts:57:13 TS2322`](../src/modules/users/users-legacy-client-creation.spec.ts#L57) | The invalid-logo fixture sends CLIENT plus an obsolete nested account profile. Exercise wire rejection without consuming a user code. Keep equivalent invalid Media linkage coverage in the appropriate Catalog or organization asset flow if the code still accepts that link. |
| 4 | [`users.service.spec.ts:50:9 TS2322`](../src/modules/users/users.service.spec.ts#L50) | `ADMIN` is supplied as account type. Send ADMIN as untrusted JSON with a staff actor, expect rejection and verify neither account nor numbering writes. Validate an employee plus ADMIN role in a separate permitted scenario. |
| 5 | [`users.service.spec.ts:74:9 TS2322`](../src/modules/users/users.service.spec.ts#L74) | The Super Admin rejection case supplies the retired ADMIN type. Preserve its HTTP rejection and no-write/no-number assertions under a protected actor. |
| 6 | [`users.service.spec.ts:91:13 TS2322`](../src/modules/users/users.service.spec.ts#L91) | This negative case supplies ADMIN with legacy profile data. Use an invalid-wire case that proves rejection before writes. Keep a separate typed test for unauthorized ADMIN role delegation if that branch has no coverage. |
| 7 | [`commercial-browser.e2e-spec.ts:17:9 TS2684`](../test/commercial-browser.e2e-spec.ts#L17) | A generic selection yields `ElementHandle<Node>` and `click` requires an element. Use a typed selector/locator or narrow to an actual HTMLElement before clicking. |
| 8 | [`commercial-browser.e2e-spec.ts:80:75 TS2339`](../test/commercial-browser.e2e-spec.ts#L80) | The `document: string` parameter shadows the browser global in the evaluated callback. Rename it to `documentId` and use browser `document`. |
| 9 | [`commercial-browser.e2e-spec.ts:81:7 TS18046`](../test/commercial-browser.e2e-spec.ts#L81) | Label inference becomes `unknown` through the shadowed global. Resolve the DOM collection and retain label matching. |
| 10 | [`commercial-browser.e2e-spec.ts:81:48 TS2339`](../test/commercial-browser.e2e-spec.ts#L81) | The same inference chain loses `querySelector`. Use a typed label collection and query `HTMLInputElement`, then assert the checkbox was found and selected. |
| 11 | [`commercial-browser.e2e-spec.ts:126:17 TS2684`](../test/commercial-browser.e2e-spec.ts#L126) | The second browser helper clicks a generic node handle. Reuse the typed element/locator approach while asserting the existing action. |
| 12 | [`commercial-browser.e2e-spec.ts:162:29 TS7006`](../test/commercial-browser.e2e-spec.ts#L162) | Browser evaluation argument `day` is implicitly any. Type it as a string passed through Puppeteer evaluation without capturing Node-only state. |
| 13 | [`commercial-browser.e2e-spec.ts:173:36 TS7006`](../test/commercial-browser.e2e-spec.ts#L173) | Browser argument `subject` is implicitly any. Type the serialized value as a string and keep the assertion. |
| 14 | [`commercial-browser.e2e-spec.ts:206:48 TS7006`](../test/commercial-browser.e2e-spec.ts#L206) | Browser argument `name` is implicitly any. Type it as a string and keep the selection criterion. |
| 15 | [`commercial-document.e2e-spec.ts:84:71 TS2345`](../test/commercial-document.e2e-spec.ts#L84) | PDF stub returns `Buffer<ArrayBufferLike>` while the production renderer expects `Buffer<ArrayBuffer>`. Build a fresh owned Buffer from fixture bytes and type the stub from the renderer signature. Preserve binary data and issuance hash assertions. |
| 16 | [`demo-data-smoke/fixture.ts:39:19 TS18047`](../test/demo-data-smoke/fixture.ts#L39) | `user.userType` is nullable after retirement. Check it and user eligibility before constructing an active employee/Super Admin fixture session. Use the isolated retired-session fixture for denial coverage. |
| 17 | [`execution-browser-helpers.ts:8:9 TS2684`](../test/execution-browser-helpers.ts#L8) | Shared click helper calls `click` on `ElementHandle<Node>`. Require a real element while preserving failure reporting on missing targets. |
| 18 | [`leads-e2e-spec.ts:76:21 TS18047`](../test/leads-e2e-spec.ts#L76) | Lead test actor fixture dereferences nullable `userType`. Require active eligible type in fixture setup and leave production nullable semantics in place. |
| 19 | [`phase111-browser.e2e-spec.ts:84:31 TS2353`](../test/phase111-browser.e2e-spec.ts#L84) | Puppeteer `ClickOptions` lacks `clickCount` on this handle API. Use focus plus a supported select-and-replace action or typed input fill, and verify the saved numeric change. |

### Obsolete assumptions and baseline test gaps

Eleven feature directories have no co-located unit suite: Billing, Change Orders, Clients, Commercial Engagement, Deals, Departments, Notifications, Proposals, Settings, Support and Training. Most have integration coverage in the test tree. Notifications has documented isolated Phase 15 evidence but no dedicated runnable Notifications suite in the current maintained application or test tree. Bring back focused tests for the existing event/delivery contracts if the sealed evidence fixtures can be reused, or recreate the cases using the guarded runner. Add focused coverage when extracting a responsibility for which the broader tests leave a business rule, rollback branch or race unobserved.

- Phase 15 recorded three Task failures under the pre-Phase-15 control. The retained summary identifies retired CLIENT authentication and `tasks.view_own` semantics. The phase 6.3.5 client report scenario asserts `403` for retired token claims. The phase 6.3.2 scenario asserts `200` and `404` respectively with an explicit DENY on `tasks.view`. The route allows either permission at the decorator and service scope resolution also participates. Reproduce these expectations under the guarded runner and read the exact handler and scope paths before changing assertions. Model three distinct scenarios in the refreshed suite: retired/unauthenticated session denial, eligible authenticated user with OWN scope, and an explicit DENY with a role grant. Test list, detail and personal dashboard and preserve resource visibility and status behavior if the current behavior is approved. [Historical evidence](phase15-verification.md#L33) · [Retired Task report actor](../test/tasks-phase6-3-5/client-account-isolation.ts#L7) · [Task detail fixture and assertions](../test/tasks-phase6-3-2/tasks-view-own-permission-access-consistency.ts#L13) · [Task detail decorator](../src/modules/tasks/tasks.controller.ts#L322)
- Refresh obsolete client-token `403` assumptions where invoked in Task creation, comments, review/attachments and report cases. The legacy demo smoke `/auth/me` case expects a successful CLIENT profile. Replace it with a retired auth denial and separately verify access by public tokens or linked business clients as appropriate. Preserve unit tests that reject a retired or unknown actor at the domain boundary, and preserve Phase 9C cutover tests that deliberately mint legacy fixture tokens to ensure rejection. [Task creation](../test/tasks-phase6-3-2/task-creation-atomic-task-code-generation.ts#L71) · [Task collaboration](../test/tasks-phase6-3-4/security-scopes-cross-department-isolation.ts#L35) · [Demo legacy case](../test/demo-data-smoke/client-cli001-alok-verma-access-isolation.ts#L14) · [Phase 9C](../test/phase9c-accounts.e2e-spec.ts#L63)
- The starter `test/app.e2e-spec.ts` creates a Nest test app and asserts the default `/` text. Convert it into a boot-wiring check with the normal prefix and response interceptors using an isolated app and verify `/api` and `/api/health`. Preserve the co-located `AppController` test of the underlying return value. [Starter E2E test](../test/app.e2e-spec.ts#L10)
- Standardize on the existing guarded `test/e2e/run.cjs` target verification before any MySQL test. Retain bundled special targets for Catalog/Course and the browser staging contract. Some historical case registrars depend on the removed authentication model. Map their expected writes and authorizations explicitly before promoting those suites into the release gate. [Guarded test runner](../test/e2e/run.cjs) · [Isolation setup](../test/e2e/isolation.cjs)

## 8. API and business compatibility gates

Appendix D lists all decorated REST operations, the declaring handler and its file/line, source guard and permission annotations, typed input arguments or raw validation surface, response path and Swagger response status/schema evidence where available. 698 operations declare the CRM JWT guard; 28 intentionally use a public, bootstrap, OTP, refresh or capability entry point. Some public routes require a scoped opaque token or a capability check even without a CRM JWT. Dynamic permission code, scope and business status live in the cited services. Source inspection and Swagger do not supply an exhaustive field/type guarantee for inferred responses. Capture representative before/after wire payloads and generate a full operation and schema diff using an isolated application before approving controller/DTO changes.

Compare handler order explicitly. Within a controller, preserve source order and nearest subclass method ordering for inherited Users handlers. Across controllers, preserve module scan order and each `controllers` array; Swagger groups methods by path and is useful for set equality. A literal/parameter comparison found **88 structurally overlapping same-verb path pairs** without exact duplicate method/path pairs. Some patterns are separated by specific route segments and domain checks. Replay concrete matching URLs for risky Catalog aliases, Tasks `/my` vs `/:id` and reports, Users archived/lookup routes, payment evidence/related routes and schedule/report routes. Capture matched handler, declared and actual statuses, route guards, multipart field limits, redirects, content disposition and caching, response validation/errors and public link scope. Include Express automatic HEAD and CORS OPTIONS in the transport compatibility check.

| Domain or workflow | Reuse existing coverage | Add or strengthen at approval |
|---|---|---|
| Auth, roles and users | `auth-otp`, `user-lifecycle`, `phase9c-accounts`, Roles and guard specs | Rotation race/reuse and session revocation, logout with timer active, effective grant matrix with an explicit direct DENY, inactive/retired state, protected last Super Admin and concurrent deactivation. |
| Leads, Deals, Clients and Catalog | `leads-e2e-spec.ts`, `lead-classification`, `deal-conversion`, `deal-integration-phase88`, `client-management`, Catalog and course MySQL/media suites | Duplicate concurrent conversion, immutable commercial selection and tax context, lead/client link scope, list/export pagination and archived visibility, compatibility across syllabus/media aliases. |
| Tasks and Work Logs | Task 6.3.2–6.3.6, `phase111-projects-work`, `phase111-legacy-timer`, `phase112-work-finance` | Concurrent play, switch and logout, no lost work intervals, privacy across Projects/Training, Work Log review and billed-work correction conflict, anti-self-approval, multi-round review, storage fail-closed and file recovery. |
| Attendance and Leave | Attendance stages 6.1 and 6.2.1–6.2.8, `leave-compatibility`, six Leave co-located specs | Correction/checkout/reconciliation races and bounded retries, exact employee and manager scopes, unpaid-break/overtime math, local-day rollover, cancellation and adjustments ledger, concurrent application or review and immutable snapshots. |
| Projects and Training | `phase111-change-orders`, `phase111-projects-work`, `phase112-training`, `phase112-work-finance`, `phase16-training-parity` and P5 scale | Conversion idempotency, staffing/dependency approvals, accepted change deltas, cross-module Work Log rules, participant transfer, scheduling conflicts, authorized overrides and stipend visibility. |
| Quotations and commercial documents | Quotation lifecycle, acceptance, release, commercial and browser suites | Concurrent acceptance and issuance, one primary Deal acceptance, immutable Decimal/GST/item/template snapshots, no numbering in preview, lease retry with original number and hash, attachment scope and expired/revoked tokens. |
| Billing and Payments | `phase12-billing`, `phase12-rounding`, `phase12-schedule-recovery`, `phase12-adjustment-exports`, Phase 13 Payments approval/recon/ops and Phase 16 financial parity | Residual allocation/occurrence uniqueness, race between approval and credit/refund/reversal, locked financial periods, cent-level rounding and GST, receipt issue retries and idempotency, compare Finance/Management aggregates to source reports. |
| Support | `phase14-support`, browser, `phase16-support-parity` | Assignment and customer token scope, reply/status/attachment replay and revocation, fail-closed files, financial redaction and Task links under current permissions. |
| Notifications | Phase 15 isolated verification evidence, Support and Task event producers | Transactional event atomicity, duplicate jobs, process restart, guard and policy revocation, retry/backoff, in-app removal and retention rules. Stub outgoing providers and keep normal gates disabled. |
| Dashboard and Reports | `phase16-insights`, P3 Sales/Projects/navigation/volume, P5 workforce cost, training and financial parity, browser tests | Compare all widget/report registrations, role-filtered layouts and preferences, drilldown and permissions, zero/empty/incomplete states, PDF/CSV/XLSX units and pagination and large same-day payment boundaries. Keep benchmark optimization in 17.3. |
| Web and Flutter consumers | Web API error tests and existing browser suites; Phase 16 P7 verified normal web smoke | One approved isolated web matrix for affected flows and existing Flutter client-facing fixtures for authentication, error envelope, pagination, work/attendance/timer and attachments. Keep current URLs, headers and payloads. Flutter source is outside the inspection/edit scope of the two repositories. |

Use stable fixture IDs and deterministic clocks for assertions. For financial, audit and lock-sensitive changes, compare before/after persisted rows and immutable payload hashes, inject a controlled failure at transaction boundaries in isolated tests, repeat idempotent requests and exercise concurrent clients. For official numbering, inspect counter rows and exact issuance keys and prove preview consumes none. Run affected suites per checkpoint, then the complete guarded gate once for the integrated candidate.


## 9. Web frontend compatibility inventory

The maintained web scope has **435** executable and CSS files, including **430** under `src/`, one runnable API-error test under `test/` and four root build/lint config sources. Twenty-six connector files use a shared Axios client pattern. React Router registers the application shell and feature route groups. The apps coordinate through the current REST contract and can ship a backend-only restructuring candidate if the wire contract remains identical.

| Area | Current contract and required parity |
|---|---|
| Navigation and capabilities | `src/app/routes.tsx` composes feature route files with `PermissionGuard`, `useAuth` and capability-aware sidebar filtering. Preserve route links, deep links and `any`/`all` behavior. Compare each affected guard and action to server scopes. Data visibility always comes from the backend. |
| API boundaries | Existing connectors, `src/api/endpoints/` and `src/api/types/` own typed requests and responses, including commercial, payments, notifications, Insights and older workforce features. The shared `src/api/client/httpClient.ts` adds bearer tokens, queues refresh, retries an eligible request once and excludes designated public paths from auth interception. Keep public capability routes independent from staff JWT, multipart transport, blobs and binary headers. |
| Errors and form state | `responseUnwrap.ts` and `errorMapper.ts` preserve the existing envelope interpretations and safe messages. Shared `FormModal`, `Input`, `Select`, `ErrorState` and `ToastContainer` support form and failure flows. Reuse feature hooks and current inline validation, including absent vs empty filters, dates, Decimal input strings and required field semantics. |
| Data and pagination | `useQuery` and `useMutation` manage feature reads and invalidation, and `useInfiniteList.ts` uses page/limit, optional total/hasMore and dedup by id. Retain legacy `meta`, stable sort and current cursor-based feature responses. Compare empty states, partial pages, resets and refresh behavior in the browser. |
| Integration gates | Typecheck, ESLint, in-memory Vite production bundle and the 17 API error tests passed. E2E browsers are staged by the backend guarded harness. Existing browsers cover commercial documents, Projects, Training, Billing, Payments, Support and Insights. The UI has no mandatory compatibility patch if the existing requests, roles and responses survive restructuring. |

### Web files over 300 code lines

| Current web file | Code lines | Prior physical lines | Responsibility and regression |
|---|---:|---:|---|
| `src/api/types/task.types.ts` | 596 | 655 | Separate record and collaboration types, timer types, dashboard/report projections and request contracts. Use peers such as `task-record.types.ts`, `task-timer.types.ts` and `task-report.types.ts`, grouping related declarations within the cap. Preserve the public TypeScript imports, unions, nullable fields and wire shapes. |
| `src/api/types/attendance.types.ts` | 472 | 524 | Group session/history types, shift contracts and review/reconciliation contracts, for example `attendance-session.types.ts`, `attendance-shift.types.ts` and `attendance-review.types.ts`. Verify dates, pagination, request payloads and exports in the current hooks. |
| `src/api/types/leave.types.ts` | 382 | 418 | Group policy/calendar, request/review and balance/report types in `leave-policy.types.ts`, `leave-request.types.ts` and `leave-balance.types.ts`. Preserve unions, date strings and nullable relations. |
| `src/features/leave/components/LeaveSetupModals.tsx` | 342 | 363 | Keep the coordinator and extract cohesive `LeaveTypeSetupModal.tsx` and `LeavePolicyVersionModal.tsx` jobs, sharing the existing form where create and edit use the same controls. Verify defaults, errors, focus, keyboard flows and payloads. |

### Files that now meet the limit

| Repository and file | Prior physical lines | Code lines | Disposition |
|---|---:|---:|---|
| Web `src/connectors/attendance.connector.ts` | 362 | 243 | Keep the connector intact. |
| Web `src/connectors/tasks.connector.ts` | 324 | 247 | Keep the connector intact. |

All 20 previously flagged backend files still exceed 300 code lines. The two web connectors are the entire set cleared by the correction. The four remaining web files retain their frontend naming conventions. The web behavior changes are confined to preserving existing component and type responsibilities and wire parity, subject to approval.

## 10. Implementation checkpoints, risks and rollback

The checkpoints form one integrated Phase 17.1 candidate. Verify each touched responsibility before continuing, and run the complete compatibility gate once at the end.

| Checkpoint | Scope and dependencies | Risks, verification and rollback | One human engineer | Codex-assisted |
|---|---|---|---:|---:|
| 1. Baseline and guardrails | Freeze API dispatch, provider graph, authorization scopes and transaction assumptions. Add parser fixtures, progressive CI checks, naming audit and the typed actor contract. | **High** for shared RBAC. Run builds, checker fixtures and guarded account/role/session cases. Revert actor wiring together and retain independent checks. | 3–4 days | 5–8 hours |
| 2. Extract tightly coupled responsibilities | Tasks, timer auto-pause, Attendance, Leave, Roles, Departments and Media. Address the 20 backend overages, 107 bindings, actor and interval duplication and affected session interactions using the approved boundaries. | **Very high** for row locks, review state and upload/scan. Prove lock order, rollback and idempotency with MySQL races, file rules and workforce/Flutter payloads. Revert a complete provider-and-caller slice with registration. Escalate any unsplittable operation. | 8–11 days | 13–20 hours |
| 3. Normalize names and remaining boundaries | Make naming-only moves independently of workflow changes. Move seven controller transaction responsibilities, retire proven Leads forwarding, share verified grant logic and finish typed DTOs. Include the four web files if approved. | **High** for commercial snapshots, scoped reads and official numbering. Verify matched handlers, error codes, explicit deny, Decimal/financial and billing parity, immutable files, scheduler gates and web hooks. Revert imports/DI with each rename or workflow slice. | 7–10 days | 10–16 hours |
| 4. Integrated verification and enforcement | Close 19 TypeScript diagnostics and 78 lint warnings, complete feature READMEs, retire verified temporary adapters and switch the compliant scope to full architecture enforcement. | **High** release gate. Run one integrated build, unit, guarded MySQL E2E, browser and existing Flutter contract pass. Compare all 726 operations and dispatched handlers, then verify representative writes, races, failed or retried operations, finance, files and policy controls. Revert the failing checkpoint or candidate and rerun affected checks. | 6–9 days | 10–16 hours |

The previous **22–32 engineering days** estimated manual effort for one human engineer. The revised estimate is **24–34 human engineering days**. The separate **Codex-assisted estimate is 38–60 active hours**, approximately **5–8 staffed working days**, including implementation, focused and integrated test execution, failure diagnosis, review and verification. It assumes a ready guarded MySQL target, browser harness and timely operator decisions. Access delays, unresolved pre-existing failures and architecture conflicts can extend elapsed delivery. Preserve all required safety and regression steps.

Rollback before promotion reverts a coherent checkpoint and reruns its guarded tests. Any subsequently approved rollout retains a sealed previous application artifact and configuration snapshot, verifies migration identity and protected invariants and rehearses reverting application artifacts. Stop on persisted behavior drift and retain the evidence. Live restoration or SQL history repair remains a separate decision. [Recovery procedure](recovery-runbook.md)

## 11. Phase 17 boundaries and approval decisions

- **17.1** architecture, compatibility characterization, diagnostics and tests. Approve the four checkpoints, repository enforcement scope and isolated QA environment before edits. Confirm inclusion of the four web responsibility changes. Reserve any case without a safe responsibility seam for a separate decision.
- **17.2** approved trusted-origin startup validation and allowlist, rate-limit policy, upload and public-link operational review, vulnerability assessment and separately authorized XLSX string normalization if product wants it. Approve any CORS scheduling exception against the current scope. Approve each permission definition or grant independently if the need arises.
- **17.3** profile Finance/Management and Notification authorized queries, validate query plans and indexes against representative distributions, and exercise concurrent dashboard, report and export load against pool and transaction limits. Keep financial and scope results exact.
- **17.4** rehearse approved deployments, production backup and restoration, audit and recovery, monitor HTTP/queue throughput and lag, DB pool waits and lock failures, scanner health, disk/memory and CPU limits, and alert ownership. Record measurable thresholds and backup/restore evidence using production-like infrastructure.
- **17.5** conduct final UAT and release readiness with product owners, representative role matrices and supported clients, external prerequisites, a privacy-safe evidence pack and an approved rollout/rollback decision.
- **Separate product/schema approval** is required for effective-dated shift grace or a snapshot schema. Phase 16's historical grace disclosure and missing historical values remain the supported behavior. Keep normal development notification processing, retention, payment simulation/live payments and optional commencement gate disabled until separately authorized. [Contract](phase17-production-readiness-contract.md) · [Phase 16 limitations](phase16-development-closure.md)

Phase 17.1B changed only this planning report. Source, AGENTS.md, other documentation, configuration, database schema and records, API registrations and normal services were untouched. Implementation awaits explicit approval.

## Appendix A — Module registrations and file inventory

The table is in source traversal order starting from `AppModule`. Each imports, controllers, providers and exports cell retains the order declared in that module. Dynamic calls are shown without options. Provider object entries are labeled by token. Counts by feature include executable test code in that feature.

| Module and definition | Imports | Ordered controllers | Provider registrations | Exports |
|---|---|---|---|---|
| [`AppModule` · 37](../src/app.module.ts#L37) | `ConfigModule.forRoot(…)`, `ThrottlerModule.forRoot(…)`, `DatabaseModule`, `AuditModule`, `CommonServicesModule`, `EmailModule`, `HealthModule`, `AuthModule`, `PermissionsModule`, `RolesModule`, `UsersModule`, `AttendanceModule`, `TasksModule`, `LeadsModule`, `DealsModule`, `AdminDashboardModule`, `LeaveModule`, `DepartmentsModule`, `CatalogModule`, `ClientModule`, `SettingsModule`, `QuotationModule`, `ProposalsModule`, `ProjectsModule`, `TrainingModule`, `CommercialEngagementModule`, `BillingModule`, `PaymentsModule`, `SupportModule`, `NotificationsModule`, `InsightsModule` | `AppController` | `AppService`, `APP_GUARD` | — |
| [`DatabaseModule` · 5](../src/database/database.module.ts#L5) | — | — | `PrismaService` | `PrismaService` |
| [`AuditModule` · 6](../src/common/audit/audit.module.ts#L6) | `DatabaseModule` | — | `AuditService` | `AuditService` |
| [`CommonServicesModule` · 6](../src/common/services/common-services.module.ts#L6) | `DatabaseModule` | — | `UserCodeService` | `UserCodeService` |
| [`EmailModule` · 5](../src/common/email/email.module.ts#L5) | — | — | `EmailService` | `EmailService` |
| [`HealthModule` · 4](../src/health/health.module.ts#L4) | — | `HealthController` | — | — |
| [`AuthModule` · 14](../src/modules/auth/auth.module.ts#L14) | `DatabaseModule`, `EmailModule`, `AuditModule`, `CommonServicesModule`, `TaskTimerAutoPauseModule`, `JwtModule.registerAsync(…)` | `AuthController` | `AuthService`, `OtpService`, `JwtAuthGuard` | `AuthService`, `OtpService`, `JwtAuthGuard`, `JwtModule` |
| [`TaskTimerAutoPauseModule` · 5](../src/modules/tasks/task-timer-auto-pause.module.ts#L5) | `DatabaseModule` | — | `TaskTimerAutoPauseService` | `TaskTimerAutoPauseService` |
| [`PermissionsModule` · 8](../src/modules/permissions/permissions.module.ts#L8) | `DatabaseModule`, `AuditModule`, `AuthModule` | `PermissionsController` | `PermissionsService` | `PermissionsService` |
| [`RolesModule` · 8](../src/modules/roles/roles.module.ts#L8) | `DatabaseModule`, `AuditModule`, `AuthModule` | `RolesController` | `RolesService` | `RolesService` |
| [`UsersModule` · 9](../src/modules/users/users.module.ts#L9) | `DatabaseModule`, `AuditModule`, `AuthModule`, `RolesModule` | `UsersController` | `UsersService` | `UsersService` |
| [`AttendanceModule` · 23](../src/modules/attendance/attendance.module.ts#L23) | `DatabaseModule`, `AuditModule`, `AuthModule`, `UsersModule`, `RolesModule`, `PermissionsModule` | `AttendanceShiftsController`, `AttendanceController`, `AttendanceOvertimeController`, `AttendanceWfhController`, `AttendanceCorrectionController`, `AttendanceReconciliationController` | `AttendanceShiftsService`, `AttendanceAccessService`, `AttendanceService`, `AttendanceCalculationService`, `AttendanceOvertimeService`, `AttendanceWfhService`, `AttendanceCorrectionService`, `AttendanceReconciliationService` | `AttendanceShiftsService`, `AttendanceAccessService`, `AttendanceService`, `AttendanceCalculationService`, `AttendanceOvertimeService`, `AttendanceWfhService`, `AttendanceCorrectionService`, `AttendanceReconciliationService` |
| [`TasksModule` · 19](../src/modules/tasks/tasks.module.ts#L19) | `DatabaseModule`, `UsersModule`, `AuthModule`, `AuditModule`, `TaskTimerAutoPauseModule`, `ProjectCoreModule` | `TasksController` | `TasksService`, `TaskCodeService`, `TasksTimerService`, `TasksWorkflowService`, `TasksReportsService`, `LocalStorageProvider`, `ClamAvScannerService`, `MediaStorageService`, `TasksStorageReconciliationService` | `TasksService`, `TaskCodeService`, `TasksTimerService`, `TasksWorkflowService`, `TasksReportsService`, `LocalStorageProvider`, `ClamAvScannerService`, `MediaStorageService`, `TasksStorageReconciliationService` |
| [`ProjectCoreModule` · 7](../src/modules/projects/project-core.module.ts#L7) | `ClientModule`, `TrainingCoreModule` | — | `ProjectAccess`, `TaskExecution` | `ProjectAccess`, `TaskExecution`, `TrainingCoreModule` |
| [`ClientModule` · 14](../src/modules/clients/client.module.ts#L14) | `AuthModule` | `ClientController`, `ClientChildrenController` | `ClientService`, `ClientAccess`, `ClientChildren`, `ClientRelationships`, `ClientPersistence`, `CatalogCodeService`, `CatalogAccessService`, `CatalogPersistenceService` | `ClientService`, `ClientAccess`, `ClientPersistence`, `CatalogCodeService`, `CatalogAccessService`, `CatalogPersistenceService` |
| [`TrainingCoreModule` · 6](../src/modules/training/training-core.module.ts#L6) | `ClientModule` | — | `TrainingAccess`, `TrainingWorkContext` | `TrainingAccess`, `TrainingWorkContext` |
| [`LeadsModule` · 25](../src/modules/leads/leads.module.ts#L25) | `DatabaseModule`, `AuditModule`, `AuthModule` | `LeadsCatalogController`, `LeadsPublicController`, `LeadsActivityController`, `LeadsImportExportController`, `LeadsPipelineController`, `LeadsController` | `LeadImportsService`, `LeadAssignmentService`, `LeadPipelineQueries`, `CatalogAccessService`, `LeadCatalogService`, `LeadReadsService`, `LeadWritesService`, `LeadCodeService`, `LeadsService`, `LeadActivitiesService`, `LeadFollowUpsService`, `LeadSourcesService`, `LeadPipelineService` | `LeadCatalogService`, `LeadReadsService`, `LeadWritesService`, `LeadCodeService`, `LeadsService`, `LeadActivitiesService`, `LeadFollowUpsService`, `LeadSourcesService`, `LeadPipelineService` |
| [`DealsModule` · 15](../src/modules/deals/deals.module.ts#L15) | `AuthModule`, `AuditModule`, `ClientModule`, `LeadsModule` | `DealsController`, `LeadBusinessConversionController` | `DealAccess`, `DealAudit`, `DealCommercial`, `DealConversion`, `DealReads`, `DealService` | `DealAccess`, `DealCommercial` |
| [`AdminDashboardModule` · 8](../src/modules/admin-dashboard/admin-dashboard.module.ts#L8) | `DatabaseModule`, `AuthModule` | `AdminDashboardController` | `AdminDashboardService`, `SuperAdminGuard` | `AdminDashboardService` |
| [`LeaveModule` · 11](../src/modules/leave/leave.module.ts#L11) | `DatabaseModule`, `AuditModule`, `AuthModule`, `UsersModule`, `RolesModule`, `PermissionsModule` | `LeaveController` | `LeaveService` | `LeaveService` |
| [`DepartmentsModule` · 8](../src/modules/departments/departments.module.ts#L8) | `DatabaseModule`, `AuditModule`, `AuthModule` | `DepartmentsController` | `DepartmentsService` | `DepartmentsService` |
| [`CatalogModule` · 32](../src/modules/catalog/catalog.module.ts#L32) | `AuthModule`, `TasksModule` | `CatalogAssignmentsController`, `CatalogMediaController`, `CatalogInternshipsController`, `CatalogInternshipPlansController`, `CatalogLookupsController`, `CatalogOfferingsController`, `CatalogCoursesController`, `CatalogCoursePlansController`, `CatalogCourseSyllabusController`, `CatalogMastersController` | `CatalogAssignmentAccess`, `CatalogAssignmentQueries`, `CatalogAssignmentMutations`, `CatalogMediaService`, `CatalogMediaUploadGuard`, `CatalogMediaOwnerAccess`, `CatalogMediaRecords`, `CatalogMediaFiles`, `CatalogInternshipsService`, `CatalogInternshipPlansService`, `CatalogAccessService`, `CatalogCodeService`, `CatalogCoursesService`, `CatalogCoursePlansService`, `CatalogCourseSyllabusService`, `CatalogMastersService`, `CatalogOfferingsService`, `CatalogPersistenceService` | — |
| [`SettingsModule` · 17](../src/modules/settings/settings.module.ts#L17) | `AuthModule`, `DatabaseModule`, `TasksModule` | `SettingsController`, `SettingsBrandController`, `DocumentSettingsController` | `SettingsStore`, `SettingsSecrets`, `FinanceSettings`, `OrganizationSettings`, `TaxSettings`, `SettingsBranding`, `LogoUploadGuard`, `DocumentNumbering`, `DocumentPreferences`, `DocumentSettingsSchemaGuard` | `DocumentNumbering`, `SettingsStore`, `SettingsSecrets` |
| [`QuotationModule` · 26](../src/modules/quotations/quotation.module.ts#L26) | `DatabaseModule`, `AuthModule`, `ClientModule`, `DealsModule`, `LeadsModule`, `SettingsModule`, `CommercialCoreModule` | `QuotationsController`, `QuotationRulesController`, `QuotationDocumentsController` | `QuotationTransactions`, `QuotationAccess`, `QuotationApprovalPolicy`, `QuotationCosts`, `QuotationDraft`, `QuotationDrafts`, `QuotationItems`, `QuotationLifecycle`, `QuotationLookups`, `QuotationReads`, `QuotationRules`, `QuotationSnapshot`, `QuotationSources` | `QuotationReads`, `QuotationItems`, `QuotationAccess`, `QuotationApprovalPolicy`, `QuotationTransactions`, `QuotationSources` |
| [`CommercialCoreModule` · 12](../src/modules/commercial-documents/commercial-core.module.ts#L12) | `DatabaseModule`, `AuthModule`, `SettingsModule`, `TasksModule` | `DocumentTemplatesController` | `CommercialPdf`, `DocumentTemplates`, `IssuedDocuments`, `CommercialMedia` | `CommercialPdf`, `DocumentTemplates`, `IssuedDocuments`, `CommercialMedia` |
| [`ProposalsModule` · 15](../src/modules/proposals/proposals.module.ts#L15) | `AuthModule`, `ClientModule`, `DealsModule`, `QuotationModule`, `SettingsModule`, `CommercialCoreModule` | `ProposalsController`, `ProposalAttachmentsController` | `ProposalAccess`, `ProposalSnapshots`, `ProposalLookups`, `Proposals` | `ProposalAccess` |
| [`ProjectsModule` · 27](../src/modules/projects/projects.module.ts#L27) | `AuthModule`, `ProjectCoreModule`, `ClientModule`, `DealsModule`, `QuotationModule`, `SettingsModule`, `CommercialCoreModule`, `TasksModule`, `TrainingCoreModule` | `ProjectsController`, `WorkLogsController`, `ProjectDocumentsController` | `ProjectOverview`, `ProjectLookups`, `Projects`, `ProjectCommercial`, `ProjectLifecycle`, `ProjectTeam`, `ProjectMilestones`, `ProjectDeliverables`, `ProjectCosting`, `WorkContext`, `WorkLogs`, `WorkTimers` | `WorkContext`, `ProjectCosting`, `Projects` |
| [`TrainingModule` · 23](../src/modules/training/training.module.ts#L23) | `AuthModule`, `ClientModule`, `DealsModule`, `QuotationModule`, `CommercialCoreModule`, `TrainingCoreModule`, `TasksModule` | `TrainingBatchesController`, `TrainingOperationsController`, `TrainingQueriesController`, `TrainingDocumentsController` | `TrainingBatches`, `TrainingQueries`, `TrainingEnrollments`, `TrainingCommercial`, `TrainingSchedule`, `TrainingAttendance`, `TrainingLearning`, `TrainingProgress`, `TrainingStipends` | `TrainingProgress` |
| [`CommercialEngagementModule` · 19](../src/modules/commercial-engagement/commercial-engagement.module.ts#L19) | `ChangeOrdersModule`, `AuthModule`, `EmailModule`, `DealsModule`, `QuotationModule`, `ProposalsModule`, `SettingsModule`, `CommercialCoreModule` | `CommercialEngagementController`, `PublicDocumentsController`, `AcceptanceEvidenceController` | `ChangeOrderAcceptanceService`, `DocumentLinks`, `SelectionApproval`, `QuotationAcceptanceService`, `CommercialCommunication` | — |
| [`ChangeOrdersModule` · 14](../src/modules/change-orders/change-orders.module.ts#L14) | `AuthModule`, `ClientModule`, `CommercialCoreModule`, `ProjectCoreModule`, `QuotationModule`, `SettingsModule` | `ChangeOrdersController` | `ChangeOrderAccess`, `ChangeOrderApprovals`, `ChangeOrderPricing`, `ChangeOrders` | `ChangeOrderAccess`, `ChangeOrderApprovals` |
| [`BillingModule` · 36](../src/modules/billing/billing.module.ts#L36) | `AuthModule`, `ClientModule`, `CommercialCoreModule`, `DealsModule`, `ProjectCoreModule`, `QuotationModule`, `SettingsModule`, `ProjectsModule`, `EmailModule` | `BillingController`, `BillingSharingController`, `PublicBillingController` | `BillingAccess`, `BillingDirect`, `BillingDrafts`, `BillingLifecycle`, `BillingParties`, `BillingDocuments`, `BillingDocumentSettings`, `BillingPolicy`, `BillingReads`, `BillingSources`, `BillingSchedules`, `BillingAdjustments`, `BillingSharing`, `BillingWork`, `BillingLookups`, `BillingDebits`, `BillingRevision`, `BillingRelated`, `BillingSourceTax`, `BillingReportExports`, `BillingStipendReport`, `BillingMilestones` | `BillingAccess`, `BillingReads` |
| [`PaymentsModule` · 35](../src/modules/payments/payments.module.ts#L35) | `AuthModule`, `CatalogModule`, `ClientModule`, `CommercialCoreModule`, `ProjectCoreModule`, `BillingModule`, `QuotationModule`, `SettingsModule`, `EmailModule` | `PaymentsController`, `PaymentsOpsController`, `PublicPaymentsController` | `PaymentAccess`, `PaymentPolicyService`, `FinancialPeriodsService`, `PaymentPartiesService`, `PaymentGstService`, `PaymentAllocationsService`, `PaymentReceiptsService`, `PaymentReceiptSharingService`, `PaymentLifecycleService`, `PaymentDraftEditService`, `PaymentRefundsService`, `PaymentReversalsService`, `PaymentGatewayService`, `BankReconciliationService`, `StipendDisbursementsService`, `PaymentReadsService`, `PaymentReportsService`, `PaymentStatementsService`, `PaymentExportsService`, `PaymentRemindersService` | `PaymentStatementsService`, `PaymentReportsService`, `PaymentAccess`, `PaymentAllocationsService` |
| [`SupportModule` · 27](../src/modules/support/support.module.ts#L27) | `AuthModule`, `DatabaseModule`, `ClientModule`, `SettingsModule`, `CommercialCoreModule`, `EmailModule`, `LeadsModule`, `DealsModule`, `QuotationModule`, `ProjectCoreModule`, `ProjectsModule`, `BillingModule`, `TasksModule` | `SupportController`, `PublicSupportController` | `SupportAccess`, `SupportAttachments`, `SupportConversation`, `SupportLinks`, `SupportReads`, `SupportReferences`, `SupportSettings`, `SupportTickets`, `SupportWork`, `PaymentAccess` | `SupportReads`, `SupportAccess`, `SupportLinks` |
| [`NotificationsModule` · 31](../src/modules/notifications/notifications.module.ts#L31) | `AuthModule`, `DatabaseModule`, `EmailModule`, `SettingsModule`, `ClientModule`, `LeadsModule`, `DealsModule`, `BillingModule`, `PaymentsModule`, `ProjectCoreModule`, `ProjectsModule`, `QuotationModule`, `SupportModule` | `NotificationsController`, `NotificationAdminController` | `NotificationConfig`, `NotificationHistory`, `NotificationInbox`, `NotificationRecipients`, `NotificationRecordAccess`, `NotificationRecords`, `NotificationReminderSources`, `NotificationReminders`, `NotificationRetention`, `NotificationIngest`, `NotificationLeases`, `NotificationEnvelope`, `NotificationEmail`, `NotificationWorker` | `NotificationInbox` |
| [`InsightsModule` · 33](../src/modules/insights/insights.module.ts#L33) | `AuthModule`, `ClientModule`, `LeadsModule`, `DealsModule`, `QuotationModule`, `ProjectCoreModule`, `ProjectsModule`, `TasksModule`, `UsersModule`, `BillingModule`, `PaymentsModule`, `ChangeOrdersModule`, `SupportModule`, `NotificationsModule`, `CommercialCoreModule`, `TrainingModule` | `InsightsController` | `InsightAccess`, `LayoutRepository`, `LayoutService`, `DashboardService`, `FinanceMetrics`, `SupportMetrics`, `NotificationMetrics`, `ApprovalMetrics`, `ReportsService`, `InsightsExport`, `FinanceReports`, `ProjectCostReports`, `OperationalApprovals` | — |

### Feature totals

Feature files include co-located helpers and specs. Route totals count method/path aliases. Shared modules and non-feature test and maintenance tooling follow in the file manifest.

| Boundary | Code files | Runnable co-located specs | Controllers | Routes |
|---|---:|---:|---:|---:|
| `app` | 5 | 1 | 1 | 1 |
| `common/audit` | 2 | 0 | 0 | 0 |
| `common/decorators` | 1 | 0 | 0 | 0 |
| `common/email` | 2 | 0 | 0 | 0 |
| `common/filters` | 1 | 0 | 0 | 0 |
| `common/guards` | 1 | 0 | 0 | 0 |
| `common/interceptors` | 1 | 0 | 0 | 0 |
| `common/interfaces` | 1 | 0 | 0 | 0 |
| `common/services` | 2 | 0 | 0 | 0 |
| `database` | 2 | 0 | 0 | 0 |
| `health` | 2 | 0 | 1 | 1 |
| `admin-dashboard` | 16 | 1 | 1 | 8 |
| `attendance` | 49 | 1 | 6 | 44 |
| `auth` | 20 | 3 | 1 | 7 |
| `billing` | 34 | 0 | 3 | 34 |
| `catalog` | 50 | 5 | 10 | 128 |
| `change-orders` | 6 | 0 | 1 | 10 |
| `clients` | 10 | 0 | 2 | 24 |
| `commercial-documents` | 12 | 1 | 1 | 6 |
| `commercial-engagement` | 10 | 0 | 3 | 26 |
| `deals` | 12 | 0 | 2 | 20 |
| `departments` | 6 | 0 | 1 | 5 |
| `insights` | 60 | 3 | 1 | 13 |
| `leads` | 36 | 1 | 6 | 22 |
| `leave` | 33 | 6 | 1 | 26 |
| `notifications` | 18 | 0 | 2 | 23 |
| `payments` | 41 | 1 | 3 | 62 |
| `permissions` | 7 | 1 | 1 | 6 |
| `projects` | 26 | 1 | 3 | 43 |
| `proposals` | 8 | 0 | 2 | 11 |
| `quotations` | 24 | 2 | 3 | 20 |
| `roles` | 9 | 1 | 1 | 10 |
| `settings` | 16 | 0 | 3 | 38 |
| `support` | 15 | 0 | 2 | 35 |
| `tasks` | 72 | 14 | 1 | 47 |
| `training` | 23 | 0 | 4 | 40 |
| `users` | 40 | 12 | 1 | 16 |

### Exact maintained file paths

A dagger marks a runnable test suite. Each line shows corrected code lines followed by the prior physical count. An asterisk marks a file above 300 code lines. The two maintained test JSON inputs are listed separately.

#### `jest.config.ts`

```text
jest.config.ts  28 code / 33 physical
```

#### `ops`

```text
ops/Start-SlashDevelopment.ps1  58 code / 62 physical
```

#### `prisma.config.ts`

```text
prisma.config.ts  12 code / 15 physical
```

#### `prisma`

```text
prisma/phase9c-bundle.cjs  35 code / 36 physical
prisma/phase9c-cutover.cjs  143 code / 151 physical
prisma/provision-catalog-permissions.ts  89 code / 95 physical
prisma/provision-client-permissions.ts  28 code / 29 physical
prisma/provision-deal-permissions.ts  24 code / 26 physical
prisma/provision-quotation-permissions.ts  32 code / 34 physical
prisma/provision-settings-permissions.ts  39 code / 41 physical
prisma/seed-definitions.ts  150 code / 179 physical
prisma/seed-role-grants.ts  214 code / 230 physical
prisma/seed.ts  125 code / 157 physical
```

#### `scripts`

```text
scripts/check-db-counts.ts  24 code / 28 physical
scripts/seed-superadmin.ts  73 code / 93 physical
scripts/verify-all-table-counts.ts  79 code / 96 physical
```

#### `app`

```text
src/app.controller.spec.ts  18 code / 22 physical  †
src/app.controller.ts  10 code / 12 physical
src/app.module.ts  87 code / 88 physical
src/app.service.ts  7 code / 8 physical
src/main.ts  91 code / 119 physical
```

#### `common/audit`

```text
src/common/audit/audit.module.ts  10 code / 12 physical
src/common/audit/audit.service.ts  107 code / 128 physical
```

#### `common/decorators`

```text
src/common/decorators/require-permissions.decorator.ts  7 code / 11 physical
```

#### `common/email`

```text
src/common/email/email.module.ts  7 code / 9 physical
src/common/email/email.service.ts  123 code / 137 physical
```

#### `common/filters`

```text
src/common/filters/http-exception.filter.ts  169 code / 198 physical
```

#### `common/guards`

```text
src/common/guards/permissions.guard.ts  104 code / 125 physical
```

#### `common/interceptors`

```text
src/common/interceptors/transform.interceptor.ts  38 code / 42 physical
```

#### `common/interfaces`

```text
src/common/interfaces/api-response.interface.ts  7 code / 8 physical
```

#### `common/services`

```text
src/common/services/common-services.module.ts  10 code / 12 physical
src/common/services/user-code.service.ts  40 code / 51 physical
```

#### `database`

```text
src/database/database.module.ts  8 code / 9 physical
src/database/prisma.service.ts  43 code / 49 physical
```

#### `health`

```text
src/health/health.controller.ts  12 code / 13 physical
src/health/health.module.ts  6 code / 7 physical
```

#### `admin-dashboard`

```text
src/modules/admin-dashboard/admin-dashboard-get-employee-activity.ts  197 code / 229 physical
src/modules/admin-dashboard/admin-dashboard-get-employee-tasks.ts  215 code / 247 physical
src/modules/admin-dashboard/admin-dashboard-get-leads-by-source.ts  43 code / 53 physical
src/modules/admin-dashboard/admin-dashboard-get-leads-summary.ts  234 code / 269 physical
src/modules/admin-dashboard/admin-dashboard.controller.ts  156 code / 178 physical
src/modules/admin-dashboard/admin-dashboard.module.ts  13 code / 14 physical
src/modules/admin-dashboard/admin-dashboard.service.spec.ts  246 code / 286 physical  †
src/modules/admin-dashboard/admin-dashboard.service.ts  18 code / 22 physical
src/modules/admin-dashboard/admin-dashboard.utils.ts  81 code / 126 physical
src/modules/admin-dashboard/dto/index.ts  5 code / 6 physical
src/modules/admin-dashboard/dto/query-date-range.dto.ts  18 code / 21 physical
src/modules/admin-dashboard/dto/query-employee-activity.dto.ts  48 code / 54 physical
src/modules/admin-dashboard/dto/query-employee-sessions.dto.ts  41 code / 46 physical
src/modules/admin-dashboard/dto/query-employee-tasks.dto.ts  48 code / 54 physical
src/modules/admin-dashboard/dto/query-lead-trend.dto.ts  26 code / 30 physical
src/modules/admin-dashboard/guards/super-admin.guard.ts  23 code / 28 physical
```

#### `attendance`

```text
src/modules/attendance/attendance-access.service.ts  137 code / 176 physical
src/modules/attendance/attendance-calculation.service.ts  576 code / 720 physical  *
src/modules/attendance/attendance-check-in.ts  198 code / 235 physical
src/modules/attendance/attendance-check-out.ts  96 code / 120 physical
src/modules/attendance/attendance-correction.controller.ts  175 code / 184 physical
src/modules/attendance/attendance-correction.service.ts  967 code / 1126 physical  *
src/modules/attendance/attendance-get-attendance-history.ts  239 code / 270 physical
src/modules/attendance/attendance-get-today-attendance.ts  149 code / 163 physical
src/modules/attendance/attendance-interval.utils.ts  137 code / 194 physical
src/modules/attendance/attendance-overtime.controller.ts  155 code / 163 physical
src/modules/attendance/attendance-overtime.service.ts  527 code / 634 physical  *
src/modules/attendance/attendance-reconciliation.controller.ts  203 code / 211 physical
src/modules/attendance/attendance-reconciliation.service.ts  936 code / 1123 physical  *
src/modules/attendance/attendance-shifts.controller.ts  241 code / 253 physical
src/modules/attendance/attendance-shifts.service.ts  661 code / 805 physical  *
src/modules/attendance/attendance-start-break.ts  231 code / 279 physical
src/modules/attendance/attendance-wfh.controller.ts  133 code / 141 physical
src/modules/attendance/attendance-wfh.service.ts  380 code / 458 physical  *
src/modules/attendance/attendance.controller.ts  139 code / 148 physical
src/modules/attendance/attendance.module.ts  60 code / 61 physical
src/modules/attendance/attendance.service.ts  30 code / 34 physical
src/modules/attendance/attendance.utils.spec.ts  157 code / 183 physical  †
src/modules/attendance/attendance.utils.ts  411 code / 520 physical  *
src/modules/attendance/dto/approve-correction-request.dto.ts  37 code / 42 physical
src/modules/attendance/dto/approve-overtime-request.dto.ts  45 code / 51 physical
src/modules/attendance/dto/assign-shift.dto.ts  58 code / 66 physical
src/modules/attendance/dto/break-policy.dto.ts  84 code / 93 physical
src/modules/attendance/dto/check-in.dto.ts  28 code / 32 physical
src/modules/attendance/dto/check-out.dto.ts  20 code / 23 physical
src/modules/attendance/dto/create-correction-request.dto.ts  96 code / 108 physical
src/modules/attendance/dto/create-overtime-request.dto.ts  38 code / 43 physical
src/modules/attendance/dto/create-shift-definition.dto.ts  160 code / 178 physical
src/modules/attendance/dto/create-wfh-request.dto.ts  31 code / 35 physical
src/modules/attendance/dto/query-anomalies.dto.ts  64 code / 73 physical
src/modules/attendance/dto/query-attendance-history.dto.ts  77 code / 86 physical
src/modules/attendance/dto/query-correction-requests.dto.ts  55 code / 63 physical
src/modules/attendance/dto/query-overtime-requests.dto.ts  50 code / 56 physical
src/modules/attendance/dto/query-reconciliation-runs.dto.ts  41 code / 46 physical
src/modules/attendance/dto/query-reconciliation-status.dto.ts  21 code / 24 physical
src/modules/attendance/dto/query-shifts.dto.ts  33 code / 37 physical
src/modules/attendance/dto/query-wfh-requests.dto.ts  50 code / 56 physical
src/modules/attendance/dto/recalculate-attendance.dto.ts  12 code / 14 physical
src/modules/attendance/dto/reject-correction-request.dto.ts  61 code / 68 physical
src/modules/attendance/dto/reject-overtime-request.dto.ts  44 code / 49 physical
src/modules/attendance/dto/reject-wfh-request.dto.ts  44 code / 49 physical
src/modules/attendance/dto/resolve-anomaly.dto.ts  45 code / 50 physical
src/modules/attendance/dto/start-break.dto.ts  30 code / 34 physical
src/modules/attendance/dto/trigger-reconciliation.dto.ts  48 code / 53 physical
src/modules/attendance/dto/update-shift-definition.dto.ts  5 code / 7 physical
```

#### `auth`

```text
src/modules/auth/auth-eligibility.ts  10 code / 13 physical
src/modules/auth/auth-hash-token.ts  211 code / 280 physical
src/modules/auth/auth-logout-all.ts  92 code / 110 physical
src/modules/auth/auth-service-test-fixture.ts  90 code / 100 physical
src/modules/auth/auth-verify-otp.ts  219 code / 273 physical
src/modules/auth/auth.controller.spec.ts  106 code / 124 physical  †
src/modules/auth/auth.controller.ts  218 code / 227 physical
src/modules/auth/auth.module.ts  33 code / 35 physical
src/modules/auth/auth.service.spec.ts  192 code / 223 physical  †
src/modules/auth/auth.service.ts  55 code / 62 physical
src/modules/auth/decorators/current-user.decorator.ts  9 code / 12 physical
src/modules/auth/decorators/public.decorator.ts  3 code / 5 physical
src/modules/auth/dto/bootstrap-super-admin.dto.ts  42 code / 46 physical
src/modules/auth/dto/refresh-token.dto.ts  11 code / 13 physical
src/modules/auth/dto/send-otp.dto.ts  24 code / 27 physical
src/modules/auth/dto/verify-otp.dto.ts  41 code / 45 physical
src/modules/auth/guards/jwt-auth.guard.ts  73 code / 87 physical
src/modules/auth/services/otp-email.ts  60 code / 65 physical
src/modules/auth/services/otp.service.spec.ts  158 code / 188 physical  †
src/modules/auth/services/otp.service.ts  157 code / 199 physical
```

#### `billing`

```text
src/modules/billing/billing-access.ts  73 code / 84 physical
src/modules/billing/billing-adjustments.ts  117 code / 123 physical
src/modules/billing/billing-credit-release.ts  110 code / 124 physical
src/modules/billing/billing-debits.ts  46 code / 48 physical
src/modules/billing/billing-direct.ts  65 code / 67 physical
src/modules/billing/billing-document-settings.ts  33 code / 36 physical
src/modules/billing/billing-drafts.ts  168 code / 176 physical
src/modules/billing/billing-lifecycle.ts  118 code / 123 physical
src/modules/billing/billing-lookups.ts  69 code / 71 physical
src/modules/billing/billing-milestones.ts  44 code / 46 physical
src/modules/billing/billing-parties.ts  49 code / 52 physical
src/modules/billing/billing-pdf.ts  116 code / 126 physical
src/modules/billing/billing-policy.ts  81 code / 88 physical
src/modules/billing/billing-reads.ts  104 code / 115 physical
src/modules/billing/billing-recurrence.ts  32 code / 35 physical
src/modules/billing/billing-related.ts  75 code / 80 physical
src/modules/billing/billing-report-exports.ts  52 code / 58 physical
src/modules/billing/billing-report-totals.ts  39 code / 41 physical
src/modules/billing/billing-revision.ts  40 code / 42 physical
src/modules/billing/billing-rounding.ts  52 code / 65 physical
src/modules/billing/billing-schedule-capacity.ts  20 code / 22 physical
src/modules/billing/billing-schedules.ts  186 code / 198 physical
src/modules/billing/billing-sharing.controller.ts  33 code / 39 physical
src/modules/billing/billing-sharing.ts  89 code / 95 physical
src/modules/billing/billing-source-tax.ts  45 code / 47 physical
src/modules/billing/billing-sources.ts  174 code / 185 physical
src/modules/billing/billing-stipend-report.ts  47 code / 49 physical
src/modules/billing/billing-supply.ts  26 code / 28 physical
src/modules/billing/billing-values.ts  72 code / 78 physical
src/modules/billing/billing-work-correction.ts  26 code / 27 physical
src/modules/billing/billing-work.ts  129 code / 133 physical
src/modules/billing/billing-xlsx.ts  59 code / 62 physical
src/modules/billing/billing.controller.ts  110 code / 141 physical
src/modules/billing/billing.module.ts  41 code / 42 physical
```

#### `catalog`

```text
src/modules/catalog/catalog-access.service.ts  143 code / 155 physical
src/modules/catalog/catalog-assignment-access.ts  151 code / 161 physical
src/modules/catalog/catalog-assignment-mutations.ts  253 code / 262 physical
src/modules/catalog/catalog-assignment-queries.ts  165 code / 170 physical
src/modules/catalog/catalog-assignments.controller.ts  204 code / 215 physical
src/modules/catalog/catalog-code.service.ts  22 code / 24 physical
src/modules/catalog/catalog-course-plan-queries.ts  164 code / 170 physical
src/modules/catalog/catalog-course-plans.controller.ts  135 code / 135 physical
src/modules/catalog/catalog-course-plans.service.ts  222 code / 231 physical
src/modules/catalog/catalog-course-queries.ts  226 code / 239 physical
src/modules/catalog/catalog-course-syllabus-queries.ts  169 code / 177 physical
src/modules/catalog/catalog-course-syllabus.controller.ts  162 code / 165 physical
src/modules/catalog/catalog-course-syllabus.service.ts  213 code / 222 physical
src/modules/catalog/catalog-courses.controller.ts  136 code / 136 physical
src/modules/catalog/catalog-courses.service.ts  12 code / 13 physical
src/modules/catalog/catalog-internship-plans.controller.ts  135 code / 135 physical
src/modules/catalog/catalog-internship-plans.service.ts  11 code / 12 physical
src/modules/catalog/catalog-internships.controller.ts  136 code / 136 physical
src/modules/catalog/catalog-internships.service.ts  12 code / 13 physical
src/modules/catalog/catalog-lookups.controller.ts  94 code / 101 physical
src/modules/catalog/catalog-master-queries.ts  177 code / 187 physical
src/modules/catalog/catalog-masters.controller.ts  143 code / 154 physical
src/modules/catalog/catalog-masters.service.ts  148 code / 155 physical
src/modules/catalog/catalog-media-files.ts  81 code / 88 physical
src/modules/catalog/catalog-media-owner.ts  73 code / 80 physical
src/modules/catalog/catalog-media-records.ts  87 code / 97 physical
src/modules/catalog/catalog-media.controller.ts  99 code / 110 physical
src/modules/catalog/catalog-media.service.ts  119 code / 129 physical
src/modules/catalog/catalog-offering-queries.ts  155 code / 161 physical
src/modules/catalog/catalog-offering-records.ts  195 code / 202 physical
src/modules/catalog/catalog-offerings.controller.ts  118 code / 129 physical
src/modules/catalog/catalog-offerings.service.ts  254 code / 262 physical
src/modules/catalog/catalog-offerings.spec.ts  211 code / 220 physical  †
src/modules/catalog/catalog-persistence.service.ts  82 code / 87 physical
src/modules/catalog/catalog-program-fields.ts  26 code / 28 physical
src/modules/catalog/catalog-programs.service.ts  201 code / 209 physical
src/modules/catalog/catalog-test-fixture.ts  109 code / 111 physical
src/modules/catalog/catalog.module.ts  66 code / 67 physical
src/modules/catalog/catalog.spec.ts  155 code / 162 physical  †
src/modules/catalog/course-plans-syllabus.spec.ts  149 code / 155 physical  †
src/modules/catalog/course-pricing.spec.ts  55 code / 56 physical  †
src/modules/catalog/course-pricing.ts  90 code / 93 physical
src/modules/catalog/course-test-fixture.ts  126 code / 128 physical
src/modules/catalog/courses.spec.ts  120 code / 125 physical  †
src/modules/catalog/dto/catalog-assignments.dto.ts  78 code / 91 physical
src/modules/catalog/dto/catalog-media.dto.ts  12 code / 15 physical
src/modules/catalog/dto/catalog.dto.ts  217 code / 253 physical
src/modules/catalog/dto/courses.dto.ts  289 code / 293 physical
src/modules/catalog/dto/internships.dto.ts  51 code / 59 physical
src/modules/catalog/internship-financials.ts  34 code / 36 physical
```

#### `change-orders`

```text
src/modules/change-orders/change-order-access.ts  41 code / 47 physical
src/modules/change-orders/change-order-approvals.ts  61 code / 66 physical
src/modules/change-orders/change-order-pricing.ts  88 code / 93 physical
src/modules/change-orders/change-orders.controller.ts  49 code / 60 physical
src/modules/change-orders/change-orders.module.ts  19 code / 20 physical
src/modules/change-orders/change-orders.service.ts  203 code / 215 physical
```

#### `clients`

```text
src/modules/clients/client-access.service.ts  67 code / 77 physical
src/modules/clients/client-children.controller.ts  66 code / 78 physical
src/modules/clients/client-children.service.ts  157 code / 165 physical
src/modules/clients/client-permissions.ts  14 code / 14 physical
src/modules/clients/client-persistence.service.ts  28 code / 32 physical
src/modules/clients/client-relationships.service.ts  24 code / 26 physical
src/modules/clients/client.controller.ts  74 code / 90 physical
src/modules/clients/client.dto.ts  82 code / 97 physical
src/modules/clients/client.module.ts  20 code / 21 physical
src/modules/clients/client.service.ts  169 code / 183 physical
```

#### `commercial-documents`

```text
src/modules/commercial-documents/commercial-core.module.ts  17 code / 18 physical
src/modules/commercial-documents/commercial-media.service.ts  70 code / 76 physical
src/modules/commercial-documents/commercial-pdf-markup.ts  80 code / 82 physical
src/modules/commercial-documents/commercial-pdf.service.ts  60 code / 62 physical
src/modules/commercial-documents/commercial-privacy.interceptor.ts  11 code / 12 physical
src/modules/commercial-documents/document-permissions.ts  10 code / 10 physical
src/modules/commercial-documents/document-projection.ts  45 code / 47 physical
src/modules/commercial-documents/document-rendering.spec.ts  64 code / 67 physical  †
src/modules/commercial-documents/document-template-config.ts  46 code / 49 physical
src/modules/commercial-documents/document-templates.controller.ts  40 code / 47 physical
src/modules/commercial-documents/document-templates.service.ts  140 code / 150 physical
src/modules/commercial-documents/issued-documents.service.ts  79 code / 87 physical
```

#### `commercial-engagement`

```text
src/modules/commercial-engagement/acceptance-evidence.controller.ts  66 code / 69 physical
src/modules/commercial-engagement/acceptance-values.ts  34 code / 36 physical
src/modules/commercial-engagement/change-order-acceptance.ts  118 code / 127 physical
src/modules/commercial-engagement/commercial-communication.service.ts  86 code / 89 physical
src/modules/commercial-engagement/commercial-engagement.controller.ts  62 code / 78 physical
src/modules/commercial-engagement/commercial-engagement.module.ts  23 code / 24 physical
src/modules/commercial-engagement/document-links.service.ts  173 code / 189 physical
src/modules/commercial-engagement/public-documents.controller.ts  42 code / 52 physical
src/modules/commercial-engagement/quotation-acceptance.service.ts  147 code / 157 physical
src/modules/commercial-engagement/selection-approval.service.ts  103 code / 108 physical
```

#### `deals`

```text
src/modules/deals/deal-access.service.ts  53 code / 61 physical
src/modules/deals/deal-audit.service.ts  21 code / 23 physical
src/modules/deals/deal-commercial.service.ts  55 code / 59 physical
src/modules/deals/deal-conversion.service.ts  127 code / 135 physical
src/modules/deals/deal-permissions.ts  14 code / 14 physical
src/modules/deals/deal-pricing.ts  64 code / 67 physical
src/modules/deals/deal-reads.service.ts  97 code / 104 physical
src/modules/deals/deal.dto.ts  87 code / 102 physical
src/modules/deals/deal.service.ts  126 code / 140 physical
src/modules/deals/deals.controller.ts  69 code / 87 physical
src/modules/deals/deals.module.ts  20 code / 21 physical
src/modules/deals/lead-business-conversion.controller.ts  29 code / 33 physical
```

#### `departments`

```text
src/modules/departments/departments.controller.ts  133 code / 139 physical
src/modules/departments/departments.module.ts  13 code / 14 physical
src/modules/departments/departments.service.ts  369 code / 442 physical  *
src/modules/departments/dto/create-department.dto.ts  58 code / 63 physical
src/modules/departments/dto/query-departments.dto.ts  60 code / 66 physical
src/modules/departments/dto/update-department.dto.ts  43 code / 47 physical
```

#### `insights`

```text
src/modules/insights/dashboard.service.ts  188 code / 195 physical
src/modules/insights/insight-access.ts  139 code / 155 physical
src/modules/insights/insight-contract.ts  43 code / 45 physical
src/modules/insights/insight-lookup.ts  16 code / 17 physical
src/modules/insights/insight-period.ts  78 code / 86 physical
src/modules/insights/insight-query.ts  33 code / 37 physical
src/modules/insights/insight-rules.spec.ts  45 code / 50 physical  †
src/modules/insights/insights-export.spec.ts  40 code / 45 physical  †
src/modules/insights/insights-export.ts  39 code / 43 physical
src/modules/insights/insights.controller.ts  74 code / 88 physical
src/modules/insights/insights.module.ts  39 code / 40 physical
src/modules/insights/layout-repository.ts  76 code / 82 physical
src/modules/insights/layout-resolution.ts  81 code / 89 physical
src/modules/insights/layout.service.ts  112 code / 121 physical
src/modules/insights/report-catalog.ts  120 code / 122 physical
src/modules/insights/reports.service.ts  135 code / 141 physical
src/modules/insights/repositories/approval-metrics.ts  125 code / 132 physical
src/modules/insights/repositories/approval-queue-filters.ts  7 code / 8 physical
src/modules/insights/repositories/billing-service-projection.ts  118 code / 123 physical
src/modules/insights/repositories/execution-metrics.ts  142 code / 145 physical
src/modules/insights/repositories/execution-scope.ts  34 code / 38 physical
src/modules/insights/repositories/filter-options.ts  236 code / 239 physical
src/modules/insights/repositories/finance-metrics.ts  220 code / 229 physical
src/modules/insights/repositories/finance-report-rows.ts  115 code / 120 physical
src/modules/insights/repositories/finance-reports.ts  109 code / 117 physical
src/modules/insights/repositories/insight-aging.ts  14 code / 16 physical
src/modules/insights/repositories/management-exceptions.ts  117 code / 122 physical
src/modules/insights/repositories/notification-metrics.ts  89 code / 94 physical
src/modules/insights/repositories/notification-report-scan.ts  69 code / 74 physical
src/modules/insights/repositories/notification-source-scope.ts  118 code / 127 physical
src/modules/insights/repositories/operational-approvals.ts  122 code / 129 physical
src/modules/insights/repositories/payment-project-scope.ts  28 code / 30 physical
src/modules/insights/repositories/personal-contributions.ts  23 code / 25 physical
src/modules/insights/repositories/personal-metrics.ts  77 code / 81 physical
src/modules/insights/repositories/personal-performance-report.ts  74 code / 80 physical
src/modules/insights/repositories/project-cost-reports.ts  59 code / 66 physical
src/modules/insights/repositories/project-record-reports.ts  58 code / 60 physical
src/modules/insights/repositories/project-risk-projections.ts  174 code / 185 physical
src/modules/insights/repositories/report-rows.ts  161 code / 163 physical
src/modules/insights/repositories/sales-attribution.ts  123 code / 131 physical
src/modules/insights/repositories/sales-metrics.ts  142 code / 147 physical
src/modules/insights/repositories/sales-performance.ts  55 code / 58 physical
src/modules/insights/repositories/sales-record-reports.ts  32 code / 34 physical
src/modules/insights/repositories/sales-scope.ts  40 code / 41 physical
src/modules/insights/repositories/sales-staff-report.ts  32 code / 33 physical
src/modules/insights/repositories/support-metrics.ts  126 code / 134 physical
src/modules/insights/repositories/support-report-rows.ts  84 code / 88 physical
src/modules/insights/repositories/training-financial-scope.ts  22 code / 24 physical
src/modules/insights/repositories/training-linked-report.ts  37 code / 40 physical
src/modules/insights/repositories/training-metrics.ts  77 code / 79 physical
src/modules/insights/repositories/training-record-reports.ts  74 code / 76 physical
src/modules/insights/repositories/training-staff-report.ts  78 code / 79 physical
src/modules/insights/repositories/training-stipend-report.ts  35 code / 36 physical
src/modules/insights/repositories/training-workload.spec.ts  25 code / 26 physical  †
src/modules/insights/repositories/training-workload.ts  118 code / 125 physical
src/modules/insights/repositories/workforce-availability.ts  90 code / 95 physical
src/modules/insights/repositories/workforce-metrics.ts  175 code / 184 physical
src/modules/insights/repositories/workforce-record-reports.ts  33 code / 34 physical
src/modules/insights/widget-drilldowns.ts  67 code / 70 physical
src/modules/insights/widget-registry.ts  149 code / 152 physical
```

#### `leads`

```text
src/modules/leads/dto/assign-lead.dto.ts  15 code / 20 physical
src/modules/leads/dto/create-lead-activity.dto.ts  21 code / 26 physical
src/modules/leads/dto/create-lead-followup.dto.ts  30 code / 37 physical
src/modules/leads/dto/create-lead.dto.ts  134 code / 170 physical
src/modules/leads/dto/import-leads.dto.ts  62 code / 80 physical
src/modules/leads/dto/index.ts  10 code / 10 physical
src/modules/leads/dto/lead-catalog-query.dto.ts  7 code / 8 physical
src/modules/leads/dto/lead-classification.dto.ts  7 code / 9 physical
src/modules/leads/dto/lead-qualification.dto.ts  45 code / 55 physical
src/modules/leads/dto/lead-response.dto.ts  53 code / 55 physical
src/modules/leads/dto/public-inquiry.dto.ts  35 code / 45 physical
src/modules/leads/dto/query-leads.dto.ts  87 code / 107 physical
src/modules/leads/dto/update-lead.dto.ts  141 code / 178 physical
src/modules/leads/lead-activities.service.ts  69 code / 87 physical
src/modules/leads/lead-assignment.service.ts  105 code / 120 physical
src/modules/leads/lead-catalog.service.ts  116 code / 125 physical
src/modules/leads/lead-code.service.ts  28 code / 38 physical
src/modules/leads/lead-date.util.ts  30 code / 54 physical
src/modules/leads/lead-enquiry.ts  40 code / 46 physical
src/modules/leads/lead-followups.service.ts  144 code / 175 physical
src/modules/leads/lead-imports.service.ts  91 code / 94 physical
src/modules/leads/lead-phone.util.ts  39 code / 62 physical
src/modules/leads/lead-pipeline-queries.ts  157 code / 186 physical
src/modules/leads/lead-pipeline.service.ts  123 code / 148 physical
src/modules/leads/lead-reads.service.ts  166 code / 199 physical
src/modules/leads/lead-sources.service.ts  130 code / 149 physical
src/modules/leads/lead-writes.service.ts  222 code / 235 physical
src/modules/leads/leads-activity.controller.ts  116 code / 122 physical
src/modules/leads/leads-catalog.controller.ts  22 code / 25 physical
src/modules/leads/leads-import-export.controller.ts  43 code / 47 physical
src/modules/leads/leads-pipeline.controller.ts  40 code / 44 physical
src/modules/leads/leads-public.controller.ts  23 code / 30 physical
src/modules/leads/leads.controller.ts  209 code / 220 physical
src/modules/leads/leads.module.ts  61 code / 63 physical
src/modules/leads/leads.service.spec.ts  58 code / 72 physical  †
src/modules/leads/leads.service.ts  41 code / 51 physical
```

#### `leave`

```text
src/modules/leave/dto/adjust-leave-balance.dto.ts  47 code / 53 physical
src/modules/leave/dto/apply-leave-request.dto.ts  69 code / 78 physical
src/modules/leave/dto/create-cancellation-request.dto.ts  18 code / 20 physical
src/modules/leave/dto/create-holiday.dto.ts  71 code / 80 physical
src/modules/leave/dto/create-leave-type.dto.ts  158 code / 179 physical
src/modules/leave/dto/create-policy-version.dto.ts  130 code / 147 physical
src/modules/leave/dto/create-weekly-off-policy.dto.ts  83 code / 94 physical
src/modules/leave/dto/query-leave.dto.ts  144 code / 173 physical
src/modules/leave/dto/review-cancellation-request.dto.ts  27 code / 30 physical
src/modules/leave/dto/review-leave-request.dto.ts  27 code / 30 physical
src/modules/leave/dto/sync-google-holidays.dto.ts  35 code / 38 physical
src/modules/leave/dto/update-holiday.dto.ts  79 code / 88 physical
src/modules/leave/dto/update-leave-type.dto.ts  46 code / 52 physical
src/modules/leave/leave-apply-leave-request.ts  242 code / 294 physical
src/modules/leave/leave-balance-adjustment.spec.ts  51 code / 60 physical  †
src/modules/leave/leave-calendar-rules.ts  15 code / 17 physical
src/modules/leave/leave-cancel-leave-request.ts  120 code / 144 physical
src/modules/leave/leave-cancellation.spec.ts  131 code / 152 physical  †
src/modules/leave/leave-create-leave-type.ts  232 code / 282 physical
src/modules/leave/leave-delete-holiday.ts  149 code / 194 physical
src/modules/leave/leave-get-holidays.ts  243 code / 286 physical
src/modules/leave/leave-get-leave-requests.ts  196 code / 231 physical
src/modules/leave/leave-requests-1.spec.ts  200 code / 226 physical  †
src/modules/leave/leave-requests-2.spec.ts  75 code / 87 physical  †
src/modules/leave/leave-review-cancellation-request.ts  231 code / 278 physical
src/modules/leave/leave-review-leave-request.ts  184 code / 227 physical
src/modules/leave/leave-review.spec.ts  153 code / 168 physical  †
src/modules/leave/leave-service-test-fixture.ts  98 code / 104 physical
src/modules/leave/leave.controller.ts  419 code / 467 physical  *
src/modules/leave/leave.module.ts  23 code / 24 physical
src/modules/leave/leave.service.spec.ts  77 code / 102 physical  †
src/modules/leave/leave.service.ts  47 code / 52 physical
src/modules/leave/leave.utils.ts  104 code / 141 physical
```

#### `notifications`

```text
src/modules/notifications/notification-channels.ts  18 code / 20 physical
src/modules/notifications/notification-config-input.ts  69 code / 76 physical
src/modules/notifications/notification-config.ts  184 code / 207 physical
src/modules/notifications/notification-envelope.ts  83 code / 89 physical
src/modules/notifications/notification-events.ts  88 code / 94 physical
src/modules/notifications/notification-history.ts  73 code / 76 physical
src/modules/notifications/notification-inbox.ts  113 code / 123 physical
src/modules/notifications/notification-ingest.ts  83 code / 87 physical
src/modules/notifications/notification-leases.ts  74 code / 81 physical
src/modules/notifications/notification-recipients.ts  121 code / 129 physical
src/modules/notifications/notification-record-access.ts  105 code / 114 physical
src/modules/notifications/notification-records.ts  132 code / 138 physical
src/modules/notifications/notification-reminder-sources.ts  93 code / 102 physical
src/modules/notifications/notification-reminders.ts  59 code / 64 physical
src/modules/notifications/notification-retention.ts  41 code / 45 physical
src/modules/notifications/notification-worker.ts  112 code / 119 physical
src/modules/notifications/notifications.controller.ts  70 code / 95 physical
src/modules/notifications/notifications.module.ts  39 code / 40 physical
```

#### `payments`

```text
src/modules/payments/bank-recon-helpers.ts  37 code / 39 physical
src/modules/payments/bank-reconciliation.ts  274 code / 295 physical
src/modules/payments/bank-statement-parser.ts  212 code / 232 physical
src/modules/payments/financial-periods.guard.ts  24 code / 31 physical
src/modules/payments/financial-periods.ts  134 code / 142 physical
src/modules/payments/payment-access.ts  158 code / 177 physical
src/modules/payments/payment-allocations.ts  273 code / 295 physical
src/modules/payments/payment-approval-round.ts  44 code / 49 physical
src/modules/payments/payment-cheque-hold.ts  77 code / 82 physical
src/modules/payments/payment-collection-read.ts  206 code / 218 physical
src/modules/payments/payment-draft-edit.ts  258 code / 274 physical
src/modules/payments/payment-exports.ts  121 code / 130 physical
src/modules/payments/payment-gateway-contract.ts  37 code / 50 physical
src/modules/payments/payment-gateway.ts  248 code / 266 physical
src/modules/payments/payment-gst-context.ts  94 code / 96 physical
src/modules/payments/payment-gst-helpers.ts  248 code / 267 physical
src/modules/payments/payment-gst.ts  265 code / 286 physical
src/modules/payments/payment-invoice-gst.ts  53 code / 57 physical
src/modules/payments/payment-lifecycle.ts  212 code / 224 physical
src/modules/payments/payment-parties.ts  83 code / 87 physical
src/modules/payments/payment-permissions.ts  39 code / 41 physical
src/modules/payments/payment-policy.ts  146 code / 155 physical
src/modules/payments/payment-reads.ts  246 code / 258 physical
src/modules/payments/payment-receipt-sharing.ts  129 code / 139 physical
src/modules/payments/payment-receipts.ts  273 code / 294 physical
src/modules/payments/payment-refunds.ts  187 code / 202 physical
src/modules/payments/payment-reminders.ts  67 code / 74 physical
src/modules/payments/payment-report-attribution.ts  184 code / 204 physical
src/modules/payments/payment-report-period.ts  30 code / 35 physical
src/modules/payments/payment-reports.ts  117 code / 127 physical
src/modules/payments/payment-restriction-lines.ts  60 code / 63 physical
src/modules/payments/payment-restrictions.guard.ts  124 code / 141 physical
src/modules/payments/payment-reversals.ts  231 code / 246 physical
src/modules/payments/payment-statements.ts  168 code / 180 physical
src/modules/payments/payment-values.ts  68 code / 77 physical
src/modules/payments/payments-math-gst.spec.ts  176 code / 202 physical  †
src/modules/payments/payments-ops.controller.ts  145 code / 191 physical
src/modules/payments/payments.controller.ts  105 code / 119 physical
src/modules/payments/payments.module.ts  61 code / 62 physical
src/modules/payments/public-payments.controller.ts  51 code / 56 physical
src/modules/payments/stipend-disbursements.ts  221 code / 236 physical
```

#### `permissions`

```text
src/modules/permissions/dto/create-permission.dto.ts  61 code / 67 physical
src/modules/permissions/dto/permission-query.dto.ts  40 code / 46 physical
src/modules/permissions/dto/update-permission.dto.ts  39 code / 43 physical
src/modules/permissions/permissions.controller.ts  139 code / 147 physical
src/modules/permissions/permissions.module.ts  13 code / 15 physical
src/modules/permissions/permissions.service.spec.ts  104 code / 122 physical  †
src/modules/permissions/permissions.service.ts  170 code / 220 physical
```

#### `projects`

```text
src/modules/projects/execution-audit.ts  9 code / 10 physical
src/modules/projects/execution-integrity.spec.ts  28 code / 31 physical  †
src/modules/projects/execution-permissions.ts  27 code / 27 physical
src/modules/projects/project-access.ts  77 code / 88 physical
src/modules/projects/project-commercial-values.ts  4 code / 5 physical
src/modules/projects/project-commercial.ts  136 code / 142 physical
src/modules/projects/project-core.module.ts  7 code / 8 physical
src/modules/projects/project-costing.ts  169 code / 178 physical
src/modules/projects/project-deliverables.ts  81 code / 86 physical
src/modules/projects/project-documents.controller.ts  97 code / 106 physical
src/modules/projects/project-input.ts  29 code / 33 physical
src/modules/projects/project-lifecycle.ts  106 code / 111 physical
src/modules/projects/project-lookups.ts  81 code / 84 physical
src/modules/projects/project-milestones.ts  133 code / 142 physical
src/modules/projects/project-overview.ts  49 code / 52 physical
src/modules/projects/project-progress.ts  6 code / 7 physical
src/modules/projects/project-team.ts  53 code / 57 physical
src/modules/projects/projects.controller.ts  111 code / 137 physical
src/modules/projects/projects.module.ts  33 code / 34 physical
src/modules/projects/projects.service.ts  163 code / 175 physical
src/modules/projects/task-execution.ts  148 code / 159 physical
src/modules/projects/work-context.ts  96 code / 103 physical
src/modules/projects/work-intervals.ts  46 code / 52 physical
src/modules/projects/work-logs.controller.ts  56 code / 70 physical
src/modules/projects/work-logs.ts  168 code / 177 physical
src/modules/projects/work-timers.ts  126 code / 134 physical
```

#### `proposals`

```text
src/modules/proposals/proposal-access.ts  59 code / 65 physical
src/modules/proposals/proposal-attachments.controller.ts  65 code / 69 physical
src/modules/proposals/proposal-content.ts  35 code / 37 physical
src/modules/proposals/proposal-lookups.ts  38 code / 40 physical
src/modules/proposals/proposal-snapshots.ts  29 code / 31 physical
src/modules/proposals/proposals.controller.ts  39 code / 50 physical
src/modules/proposals/proposals.module.ts  20 code / 21 physical
src/modules/proposals/proposals.service.ts  187 code / 198 physical
```

#### `quotations`

```text
src/modules/quotations/quotation-access.ts  58 code / 68 physical
src/modules/quotations/quotation-approval.spec.ts  34 code / 38 physical  †
src/modules/quotations/quotation-approval.ts  75 code / 84 physical
src/modules/quotations/quotation-calculation.spec.ts  74 code / 83 physical  †
src/modules/quotations/quotation-calculation.ts  135 code / 146 physical
src/modules/quotations/quotation-costs.service.ts  62 code / 66 physical
src/modules/quotations/quotation-documents.controller.ts  83 code / 90 physical
src/modules/quotations/quotation-draft.ts  81 code / 85 physical
src/modules/quotations/quotation-drafts.service.ts  85 code / 92 physical
src/modules/quotations/quotation-history.ts  17 code / 18 physical
src/modules/quotations/quotation-input.ts  51 code / 57 physical
src/modules/quotations/quotation-items.ts  152 code / 161 physical
src/modules/quotations/quotation-lifecycle.service.ts  162 code / 170 physical
src/modules/quotations/quotation-lookups.service.ts  69 code / 72 physical
src/modules/quotations/quotation-permissions.ts  18 code / 18 physical
src/modules/quotations/quotation-reads.service.ts  177 code / 183 physical
src/modules/quotations/quotation-rules.controller.ts  27 code / 33 physical
src/modules/quotations/quotation-rules.service.ts  70 code / 76 physical
src/modules/quotations/quotation-snapshot.ts  60 code / 65 physical
src/modules/quotations/quotation-sources.ts  78 code / 86 physical
src/modules/quotations/quotation-tax.ts  55 code / 62 physical
src/modules/quotations/quotation-transactions.ts  22 code / 25 physical
src/modules/quotations/quotation.controller.ts  62 code / 75 physical
src/modules/quotations/quotation.module.ts  33 code / 34 physical
```

#### `roles`

```text
src/modules/roles/dto/assign-permissions.dto.ts  19 code / 21 physical
src/modules/roles/dto/create-role.dto.ts  57 code / 62 physical
src/modules/roles/dto/permission-assignment-item.dto.ts  20 code / 23 physical
src/modules/roles/dto/role-query.dto.ts  44 code / 50 physical
src/modules/roles/dto/update-role.dto.ts  39 code / 43 physical
src/modules/roles/roles.controller.ts  225 code / 236 physical
src/modules/roles/roles.module.ts  13 code / 15 physical
src/modules/roles/roles.service.spec.ts  348 code / 406 physical  †  *
src/modules/roles/roles.service.ts  479 code / 609 physical  *
```

#### `settings`

```text
src/modules/settings/commercial-tax-context.ts  31 code / 34 physical
src/modules/settings/documents/document-numbering.ts  121 code / 134 physical
src/modules/settings/documents/document-permissions.ts  4 code / 4 physical
src/modules/settings/documents/document-preferences.ts  95 code / 104 physical
src/modules/settings/documents/document-settings.controller.ts  67 code / 77 physical
src/modules/settings/finance-settings.ts  162 code / 171 physical
src/modules/settings/organization-settings.ts  175 code / 187 physical
src/modules/settings/settings-brand.controller.ts  52 code / 62 physical
src/modules/settings/settings-branding.ts  145 code / 157 physical
src/modules/settings/settings-input.ts  58 code / 69 physical
src/modules/settings/settings-permissions.ts  9 code / 9 physical
src/modules/settings/settings-secrets.ts  43 code / 48 physical
src/modules/settings/settings-store.ts  68 code / 76 physical
src/modules/settings/settings.controller.ts  111 code / 138 physical
src/modules/settings/settings.module.ts  23 code / 24 physical
src/modules/settings/tax-settings.ts  179 code / 192 physical
```

#### `support`

```text
src/modules/support/support-access.ts  63 code / 70 physical
src/modules/support/support-attachments.ts  63 code / 68 physical
src/modules/support/support-conversation.ts  61 code / 68 physical
src/modules/support/support-events.ts  18 code / 19 physical
src/modules/support/support-input.ts  59 code / 81 physical
src/modules/support/support-lifecycle.ts  27 code / 30 physical
src/modules/support/support-links.ts  179 code / 195 physical
src/modules/support/support-permissions.ts  15 code / 15 physical
src/modules/support/support-reads.ts  169 code / 181 physical
src/modules/support/support-references.ts  138 code / 143 physical
src/modules/support/support-settings.ts  98 code / 106 physical
src/modules/support/support-tickets.ts  166 code / 178 physical
src/modules/support/support-work.ts  100 code / 107 physical
src/modules/support/support.controller.ts  151 code / 189 physical
src/modules/support/support.module.ts  34 code / 35 physical
```

#### `tasks`

```text
src/modules/tasks/dto/approve-task-review.dto.ts  24 code / 27 physical
src/modules/tasks/dto/assign-task.dto.ts  21 code / 24 physical
src/modules/tasks/dto/create-task-attachment.dto.ts  52 code / 58 physical
src/modules/tasks/dto/create-task-comment.dto.ts  28 code / 32 physical
src/modules/tasks/dto/create-task-tag.dto.ts  22 code / 25 physical
src/modules/tasks/dto/create-task.dto.ts  122 code / 135 physical
src/modules/tasks/dto/pause-task-timer.dto.ts  38 code / 42 physical
src/modules/tasks/dto/play-task-timer.dto.ts  29 code / 33 physical
src/modules/tasks/dto/query-employee-performance-report.dto.ts  62 code / 69 physical
src/modules/tasks/dto/query-my-tasks.dto.ts  91 code / 101 physical
src/modules/tasks/dto/query-my-time-summary.dto.ts  18 code / 21 physical
src/modules/tasks/dto/query-overdue-tasks-report.dto.ts  82 code / 92 physical
src/modules/tasks/dto/query-review-summary-report.dto.ts  52 code / 59 physical
src/modules/tasks/dto/query-task-comments.dto.ts  26 code / 29 physical
src/modules/tasks/dto/query-task-dashboard.dto.ts  25 code / 29 physical
src/modules/tasks/dto/query-task-summary-report.dto.ts  76 code / 86 physical
src/modules/tasks/dto/query-task-time-entries.dto.ts  48 code / 54 physical
src/modules/tasks/dto/query-task-time-summary.dto.ts  25 code / 29 physical
src/modules/tasks/dto/query-tasks.dto.ts  153 code / 172 physical
src/modules/tasks/dto/query-working-hours-report.dto.ts  62 code / 69 physical
src/modules/tasks/dto/reject-task-review.dto.ts  21 code / 24 physical
src/modules/tasks/dto/request-changes.dto.ts  13 code / 15 physical
src/modules/tasks/dto/resume-task-timer.dto.ts  29 code / 33 physical
src/modules/tasks/dto/stop-task-timer.dto.ts  12 code / 14 physical
src/modules/tasks/dto/submit-task.dto.ts  22 code / 25 physical
src/modules/tasks/dto/task-execution.dto.ts  45 code / 55 physical
src/modules/tasks/dto/update-task-comment.dto.ts  13 code / 15 physical
src/modules/tasks/dto/update-task.dto.ts  134 code / 148 physical
src/modules/tasks/storage/clamav-scanner.service.spec.ts  174 code / 211 physical  †
src/modules/tasks/storage/clamav-scanner.service.ts  201 code / 257 physical
src/modules/tasks/storage/file-validation.utils.spec.ts  312 code / 384 physical  †  *
src/modules/tasks/storage/file-validation.utils.ts  421 code / 546 physical  *
src/modules/tasks/storage/local-storage.provider.spec.ts  58 code / 77 physical  †
src/modules/tasks/storage/local-storage.provider.ts  190 code / 257 physical
src/modules/tasks/storage/media-storage.service.ts  545 code / 652 physical  *
src/modules/tasks/storage/multer-task-attachment.config.ts  28 code / 34 physical
src/modules/tasks/storage/storage-provider.interface.ts  20 code / 59 physical
src/modules/tasks/storage/tasks-storage-reconciliation.service.spec.ts  83 code / 103 physical  †
src/modules/tasks/storage/tasks-storage-reconciliation.service.ts  188 code / 225 physical
src/modules/tasks/task-code.service.spec.ts  68 code / 81 physical  †
src/modules/tasks/task-code.service.ts  28 code / 38 physical
src/modules/tasks/task-time.utils.spec.ts  84 code / 106 physical  †
src/modules/tasks/task-time.utils.ts  69 code / 106 physical
src/modules/tasks/task-timer-auto-pause.module.ts  9 code / 11 physical
src/modules/tasks/task-timer-auto-pause.service.spec.ts  94 code / 114 physical  †
src/modules/tasks/task-timer-auto-pause.service.ts  142 code / 172 physical
src/modules/tasks/tasks-build-actor-context.ts  44 code / 59 physical
src/modules/tasks/tasks-create-task.ts  236 code / 276 physical
src/modules/tasks/tasks-find-tasks.ts  250 code / 294 physical
src/modules/tasks/tasks-get-task-history.ts  109 code / 139 physical
src/modules/tasks/tasks-reassign-task.ts  237 code / 295 physical
src/modules/tasks/tasks-reports.service.spec.ts  236 code / 273 physical  †
src/modules/tasks/tasks-reports.service.ts  1626 code / 1911 physical  *
src/modules/tasks/tasks-service-test-fixture.ts  90 code / 99 physical
src/modules/tasks/tasks-tags.spec.ts  54 code / 65 physical  †
src/modules/tasks/tasks-timer.service.spec.ts  434 code / 498 physical  †  *
src/modules/tasks/tasks-timer.service.ts  1018 code / 1207 physical  *
src/modules/tasks/tasks-update-task.ts  128 code / 149 physical
src/modules/tasks/tasks-visibility-and-workflow.spec.ts  94 code / 111 physical  †
src/modules/tasks/tasks-visibility.helper.spec.ts  208 code / 242 physical  †
src/modules/tasks/tasks-visibility.helper.ts  146 code / 181 physical
src/modules/tasks/tasks-workflow-build-actor-context.ts  168 code / 204 physical
src/modules/tasks/tasks-workflow-list-attachments.ts  189 code / 245 physical
src/modules/tasks/tasks-workflow-list-comments.ts  227 code / 276 physical
src/modules/tasks/tasks-workflow-request-changes-on-review.ts  209 code / 261 physical
src/modules/tasks/tasks-workflow-submit-task-for-review.ts  171 code / 212 physical
src/modules/tasks/tasks-workflow.service.spec.ts  435 code / 489 physical  †  *
src/modules/tasks/tasks-workflow.service.ts  66 code / 71 physical
src/modules/tasks/tasks.controller.ts  905 code / 974 physical  *
src/modules/tasks/tasks.module.ts  51 code / 52 physical
src/modules/tasks/tasks.service.spec.ts  211 code / 238 physical  †
src/modules/tasks/tasks.service.ts  57 code / 62 physical
```

#### `training`

```text
src/modules/training/training-access.ts  85 code / 98 physical
src/modules/training/training-attendance.ts  174 code / 184 physical
src/modules/training/training-batches.controller.ts  97 code / 117 physical
src/modules/training/training-batches.ts  219 code / 230 physical
src/modules/training/training-commercial.ts  141 code / 152 physical
src/modules/training/training-conflicts.ts  62 code / 68 physical
src/modules/training/training-core.module.ts  6 code / 7 physical
src/modules/training/training-dates.ts  37 code / 42 physical
src/modules/training/training-documents.controller.ts  74 code / 80 physical
src/modules/training/training-enrollments.ts  209 code / 221 physical
src/modules/training/training-learning.ts  146 code / 155 physical
src/modules/training/training-operations.controller.ts  76 code / 91 physical
src/modules/training/training-payment-source.ts  22 code / 24 physical
src/modules/training/training-permissions.ts  18 code / 19 physical
src/modules/training/training-progress-projection.ts  84 code / 89 physical
src/modules/training/training-progress.ts  120 code / 126 physical
src/modules/training/training-queries.controller.ts  22 code / 26 physical
src/modules/training/training-queries.ts  125 code / 131 physical
src/modules/training/training-schedule.ts  185 code / 199 physical
src/modules/training/training-stipends.ts  163 code / 171 physical
src/modules/training/training-work-context.ts  115 code / 127 physical
src/modules/training/training.dto.ts  47 code / 59 physical
src/modules/training/training.module.ts  29 code / 30 physical
```

#### `users`

```text
src/modules/users/dto/assign-user-departments.dto.ts  50 code / 54 physical
src/modules/users/dto/assign-user-permissions.dto.ts  94 code / 101 physical
src/modules/users/dto/assign-user-roles.dto.ts  14 code / 16 physical
src/modules/users/dto/create-user.dto.ts  92 code / 102 physical
src/modules/users/dto/employee-profile.dto.ts  66 code / 74 physical
src/modules/users/dto/is-valid-user-profile.decorator.ts  47 code / 54 physical
src/modules/users/dto/restore-user.dto.ts  26 code / 30 physical
src/modules/users/dto/update-employee-profile.dto.ts  64 code / 69 physical
src/modules/users/dto/update-user-status.dto.ts  25 code / 28 physical
src/modules/users/dto/update-user.dto.ts  61 code / 67 physical
src/modules/users/dto/user-query.dto.ts  166 code / 183 physical
src/modules/users/users-add-and-remove-roles.spec.ts  210 code / 235 physical  †
src/modules/users/users-add-roles.ts  163 code / 197 physical
src/modules/users/users-create.ts  217 code / 260 physical
src/modules/users/users-creation-validation.spec.ts  121 code / 133 physical  †
src/modules/users/users-department-assignment.spec.ts  130 code / 146 physical  †
src/modules/users/users-details.spec.ts  191 code / 225 physical  †
src/modules/users/users-effective-permissions.spec.ts  201 code / 217 physical  †
src/modules/users/users-find-all.ts  252 code / 282 physical
src/modules/users/users-get-effective-permissions.ts  196 code / 225 physical
src/modules/users/users-legacy-client-creation.spec.ts  61 code / 68 physical  †
src/modules/users/users-lifecycle.spec.ts  216 code / 257 physical  †
src/modules/users/users-listing.spec.ts  206 code / 231 physical  †
src/modules/users/users-replace-departments.ts  226 code / 265 physical
src/modules/users/users-replace-permissions.spec.ts  154 code / 168 physical  †
src/modules/users/users-replace-roles.spec.ts  200 code / 222 physical  †
src/modules/users/users-resolve-actor-data-scope.ts  119 code / 159 physical
src/modules/users/users-restoration.spec.ts  126 code / 148 physical  †
src/modules/users/users-restore.ts  210 code / 260 physical
src/modules/users/users-routes-accounts.ts  260 code / 274 physical
src/modules/users/users-routes-assignments.ts  129 code / 135 physical
src/modules/users/users-routes-base.ts  6 code / 7 physical
src/modules/users/users-routes-lifecycle.ts  270 code / 282 physical
src/modules/users/users-service-test-fixture.ts  115 code / 125 physical
src/modules/users/users-update-status.ts  154 code / 194 physical
src/modules/users/users-update.ts  193 code / 241 physical
src/modules/users/users.controller.ts  10 code / 11 physical
src/modules/users/users.module.ts  14 code / 16 physical
src/modules/users/users.service.spec.ts  227 code / 253 physical  †
src/modules/users/users.service.ts  44 code / 49 physical
```

#### `test`

```text
test/app.e2e-spec.ts  24 code / 29 physical  †
test/attendance-phase6-2-1.e2e-spec.ts  161 code / 188 physical  †
test/attendance-phase6-2-2.e2e-spec.ts  14 code / 15 physical  †
test/attendance-phase6-2-2/cases-1.ts  139 code / 164 physical
test/attendance-phase6-2-2/employee-data-scope-self-view-permissions.ts  29 code / 36 physical
test/attendance-phase6-2-2/fixture.ts  19 code / 20 physical
test/attendance-phase6-2-2/shift-assignment-mathematical-non-overlap-validation.ts  118 code / 143 physical
test/attendance-phase6-2-2/shift-assignment-updates-safe-deletion-lifecycle.ts  55 code / 68 physical
test/attendance-phase6-2-2/shift-definition-crud-nested-break-policy-validation.ts  157 code / 177 physical
test/attendance-phase6-2-3.e2e-spec.ts  16 code / 17 physical  †
test/attendance-phase6-2-3/break-lifecycle-chronological-allocation.ts  96 code / 124 physical
test/attendance-phase6-2-3/check-in-check-out-single-session-lifecycle.ts  87 code / 103 physical
test/attendance-phase6-2-3/cleanup.ts  27 code / 28 physical
test/attendance-phase6-2-3/fixture.ts  22 code / 23 physical
test/attendance-phase6-2-3/multi-session-shift-support.ts  42 code / 53 physical
test/attendance-phase6-2-3/setup.ts  150 code / 169 physical
test/attendance-phase6-2-3/today-status-history-api-with-data-scopes.ts  40 code / 49 physical
test/attendance-phase6-2-4.e2e-spec.ts  16 code / 17 physical  †
test/attendance-phase6-2-4/attendance-status-reconciliation-snapshots.ts  140 code / 175 physical
test/attendance-phase6-2-4/break-allocation-complete-containment-engine-cases-1.ts  193 code / 233 physical
test/attendance-phase6-2-4/break-allocation-complete-containment-engine-cases-2.ts  111 code / 134 physical
test/attendance-phase6-2-4/break-allocation-complete-containment-engine.ts  9 code / 10 physical
test/attendance-phase6-2-4/cases-1.ts  155 code / 174 physical
test/attendance-phase6-2-4/fixture.ts  162 code / 176 physical
test/attendance-phase6-2-4/geometric-overtime-calculation-engine.ts  130 code / 166 physical
test/attendance-phase6-2-4/real-mysql-concurrency-lock-serialization.ts  155 code / 199 physical
test/attendance-phase6-2-4/working-sessions-aggregation-engine.ts  94 code / 118 physical
test/attendance-phase6-2-5.e2e-spec.ts  12 code / 13 physical  †
test/attendance-phase6-2-5/cases-1.ts  184 code / 208 physical
test/attendance-phase6-2-5/fixture.ts  21 code / 22 physical
test/attendance-phase6-2-5/overtime-request-lifecycle-cases-1.ts  175 code / 211 physical
test/attendance-phase6-2-5/overtime-request-lifecycle-cases-2.ts  173 code / 205 physical
test/attendance-phase6-2-5/overtime-request-lifecycle-state.ts  3 code / 3 physical
test/attendance-phase6-2-5/overtime-request-lifecycle.ts  11 code / 12 physical
test/attendance-phase6-2-5/real-mysql-concurrency-serialization.ts  102 code / 131 physical
test/attendance-phase6-2-5/wfh-request-lifecycle.ts  184 code / 223 physical
test/attendance-phase6-2-6.e2e-spec.ts  14 code / 15 physical  †
test/attendance-phase6-2-6/cases-1.ts  212 code / 240 physical
test/attendance-phase6-2-6/cleanup.ts  71 code / 72 physical
test/attendance-phase6-2-6/concurrency-lock-hierarchy-race-conditions-under-real-cases-1.ts  172 code / 196 physical
test/attendance-phase6-2-6/concurrency-lock-hierarchy-race-conditions-under-real-cases-2.ts  179 code / 207 physical
test/attendance-phase6-2-6/concurrency-lock-hierarchy-race-conditions-under-real.ts  9 code / 10 physical
test/attendance-phase6-2-6/employee-correction-request-workflow-cases-1.ts  197 code / 228 physical
test/attendance-phase6-2-6/employee-correction-request-workflow-cases-2.ts  172 code / 202 physical
test/attendance-phase6-2-6/employee-correction-request-workflow-cases-3.ts  111 code / 124 physical
test/attendance-phase6-2-6/employee-correction-request-workflow-state.ts  5 code / 5 physical
test/attendance-phase6-2-6/employee-correction-request-workflow.ts  13 code / 14 physical
test/attendance-phase6-2-6/fixture.ts  35 code / 37 physical
test/attendance-phase6-2-6/manager-hr-review-scope-enforcement-cases-1.ts  215 code / 254 physical
test/attendance-phase6-2-6/manager-hr-review-scope-enforcement-cases-2.ts  193 code / 234 physical
test/attendance-phase6-2-6/manager-hr-review-scope-enforcement-state.ts  5 code / 5 physical
test/attendance-phase6-2-6/manager-hr-review-scope-enforcement.ts  11 code / 12 physical
test/attendance-phase6-2-7.e2e-spec.ts  20 code / 21 physical  †
test/attendance-phase6-2-7/anomaly-identification-quarantine.ts  152 code / 174 physical
test/attendance-phase6-2-7/anomaly-resolution-dispute-workflow.ts  131 code / 153 physical
test/attendance-phase6-2-7/cases-1.ts  205 code / 231 physical
test/attendance-phase6-2-7/cleanup.ts  28 code / 30 physical
test/attendance-phase6-2-7/eod-reconciliation-core-cutoff-enforcement.ts  154 code / 178 physical
test/attendance-phase6-2-7/fixture.ts  56 code / 60 physical
test/attendance-phase6-2-7/idempotency-concurrency-safeguards.ts  157 code / 184 physical
test/attendance-phase6-2-7/querying-permissions-data-scopes.ts  90 code / 120 physical
test/attendance-phase6-2-7/targeted-audit-persistence-system-closure-force-auth-cases-1.ts  191 code / 232 physical
test/attendance-phase6-2-7/targeted-audit-persistence-system-closure-force-auth-cases-2.ts  166 code / 199 physical
test/attendance-phase6-2-7/targeted-audit-persistence-system-closure-force-auth.ts  9 code / 10 physical
test/attendance-phase6-2-8.e2e-spec.ts  12 code / 13 physical  †
test/attendance-phase6-2-8/cases-1.ts  212 code / 242 physical
test/attendance-phase6-2-8/cleanup.ts  19 code / 21 physical
test/attendance-phase6-2-8/fixture.ts  88 code / 94 physical
test/attendance-phase6-2-8/real-mysql-concurrency-verification-12-mandated-scenarios-cases-1.ts  147 code / 192 physical
test/attendance-phase6-2-8/real-mysql-concurrency-verification-12-mandated-scenarios-cases-2.ts  181 code / 213 physical
test/attendance-phase6-2-8/real-mysql-concurrency-verification-12-mandated-scenarios-cases-3.ts  195 code / 231 physical
test/attendance-phase6-2-8/real-mysql-concurrency-verification-12-mandated-scenarios.ts  11 code / 12 physical
test/attendance-phase6-2-8/subsystem-wide-api-integration-security-verification.ts  189 code / 234 physical
test/attendance-stage6-1-verification.e2e-spec.ts  445 code / 521 physical  †  *
test/auth-otp.e2e-spec.ts  162 code / 174 physical  †
test/catalog-assignments.e2e-spec.ts  152 code / 164 physical  †
test/catalog-media.e2e-spec.ts  81 code / 86 physical  †
test/catalog-mysql-dependencies.e2e-spec.ts  155 code / 163 physical  †
test/catalog-mysql-fixture.ts  78 code / 80 physical
test/catalog-mysql.e2e-spec.ts  222 code / 233 physical  †
test/client-management.e2e-spec.ts  131 code / 140 physical  †
test/commercial-browser.e2e-spec.ts  211 code / 216 physical  †
test/commercial-document-fixture.ts  36 code / 40 physical
test/commercial-document.e2e-spec.ts  184 code / 192 physical  †
test/course-catalog-mysql.e2e-spec.ts  258 code / 266 physical  †
test/course-mysql-fixture.ts  106 code / 107 physical
test/deal-conversion.e2e-spec.ts  99 code / 106 physical  †
test/deal-fixture.ts  74 code / 76 physical
test/deal-integration-phase88.e2e-spec.ts  34 code / 36 physical  †
test/deal-management.e2e-spec.ts  101 code / 105 physical  †
test/demo-data-smoke.e2e-spec.ts  30 code / 31 physical  †
test/demo-data-smoke/accounts-role-emp043-kavita-menon-access.ts  26 code / 32 physical
test/demo-data-smoke/admin-a001-vikram-singhal-access.ts  29 code / 36 physical
test/demo-data-smoke/cases-1.ts  44 code / 50 physical
test/demo-data-smoke/client-cli001-alok-verma-access-isolation.ts  45 code / 54 physical
test/demo-data-smoke/demo-fixtures.ts  101 code / 103 physical
test/demo-data-smoke/department-level-data-isolation.ts  23 code / 30 physical
test/demo-data-smoke/developer-emp030-karthik-raman-access.ts  52 code / 62 physical
test/demo-data-smoke/employee-self-service-access-emp033-priya-sundaram.ts  35 code / 45 physical
test/demo-data-smoke/fixture.ts  45 code / 50 physical
test/demo-data-smoke/hr-role-emp037-sunita-rao-access.ts  43 code / 53 physical
test/demo-data-smoke/inactive-test-user-block-emp001.ts  39 code / 46 physical
test/demo-data-smoke/project-manager-emp027-rajesh-sharma-access.ts  36 code / 45 physical
test/demo-data-smoke/sales-role-emp040-amit-deshmukh-access.ts  39 code / 46 physical
test/demo-data-smoke/super-admin-sa001-access.ts  53 code / 64 physical
test/demo-data-smoke/support-role-emp046-arjun-pillai-access.ts  39 code / 47 physical
test/document-settings-browser.e2e-spec.ts  86 code / 88 physical  †
test/document-settings.e2e-spec.ts  173 code / 184 physical  †
test/e2e/browser-build.cjs  25 code / 27 physical
test/e2e/database.cjs  73 code / 76 physical
test/e2e/isolation.cjs  54 code / 57 physical
test/e2e/legacy-fixtures.ts  210 code / 220 physical
test/e2e/mail.cjs  17 code / 21 physical
test/e2e/phase88-browser-metrics.ts  90 code / 93 physical
test/e2e/phase88-browser-server.ts  59 code / 61 physical
test/e2e/run.cjs  104 code / 109 physical
test/e2e/session-fixtures.ts  64 code / 67 physical
test/e2e/settings-browser-fixture.ts  68 code / 70 physical
test/execution-browser-helpers.ts  60 code / 67 physical
test/execution-fixture.ts  45 code / 47 physical
test/internship-catalog.e2e-spec.ts  82 code / 87 physical  †
test/lead-classification.e2e-spec.ts  213 code / 226 physical  †
test/lead-expansion.e2e-spec.ts  60 code / 64 physical  †
test/lead-regression/activities.ts  80 code / 93 physical
test/lead-regression/context.ts  14 code / 15 physical
test/lead-regression/crud.ts  192 code / 228 physical
test/lead-regression/pipeline.ts  105 code / 122 physical
test/lead-regression/scope.ts  68 code / 81 physical
test/lead-regression/selection.ts  27 code / 28 physical
test/lead-regression/sources.ts  102 code / 114 physical
test/leads-e2e-spec.ts  117 code / 137 physical  †
test/leave-compatibility.e2e-spec.ts  58 code / 60 physical  †
test/phase111-browser.e2e-spec.ts  215 code / 220 physical  †
test/phase111-change-orders.e2e-spec.ts  115 code / 118 physical  †
test/phase111-legacy-timer.e2e-spec.ts  42 code / 45 physical  †
test/phase111-projects-work.e2e-spec.ts  152 code / 160 physical  †
test/phase112-browser.e2e-spec.ts  152 code / 158 physical  †
test/phase112-fixture.ts  73 code / 75 physical
test/phase112-training.e2e-spec.ts  144 code / 152 physical  †
test/phase112-work-finance.e2e-spec.ts  100 code / 104 physical  †
test/phase12-adjustment-exports.e2e-spec.ts  104 code / 108 physical  †
test/phase12-billing.e2e-spec.ts  97 code / 102 physical  †
test/phase12-browser.e2e-spec.ts  189 code / 196 physical  †
test/phase12-fixture.ts  65 code / 67 physical
test/phase12-permissions.ts  5 code / 5 physical
test/phase12-rounding.e2e-spec.ts  40 code / 43 physical  †
test/phase12-schedule-recovery.e2e-spec.ts  63 code / 66 physical  †
test/phase13-browser-actions.ts  83 code / 92 physical
test/phase13-browser.e2e-spec.ts  225 code / 241 physical  †
test/phase13-coverage.e2e-spec.ts  189 code / 214 physical  †
test/phase13-final-approval.e2e-spec.ts  149 code / 161 physical  †
test/phase13-final-browser.e2e-spec.ts  98 code / 104 physical  †
test/phase13-final-recon.e2e-spec.ts  120 code / 125 physical  †
test/phase13-final-training.e2e-spec.ts  138 code / 152 physical  †
test/phase13-fixture.ts  83 code / 93 physical
test/phase13-ops.e2e-spec.ts  149 code / 181 physical  †
test/phase13-payments.e2e-spec.ts  174 code / 214 physical  †
test/phase13-qa-regressions.e2e-spec.ts  260 code / 295 physical  †
test/phase14-browser.e2e-spec.ts  232 code / 246 physical  †
test/phase14-fixture.ts  55 code / 57 physical
test/phase14-support.e2e-spec.ts  146 code / 152 physical  †
test/phase16-browser.e2e-spec.ts  129 code / 136 physical  †
test/phase16-financial-parity.e2e-spec.ts  65 code / 67 physical  †
test/phase16-insights.e2e-spec.ts  150 code / 156 physical  †
test/phase16-p3-benchmark.e2e-spec.ts  201 code / 227 physical  †
test/phase16-p3-navigation.e2e-spec.ts  80 code / 83 physical  †
test/phase16-p3-project.e2e-spec.ts  30 code / 32 physical  †
test/phase16-p3-sales.e2e-spec.ts  103 code / 106 physical  †
test/phase16-p3-volume.e2e-spec.ts  113 code / 116 physical  †
test/phase16-p5-financial-parity.e2e-spec.ts  112 code / 115 physical  †
test/phase16-p5-training-scale.e2e-spec.ts  134 code / 136 physical  †
test/phase16-p5-workforce-costing.e2e-spec.ts  95 code / 98 physical  †
test/phase16-support-parity.e2e-spec.ts  65 code / 68 physical  †
test/phase16-training-parity.e2e-spec.ts  60 code / 65 physical  †
test/phase83-fixture.ts  73 code / 75 physical
test/phase86-browser.e2e-spec.ts  98 code / 102 physical  †
test/phase88-browser.e2e-spec.ts  77 code / 79 physical  †
test/phase9c-accounts-browser.e2e-spec.ts  90 code / 93 physical  †
test/phase9c-accounts.e2e-spec.ts  171 code / 179 physical  †
test/quotation-acceptance.e2e-spec.ts  157 code / 163 physical  †
test/quotation-browser.e2e-spec.ts  75 code / 77 physical  †
test/quotation-commercial.e2e-spec.ts  96 code / 103 physical  †
test/quotation-fixture.ts  46 code / 49 physical
test/quotation-lifecycle.e2e-spec.ts  148 code / 157 physical  †
test/quotation-release-browser.e2e-spec.ts  78 code / 81 physical  †
test/quotation-release.e2e-spec.ts  105 code / 111 physical  †
test/settings-browser.e2e-spec.ts  137 code / 140 physical  †
test/settings.e2e-spec.ts  197 code / 207 physical  †
test/tasks-phase6-3-2.e2e-spec.ts  24 code / 25 physical  †
test/tasks-phase6-3-2/cases-1.ts  145 code / 176 physical
test/tasks-phase6-3-2/fixture.ts  65 code / 67 physical
test/tasks-phase6-3-2/real-mysql-concurrency-scenarios.ts  64 code / 83 physical
test/tasks-phase6-3-2/soft-delete-audit-history-endpoint.ts  61 code / 74 physical
test/tasks-phase6-3-2/tag-taxonomy-management-tasks-manage-tags.ts  43 code / 53 physical
test/tasks-phase6-3-2/task-creation-atomic-task-code-generation.ts  86 code / 99 physical
test/tasks-phase6-3-2/task-details-scope-security-boundaries.ts  69 code / 86 physical
test/tasks-phase6-3-2/task-field-updates-status-history.ts  80 code / 93 physical
test/tasks-phase6-3-2/task-listing-search-filters-and-pagination.ts  90 code / 108 physical
test/tasks-phase6-3-2/task-reassignment-history-tracking.ts  64 code / 76 physical
test/tasks-phase6-3-2/tasks-view-own-permission-access-consistency.ts  48 code / 60 physical
test/tasks-phase6-3-3.e2e-spec.ts  30 code / 31 physical  †
test/tasks-phase6-3-3/attendance-non-interference-verification.ts  15 code / 18 physical
test/tasks-phase6-3-3/automatic-task-switching-single-running-timer-rule.ts  44 code / 56 physical
test/tasks-phase6-3-3/cases-1.ts  170 code / 194 physical
test/tasks-phase6-3-3/concurrency-protection-real-mysql-row-locks-unique.ts  44 code / 55 physical
test/tasks-phase6-3-3/fixture.ts  73 code / 76 physical
test/tasks-phase6-3-3/logout-logout-all-auto-pause-integration.ts  105 code / 134 physical
test/tasks-phase6-3-3/logout-transaction-real-mysql-concurrency-integrity-cases-1.ts  148 code / 195 physical
test/tasks-phase6-3-3/logout-transaction-real-mysql-concurrency-integrity-cases-2.ts  49 code / 65 physical
test/tasks-phase6-3-3/logout-transaction-real-mysql-concurrency-integrity-state.ts  4 code / 4 physical
test/tasks-phase6-3-3/logout-transaction-real-mysql-concurrency-integrity.ts  11 code / 12 physical
test/tasks-phase6-3-3/pause-reason-rules-impersonation-prevention.ts  57 code / 68 physical
test/tasks-phase6-3-3/pause-resume-lifecycle-history-preservation.ts  49 code / 64 physical
test/tasks-phase6-3-3/play-task-timer-automatic-status-advance.ts  44 code / 58 physical
test/tasks-phase6-3-3/security-boundaries-cross-employee-isolation.ts  41 code / 54 physical
test/tasks-phase6-3-3/task-assignment-unassigned-drafts-data-scope-integrity.ts  121 code / 157 physical
test/tasks-phase6-3-3/tasktimepause-relationship-integrity-database-constraints.ts  121 code / 150 physical
test/tasks-phase6-3-3/time-calculations-daily-splits-across-asia-kolkata.ts  86 code / 110 physical
test/tasks-phase6-3-4.e2e-spec.ts  24 code / 25 physical  †
test/tasks-phase6-3-4/cases-1.ts  116 code / 140 physical
test/tasks-phase6-3-4/fixture.ts  71 code / 74 physical
test/tasks-phase6-3-4/multi-round-review-workflow-cycle.ts  74 code / 97 physical
test/tasks-phase6-3-4/review-rejection-explicit-reopening.ts  46 code / 55 physical
test/tasks-phase6-3-4/reviewer-authorization-anti-self-approval.ts  76 code / 90 physical
test/tasks-phase6-3-4/security-scopes-cross-department-isolation.ts  45 code / 58 physical
test/tasks-phase6-3-4/task-attachments.ts  93 code / 111 physical
test/tasks-phase6-3-4/task-comments-collaboration.ts  81 code / 100 physical
test/tasks-phase6-3-4/task-status-transition-machine.ts  119 code / 143 physical
test/tasks-phase6-3-4/task-submission-for-review.ts  187 code / 239 physical
test/tasks-phase6-3-4/timer-audit-trail-preservation.ts  81 code / 105 physical
test/tasks-phase6-3-5.e2e-spec.ts  28 code / 29 physical  †
test/tasks-phase6-3-5/admin-organization-dashboard-get-api-tasks-dashboard.ts  25 code / 30 physical
test/tasks-phase6-3-5/advanced-interval-calculation-historical-completion-denominator-verification-cases-1.ts  173 code / 223 physical
test/tasks-phase6-3-5/advanced-interval-calculation-historical-completion-denominator-verification-cases-2.ts  101 code / 122 physical
test/tasks-phase6-3-5/advanced-interval-calculation-historical-completion-denominator-verification-cases-3.ts  141 code / 170 physical
test/tasks-phase6-3-5/advanced-interval-calculation-historical-completion-denominator-verification.ts  11 code / 12 physical
test/tasks-phase6-3-5/cases-1.ts  167 code / 190 physical
test/tasks-phase6-3-5/client-account-isolation.ts  28 code / 34 physical
test/tasks-phase6-3-5/employee-personal-dashboard-get-api-tasks-dashboard.ts  80 code / 107 physical
test/tasks-phase6-3-5/employee-task-performance-report-get-api-tasks.ts  26 code / 31 physical
test/tasks-phase6-3-5/empty-dataset-handling.ts  16 code / 19 physical
test/tasks-phase6-3-5/fixture.ts  71 code / 74 physical
test/tasks-phase6-3-5/manager-team-dashboard-get-api-tasks-dashboard.ts  35 code / 43 physical
test/tasks-phase6-3-5/overdue-tasks-report-get-api-tasks-reports.ts  22 code / 26 physical
test/tasks-phase6-3-5/review-summary-report-get-api-tasks-reports.ts  55 code / 65 physical
test/tasks-phase6-3-5/task-summary-report-get-api-tasks-reports.ts  62 code / 77 physical
test/tasks-phase6-3-5/working-hours-report-get-api-tasks-reports.ts  63 code / 77 physical
test/tasks-phase6-3-6.e2e-spec.ts  20 code / 21 physical  †
test/tasks-phase6-3-6/access-scopes-client-isolation.ts  59 code / 77 physical
test/tasks-phase6-3-6/cases-1.ts  88 code / 115 physical
test/tasks-phase6-3-6/concurrency-protection-rescan-state-machine.ts  56 code / 74 physical
test/tasks-phase6-3-6/fixture.ts  143 code / 156 physical
test/tasks-phase6-3-6/hardened-archive-macro-validation-zero-disk-extraction.ts  73 code / 89 physical
test/tasks-phase6-3-6/malware-detection-secure-quarantine-lifecycle.ts  88 code / 110 physical
test/tasks-phase6-3-6/multipart-binary-upload-local-filesystem-storage.ts  156 code / 204 physical
test/tasks-phase6-3-6/security-filters-magic-bytes-path-traversal-size.ts  42 code / 52 physical
test/tasks-phase6-3-6/soft-deletion-crash-recovery-reconciliation.ts  94 code / 114 physical
test/user-lifecycle.e2e-spec.ts  18 code / 19 physical  †
test/user-lifecycle/authentication-profile-endpoint.ts  17 code / 20 physical
test/user-lifecycle/cases-1.ts  62 code / 76 physical
test/user-lifecycle/fixture.ts  9 code / 10 physical
test/user-lifecycle/status-change-soft-delete-and-restore-lifecycle.ts  50 code / 62 physical
test/user-lifecycle/unauthenticated-and-idor-protection.ts  19 code / 22 physical
test/user-lifecycle/user-creation-lifecycle.ts  62 code / 73 physical
test/user-lifecycle/user-listing-and-details.ts  25 code / 30 physical
test/user-lifecycle/user-updating-and-management.ts  72 code / 83 physical
```

Additional maintained test inputs are [`test/jest-e2e.json`](../test/jest-e2e.json) and [`test/e2e/reference-data.json`](../test/e2e/reference-data.json). Relevant non-code architecture inputs are the [`prisma/schema.prisma`](../prisma/schema.prisma), [`nest-cli.json`](../nest-cli.json), [`tsconfig.json`](../tsconfig.json), [`tsconfig.build.json`](../tsconfig.build.json), [`oxlint.json`](../oxlint.json) and [`package.json`](../package.json). Historical migration SQL is covered by the ledger check.

## Appendix B — Cross-boundary imports and circular components

The dependency table covers relative production imports and re-exports crossing the boundaries in Appendix A. A source example is included for every pair. Emitted edges use the project target and decorator metadata, which removes declarations referenced only as types.

| Source → destination | Source statements | Distinct emitted file pairs | Source example |
|---|---:|---:|---|
| admin-dashboard → auth | 2 | 2 | [`admin-dashboard.controller.ts` · 9](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L9) → [`jwt-auth.guard.ts`](../src/modules/auth/guards/jwt-auth.guard.ts) |
| admin-dashboard → database | 2 | 2 | [`admin-dashboard.module.ts` · 2](../src/modules/admin-dashboard/admin-dashboard.module.ts#L2) → [`database.module.ts`](../src/database/database.module.ts) |
| admin-dashboard → tasks | 1 | 1 | [`admin-dashboard.utils.ts` · 1](../src/modules/admin-dashboard/admin-dashboard.utils.ts#L1) → [`task-time.utils.ts`](../src/modules/tasks/task-time.utils.ts) |
| app → admin-dashboard | 1 | 1 | [`app.module.ts` · 25](../src/app.module.ts#L25) → [`admin-dashboard.module.ts`](../src/modules/admin-dashboard/admin-dashboard.module.ts) |
| app → attendance | 1 | 1 | [`app.module.ts` · 21](../src/app.module.ts#L21) → [`attendance.module.ts`](../src/modules/attendance/attendance.module.ts) |
| app → auth | 1 | 1 | [`app.module.ts` · 17](../src/app.module.ts#L17) → [`auth.module.ts`](../src/modules/auth/auth.module.ts) |
| app → billing | 1 | 1 | [`app.module.ts` · 4](../src/app.module.ts#L4) → [`billing.module.ts`](../src/modules/billing/billing.module.ts) |
| app → catalog | 1 | 1 | [`app.module.ts` · 28](../src/app.module.ts#L28) → [`catalog.module.ts`](../src/modules/catalog/catalog.module.ts) |
| app → clients | 1 | 1 | [`app.module.ts` · 29](../src/app.module.ts#L29) → [`client.module.ts`](../src/modules/clients/client.module.ts) |
| app → commercial-engagement | 1 | 1 | [`app.module.ts` · 30](../src/app.module.ts#L30) → [`commercial-engagement.module.ts`](../src/modules/commercial-engagement/commercial-engagement.module.ts) |
| app → common/audit | 1 | 1 | [`app.module.ts` · 15](../src/app.module.ts#L15) → [`audit.module.ts`](../src/common/audit/audit.module.ts) |
| app → common/email | 1 | 1 | [`app.module.ts` · 14](../src/app.module.ts#L14) → [`email.module.ts`](../src/common/email/email.module.ts) |
| app → common/filters | 1 | 1 | [`main.ts` · 7](../src/main.ts#L7) → [`http-exception.filter.ts`](../src/common/filters/http-exception.filter.ts) |
| app → common/interceptors | 1 | 1 | [`main.ts` · 8](../src/main.ts#L8) → [`transform.interceptor.ts`](../src/common/interceptors/transform.interceptor.ts) |
| app → common/services | 1 | 1 | [`app.module.ts` · 16](../src/app.module.ts#L16) → [`common-services.module.ts`](../src/common/services/common-services.module.ts) |
| app → database | 1 | 1 | [`app.module.ts` · 12](../src/app.module.ts#L12) → [`database.module.ts`](../src/database/database.module.ts) |
| app → deals | 1 | 1 | [`app.module.ts` · 24](../src/app.module.ts#L24) → [`deals.module.ts`](../src/modules/deals/deals.module.ts) |
| app → departments | 1 | 1 | [`app.module.ts` · 27](../src/app.module.ts#L27) → [`departments.module.ts`](../src/modules/departments/departments.module.ts) |
| app → health | 1 | 1 | [`app.module.ts` · 13](../src/app.module.ts#L13) → [`health.module.ts`](../src/health/health.module.ts) |
| app → insights | 1 | 1 | [`app.module.ts` · 1](../src/app.module.ts#L1) → [`insights.module.ts`](../src/modules/insights/insights.module.ts) |
| app → leads | 1 | 1 | [`app.module.ts` · 23](../src/app.module.ts#L23) → [`leads.module.ts`](../src/modules/leads/leads.module.ts) |
| app → leave | 1 | 1 | [`app.module.ts` · 26](../src/app.module.ts#L26) → [`leave.module.ts`](../src/modules/leave/leave.module.ts) |
| app → notifications | 1 | 1 | [`app.module.ts` · 2](../src/app.module.ts#L2) → [`notifications.module.ts`](../src/modules/notifications/notifications.module.ts) |
| app → payments | 1 | 1 | [`app.module.ts` · 5](../src/app.module.ts#L5) → [`payments.module.ts`](../src/modules/payments/payments.module.ts) |
| app → permissions | 1 | 1 | [`app.module.ts` · 18](../src/app.module.ts#L18) → [`permissions.module.ts`](../src/modules/permissions/permissions.module.ts) |
| app → projects | 1 | 1 | [`app.module.ts` · 32](../src/app.module.ts#L32) → [`projects.module.ts`](../src/modules/projects/projects.module.ts) |
| app → proposals | 1 | 1 | [`app.module.ts` · 33](../src/app.module.ts#L33) → [`proposals.module.ts`](../src/modules/proposals/proposals.module.ts) |
| app → quotations | 1 | 1 | [`app.module.ts` · 34](../src/app.module.ts#L34) → [`quotation.module.ts`](../src/modules/quotations/quotation.module.ts) |
| app → roles | 1 | 1 | [`app.module.ts` · 19](../src/app.module.ts#L19) → [`roles.module.ts`](../src/modules/roles/roles.module.ts) |
| app → settings | 1 | 1 | [`app.module.ts` · 35](../src/app.module.ts#L35) → [`settings.module.ts`](../src/modules/settings/settings.module.ts) |
| app → support | 1 | 1 | [`app.module.ts` · 3](../src/app.module.ts#L3) → [`support.module.ts`](../src/modules/support/support.module.ts) |
| app → tasks | 1 | 1 | [`app.module.ts` · 22](../src/app.module.ts#L22) → [`tasks.module.ts`](../src/modules/tasks/tasks.module.ts) |
| app → training | 1 | 1 | [`app.module.ts` · 31](../src/app.module.ts#L31) → [`training.module.ts`](../src/modules/training/training.module.ts) |
| app → users | 1 | 1 | [`app.module.ts` · 20](../src/app.module.ts#L20) → [`users.module.ts`](../src/modules/users/users.module.ts) |
| attendance → auth | 13 | 13 | [`attendance-correction.controller.ts` · 20](../src/modules/attendance/controllers/attendance-correction.controller.ts#L20) → [`jwt-auth.guard.ts`](../src/modules/auth/guards/jwt-auth.guard.ts) |
| attendance → common/audit | 8 | 8 | [`attendance-calculation.service.ts` · 7](../src/modules/attendance/services/attendance-calculation.service.ts#L7) → [`audit.service.ts`](../src/common/audit/audit.service.ts) |
| attendance → common/decorators | 6 | 6 | [`attendance-correction.controller.ts` · 22](../src/modules/attendance/controllers/attendance-correction.controller.ts#L22) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| attendance → common/guards | 6 | 6 | [`attendance-correction.controller.ts` · 21](../src/modules/attendance/controllers/attendance-correction.controller.ts#L21) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| attendance → database | 9 | 9 | [`attendance-access.service.ts` · 6](../src/modules/attendance/services/attendance-access.service.ts#L6) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| attendance → permissions | 1 | 1 | [`attendance.module.ts` · 7](../src/modules/attendance/attendance.module.ts#L7) → [`permissions.module.ts`](../src/modules/permissions/permissions.module.ts) |
| attendance → roles | 1 | 1 | [`attendance.module.ts` · 6](../src/modules/attendance/attendance.module.ts#L6) → [`roles.module.ts`](../src/modules/roles/roles.module.ts) |
| attendance → users | 7 | 7 | [`attendance-access.service.ts` · 7](../src/modules/attendance/services/attendance-access.service.ts#L7) → [`users.service.ts`](../src/modules/users/users.service.ts) |
| auth → common/audit | 3 | 3 | [`auth-service-test-fixture.ts` · 7](../src/modules/auth/auth-service-test-fixture.ts#L7) → [`audit.service.ts`](../src/common/audit/audit.service.ts) |
| auth → common/email | 2 | 2 | [`auth.module.ts` · 9](../src/modules/auth/auth.module.ts#L9) → [`email.module.ts`](../src/common/email/email.module.ts) |
| auth → common/services | 3 | 3 | [`auth-service-test-fixture.ts` · 8](../src/modules/auth/auth-service-test-fixture.ts#L8) → [`user-code.service.ts`](../src/common/services/user-code.service.ts) |
| auth → database | 5 | 5 | [`auth-service-test-fixture.ts` · 6](../src/modules/auth/auth-service-test-fixture.ts#L6) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| auth → tasks | 3 | 3 | [`auth-service-test-fixture.ts` · 9](../src/modules/auth/auth-service-test-fixture.ts#L9) → [`task-timer-auto-pause.service.ts`](../src/modules/tasks/services/task-timer-auto-pause.service.ts) |
| billing → auth | 6 | 6 | [`billing-sharing.controller.ts` · 5](../src/modules/billing/controllers/billing-sharing.controller.ts#L5) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| billing → catalog | 2 | 2 | [`billing-access.ts` · 3](../src/modules/billing/billing-access.ts#L3) → [`catalog-access.service.ts`](../src/modules/catalog/services/catalog-access.service.ts) |
| billing → clients | 3 | 3 | [`billing-access.ts` · 4](../src/modules/billing/billing-access.ts#L4) → [`client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) |
| billing → commercial-documents | 31 | 31 | [`billing-access.ts` · 5](../src/modules/billing/billing-access.ts#L5) → [`document-projection.ts`](../src/modules/commercial-documents/document-projection.ts) |
| billing → commercial-engagement | 2 | 2 | [`billing-sharing.ts` · 6](../src/modules/billing/billing-sharing.ts#L6) → [`document-links.service.ts`](../src/modules/commercial-engagement/services/document-links.service.ts) |
| billing → common/decorators | 2 | 2 | [`billing-sharing.controller.ts` · 3](../src/modules/billing/controllers/billing-sharing.controller.ts#L3) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| billing → common/email | 2 | 2 | [`billing-sharing.ts` · 3](../src/modules/billing/billing-sharing.ts#L3) → [`email.service.ts`](../src/common/email/email.service.ts) |
| billing → common/guards | 2 | 2 | [`billing-sharing.controller.ts` · 4](../src/modules/billing/controllers/billing-sharing.controller.ts#L4) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| billing → deals | 4 | 4 | [`billing-lookups.ts` · 4](../src/modules/billing/billing-lookups.ts#L4) → [`deal-access.service.ts`](../src/modules/deals/services/deal-access.service.ts) |
| billing → payments | 3 | 3 | [`billing-credit-release.ts` · 8](../src/modules/billing/billing-credit-release.ts#L8) → [`financial-periods.guard.ts`](../src/modules/payments/guards/financial-periods.guard.ts) |
| billing → projects | 8 | 8 | [`billing-lookups.ts` · 5](../src/modules/billing/billing-lookups.ts#L5) → [`project-access.ts`](../src/modules/projects/project-access.ts) |
| billing → quotations | 40 | 40 | [`billing-adjustments.ts` · 4](../src/modules/billing/billing-adjustments.ts#L4) → [`quotation-calculation.ts`](../src/modules/quotations/quotation-calculation.ts) |
| billing → settings | 64 | 36 | [`billing-adjustments.ts` · 6](../src/modules/billing/billing-adjustments.ts#L6) → [`document-numbering.ts`](../src/modules/settings/documents/document-numbering.ts) |
| billing → training | 5 | 5 | [`billing-lookups.ts` · 6](../src/modules/billing/billing-lookups.ts#L6) → [`training-access.ts`](../src/modules/training/training-access.ts) |
| catalog → auth | 22 | 21 | [`catalog-assignments.controller.ts` · 20](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L20) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| catalog → common/audit | 3 | 3 | [`catalog-persistence.service.ts` · 2](../src/modules/catalog/services/catalog-persistence.service.ts#L2) → [`audit.service.ts`](../src/common/audit/audit.service.ts) |
| catalog → common/decorators | 10 | 10 | [`catalog-assignments.controller.ts` · 15](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L15) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| catalog → common/guards | 10 | 10 | [`catalog-assignments.controller.ts` · 19](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L19) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| catalog → database | 3 | 1 | [`catalog-persistence.service.ts` · 3](../src/modules/catalog/services/catalog-persistence.service.ts#L3) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| catalog → tasks | 6 | 6 | [`catalog-media-files.ts` · 6](../src/modules/catalog/catalog-media-files.ts#L6) → [`clamav-scanner.service.ts`](../src/modules/tasks/storage/services/clamav-scanner.service.ts) |
| change-orders → auth | 3 | 3 | [`change-orders.controller.ts` · 2](../src/modules/change-orders/controllers/change-orders.controller.ts#L2) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| change-orders → clients | 3 | 3 | [`change-order-pricing.ts` · 3](../src/modules/change-orders/change-order-pricing.ts#L3) → [`client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) |
| change-orders → commercial-documents | 9 | 9 | [`change-order-access.ts` · 3](../src/modules/change-orders/change-order-access.ts#L3) → [`document-projection.ts`](../src/modules/commercial-documents/document-projection.ts) |
| change-orders → commercial-engagement | 1 | 1 | [`change-order-approvals.ts` · 5](../src/modules/change-orders/change-order-approvals.ts#L5) → [`acceptance-values.ts`](../src/modules/commercial-engagement/acceptance-values.ts) |
| change-orders → projects | 9 | 9 | [`change-order-access.ts` · 7](../src/modules/change-orders/change-order-access.ts#L7) → [`execution-permissions.ts`](../src/modules/projects/execution-permissions.ts) |
| change-orders → quotations | 10 | 10 | [`change-order-access.ts` · 4](../src/modules/change-orders/change-order-access.ts#L4) → [`quotation-input.ts`](../src/modules/quotations/quotation-input.ts) |
| change-orders → settings | 13 | 9 | [`change-order-access.ts` · 5](../src/modules/change-orders/change-order-access.ts#L5) → [`document-numbering.ts`](../src/modules/settings/documents/document-numbering.ts) |
| clients → auth | 5 | 5 | [`client-children.controller.ts` · 3](../src/modules/clients/controllers/client-children.controller.ts#L3) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| clients → catalog | 15 | 12 | [`client-access.service.ts` · 4](../src/modules/clients/services/client-access.service.ts#L4) → [`catalog-access.service.ts`](../src/modules/catalog/services/catalog-access.service.ts) |
| clients → common/audit | 1 | 1 | [`client-persistence.service.ts` · 2](../src/modules/clients/services/client-persistence.service.ts#L2) → [`audit.service.ts`](../src/common/audit/audit.service.ts) |
| clients → leads | 1 | 1 | [`client.service.ts` · 6](../src/modules/clients/services/client.service.ts#L6) → [`lead-phone.util.ts`](../src/modules/leads/utils/lead-phone.util.ts) |
| commercial-documents → auth | 3 | 3 | [`commercial-core.module.ts` · 3](../src/modules/commercial-documents/commercial-core.module.ts#L3) → [`auth.module.ts`](../src/modules/auth/auth.module.ts) |
| commercial-documents → database | 2 | 2 | [`commercial-core.module.ts` · 2](../src/modules/commercial-documents/commercial-core.module.ts#L2) → [`database.module.ts`](../src/database/database.module.ts) |
| commercial-documents → settings | 9 | 7 | [`commercial-core.module.ts` · 4](../src/modules/commercial-documents/commercial-core.module.ts#L4) → [`settings.module.ts`](../src/modules/settings/settings.module.ts) |
| commercial-documents → tasks | 5 | 5 | [`commercial-core.module.ts` · 5](../src/modules/commercial-documents/commercial-core.module.ts#L5) → [`tasks.module.ts`](../src/modules/tasks/tasks.module.ts) |
| commercial-engagement → auth | 6 | 6 | [`acceptance-evidence.controller.ts` · 4](../src/modules/commercial-engagement/controllers/acceptance-evidence.controller.ts#L4) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| commercial-engagement → change-orders | 3 | 3 | [`change-order-acceptance.ts` · 3](../src/modules/commercial-engagement/change-order-acceptance.ts#L3) → [`change-order-access.ts`](../src/modules/change-orders/change-order-access.ts) |
| commercial-engagement → commercial-documents | 24 | 24 | [`acceptance-evidence.controller.ts` · 6](../src/modules/commercial-engagement/controllers/acceptance-evidence.controller.ts#L6) → [`document-projection.ts`](../src/modules/commercial-documents/document-projection.ts) |
| commercial-engagement → common/email | 2 | 2 | [`commercial-communication.service.ts` · 2](../src/modules/commercial-engagement/services/commercial-communication.service.ts#L2) → [`email.service.ts`](../src/common/email/email.service.ts) |
| commercial-engagement → deals | 2 | 2 | [`commercial-engagement.module.ts` · 6](../src/modules/commercial-engagement/commercial-engagement.module.ts#L6) → [`deals.module.ts`](../src/modules/deals/deals.module.ts) |
| commercial-engagement → projects | 3 | 3 | [`change-order-acceptance.ts` · 8](../src/modules/commercial-engagement/change-order-acceptance.ts#L8) → [`execution-audit.ts`](../src/modules/projects/execution-audit.ts) |
| commercial-engagement → proposals | 2 | 2 | [`commercial-engagement.module.ts` · 7](../src/modules/commercial-engagement/commercial-engagement.module.ts#L7) → [`proposals.module.ts`](../src/modules/proposals/proposals.module.ts) |
| commercial-engagement → quotations | 17 | 17 | [`acceptance-evidence.controller.ts` · 9](../src/modules/commercial-engagement/controllers/acceptance-evidence.controller.ts#L9) → [`quotation-transactions.ts`](../src/modules/quotations/quotation-transactions.ts) |
| commercial-engagement → settings | 17 | 12 | [`acceptance-evidence.controller.ts` · 10](../src/modules/commercial-engagement/controllers/acceptance-evidence.controller.ts#L10) → [`settings-input.ts`](../src/modules/settings/settings-input.ts) |
| common/audit → database | 2 | 2 | [`audit.module.ts` · 3](../src/common/audit/audit.module.ts#L3) → [`database.module.ts`](../src/database/database.module.ts) |
| common/filters → common/interfaces | 1 | 0 | [`http-exception.filter.ts` · 11](../src/common/filters/http-exception.filter.ts#L11) → [`api-response.interface.ts`](../src/common/interfaces/api-response.interface.ts) |
| common/guards → common/decorators | 1 | 1 | [`permissions.guard.ts` · 10](../src/common/guards/permissions.guard.ts#L10) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| common/guards → database | 1 | 1 | [`permissions.guard.ts` · 9](../src/common/guards/permissions.guard.ts#L9) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| common/interceptors → common/interfaces | 1 | 0 | [`transform.interceptor.ts` · 10](../src/common/interceptors/transform.interceptor.ts#L10) → [`api-response.interface.ts`](../src/common/interfaces/api-response.interface.ts) |
| common/services → database | 2 | 2 | [`common-services.module.ts` · 3](../src/common/services/common-services.module.ts#L3) → [`database.module.ts`](../src/database/database.module.ts) |
| deals → auth | 5 | 5 | [`deals.controller.ts` · 5](../src/modules/deals/controllers/deals.controller.ts#L5) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| deals → catalog | 15 | 7 | [`deal-access.service.ts` · 3](../src/modules/deals/services/deal-access.service.ts#L3) → [`catalog-access.service.ts`](../src/modules/catalog/services/catalog-access.service.ts) |
| deals → clients | 12 | 10 | [`deal-access.service.ts` · 4](../src/modules/deals/services/deal-access.service.ts#L4) → [`client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) |
| deals → common/audit | 2 | 2 | [`deal-audit.service.ts` · 2](../src/modules/deals/services/deal-audit.service.ts#L2) → [`audit.service.ts`](../src/common/audit/audit.service.ts) |
| deals → common/decorators | 2 | 2 | [`deals.controller.ts` · 3](../src/modules/deals/controllers/deals.controller.ts#L3) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| deals → common/guards | 2 | 2 | [`deals.controller.ts` · 4](../src/modules/deals/controllers/deals.controller.ts#L4) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| deals → leads | 8 | 7 | [`deal-commercial.service.ts` · 5](../src/modules/deals/services/deal-commercial.service.ts#L5) → [`lead-catalog.service.ts`](../src/modules/leads/services/lead-catalog.service.ts) |
| departments → auth | 4 | 3 | [`departments.controller.ts` · 24](../src/modules/departments/controllers/departments.controller.ts#L24) → [`jwt-auth.guard.ts`](../src/modules/auth/guards/jwt-auth.guard.ts) |
| departments → common/audit | 2 | 2 | [`departments.module.ts` · 5](../src/modules/departments/departments.module.ts#L5) → [`audit.module.ts`](../src/common/audit/audit.module.ts) |
| departments → common/decorators | 1 | 1 | [`departments.controller.ts` · 26](../src/modules/departments/controllers/departments.controller.ts#L26) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| departments → common/guards | 1 | 1 | [`departments.controller.ts` · 25](../src/modules/departments/controllers/departments.controller.ts#L25) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| departments → database | 2 | 2 | [`departments.module.ts` · 4](../src/modules/departments/departments.module.ts#L4) → [`database.module.ts`](../src/database/database.module.ts) |
| insights → auth | 4 | 4 | [`insights.controller.ts` · 2](../src/modules/insights/controllers/insights.controller.ts#L2) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| insights → billing | 5 | 5 | [`insight-access.ts` · 3](../src/modules/insights/insight-access.ts#L3) → [`billing-access.ts`](../src/modules/billing/billing-access.ts) |
| insights → catalog | 1 | 1 | [`insight-access.ts` · 4](../src/modules/insights/insight-access.ts#L4) → [`catalog-access.service.ts`](../src/modules/catalog/services/catalog-access.service.ts) |
| insights → change-orders | 2 | 2 | [`insights.module.ts` · 4](../src/modules/insights/insights.module.ts#L4) → [`change-orders.module.ts`](../src/modules/change-orders/change-orders.module.ts) |
| insights → clients | 4 | 4 | [`insight-access.ts` · 5](../src/modules/insights/insight-access.ts#L5) → [`client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) |
| insights → commercial-documents | 11 | 11 | [`insights-export.ts` · 3](../src/modules/insights/insights-export.ts#L3) → [`commercial-pdf.service.ts`](../src/modules/commercial-documents/commercial-pdf.service.ts) |
| insights → database | 3 | 3 | [`dashboard.service.ts` · 2](../src/modules/insights/services/dashboard.service.ts#L2) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| insights → deals | 2 | 2 | [`insight-access.ts` · 6](../src/modules/insights/insight-access.ts#L6) → [`deal-access.service.ts`](../src/modules/deals/services/deal-access.service.ts) |
| insights → leads | 2 | 2 | [`insight-access.ts` · 7](../src/modules/insights/insight-access.ts#L7) → [`lead-reads.service.ts`](../src/modules/leads/services/lead-reads.service.ts) |
| insights → leave | 4 | 4 | [`personal-contributions.ts` · 1](../src/modules/insights/repositories/personal-contributions.ts#L1) → [`leave.utils.ts`](../src/modules/leave/leave.utils.ts) |
| insights → notifications | 6 | 5 | [`insights.module.ts` · 10](../src/modules/insights/insights.module.ts#L10) → [`notifications.module.ts`](../src/modules/notifications/notifications.module.ts) |
| insights → payments | 23 | 21 | [`insight-access.ts` · 8](../src/modules/insights/insight-access.ts#L8) → [`payment-access.ts`](../src/modules/payments/payment-access.ts) |
| insights → projects | 21 | 19 | [`dashboard.service.ts` · 4](../src/modules/insights/services/dashboard.service.ts#L4) → [`projects.service.ts`](../src/modules/projects/projects.service.ts) |
| insights → quotations | 12 | 12 | [`insight-access.ts` · 12](../src/modules/insights/insight-access.ts#L12) → [`quotation-access.ts`](../src/modules/quotations/quotation-access.ts) |
| insights → settings | 18 | 10 | [`dashboard.service.ts` · 5](../src/modules/insights/services/dashboard.service.ts#L5) → [`settings-input.ts`](../src/modules/settings/settings-input.ts) |
| insights → support | 4 | 4 | [`insight-access.ts` · 14](../src/modules/insights/insight-access.ts#L14) → [`support-access.ts`](../src/modules/support/support-access.ts) |
| insights → tasks | 3 | 3 | [`insight-access.ts` · 15](../src/modules/insights/insight-access.ts#L15) → [`tasks.service.ts`](../src/modules/tasks/tasks.service.ts) |
| insights → training | 11 | 9 | [`dashboard.service.ts` · 3](../src/modules/insights/services/dashboard.service.ts#L3) → [`training-progress.ts`](../src/modules/training/training-progress.ts) |
| insights → users | 2 | 2 | [`insight-access.ts` · 18](../src/modules/insights/insight-access.ts#L18) → [`users.service.ts`](../src/modules/users/users.service.ts) |
| leads → auth | 7 | 7 | [`leads-activity.controller.ts` · 19](../src/modules/leads/controllers/leads-activity.controller.ts#L19) → [`jwt-auth.guard.ts`](../src/modules/auth/guards/jwt-auth.guard.ts) |
| leads → catalog | 8 | 6 | [`lead-catalog-query.dto.ts` · 3](../src/modules/leads/dto/lead-catalog-query.dto.ts#L3) → [`catalog.dto.ts`](../src/modules/catalog/dto/catalog.dto.ts) |
| leads → common/audit | 3 | 3 | [`lead-assignment.service.ts` · 2](../src/modules/leads/services/lead-assignment.service.ts#L2) → [`audit.service.ts`](../src/common/audit/audit.service.ts) |
| leads → common/decorators | 5 | 5 | [`leads-activity.controller.ts` · 21](../src/modules/leads/controllers/leads-activity.controller.ts#L21) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| leads → common/guards | 5 | 5 | [`leads-activity.controller.ts` · 20](../src/modules/leads/controllers/leads-activity.controller.ts#L20) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| leads → database | 14 | 13 | [`lead-activities.service.ts` · 2](../src/modules/leads/services/lead-activities.service.ts#L2) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| leave → auth | 4 | 3 | [`leave.controller.ts` · 20](../src/modules/leave/leave.controller.ts#L20) → [`jwt-auth.guard.ts`](../src/modules/auth/guards/jwt-auth.guard.ts) |
| leave → common/audit | 3 | 3 | [`leave-service-test-fixture.ts` · 4](../src/modules/leave/leave-service-test-fixture.ts#L4) → [`audit.service.ts`](../src/common/audit/audit.service.ts) |
| leave → common/decorators | 1 | 1 | [`leave.controller.ts` · 22](../src/modules/leave/leave.controller.ts#L22) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| leave → common/guards | 1 | 1 | [`leave.controller.ts` · 21](../src/modules/leave/leave.controller.ts#L21) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| leave → database | 3 | 3 | [`leave-service-test-fixture.ts` · 3](../src/modules/leave/leave-service-test-fixture.ts#L3) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| leave → permissions | 1 | 1 | [`leave.module.ts` · 7](../src/modules/leave/leave.module.ts#L7) → [`permissions.module.ts`](../src/modules/permissions/permissions.module.ts) |
| leave → roles | 1 | 1 | [`leave.module.ts` · 6](../src/modules/leave/leave.module.ts#L6) → [`roles.module.ts`](../src/modules/roles/roles.module.ts) |
| leave → users | 1 | 1 | [`leave.module.ts` · 5](../src/modules/leave/leave.module.ts#L5) → [`users.module.ts`](../src/modules/users/users.module.ts) |
| notifications → auth | 3 | 3 | [`notifications.controller.ts` · 2](../src/modules/notifications/controllers/notifications.controller.ts#L2) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| notifications → billing | 3 | 3 | [`notification-recipients.ts` · 2](../src/modules/notifications/notification-recipients.ts#L2) → [`billing-access.ts`](../src/modules/billing/billing-access.ts) |
| notifications → catalog | 4 | 4 | [`notification-config.ts` · 4](../src/modules/notifications/notification-config.ts#L4) → [`catalog-access.service.ts`](../src/modules/catalog/services/catalog-access.service.ts) |
| notifications → clients | 2 | 2 | [`notification-record-access.ts` · 4](../src/modules/notifications/notification-record-access.ts#L4) → [`client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) |
| notifications → commercial-documents | 1 | 1 | [`notifications.controller.ts` · 4](../src/modules/notifications/controllers/notifications.controller.ts#L4) → [`commercial-privacy.interceptor.ts`](../src/modules/commercial-documents/interceptors/commercial-privacy.interceptor.ts) |
| notifications → commercial-engagement | 1 | 1 | [`notification-envelope.ts` · 3](../src/modules/notifications/notification-envelope.ts#L3) → [`document-links.service.ts`](../src/modules/commercial-engagement/services/document-links.service.ts) |
| notifications → common/email | 2 | 2 | [`notification-channels.ts` · 2](../src/modules/notifications/notification-channels.ts#L2) → [`email.service.ts`](../src/common/email/email.service.ts) |
| notifications → database | 7 | 7 | [`notification-config.ts` · 2](../src/modules/notifications/notification-config.ts#L2) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| notifications → deals | 2 | 2 | [`notification-record-access.ts` · 5](../src/modules/notifications/notification-record-access.ts#L5) → [`deal-access.service.ts`](../src/modules/deals/services/deal-access.service.ts) |
| notifications → leads | 2 | 2 | [`notification-record-access.ts` · 6](../src/modules/notifications/notification-record-access.ts#L6) → [`lead-reads.service.ts`](../src/modules/leads/services/lead-reads.service.ts) |
| notifications → leave | 1 | 1 | [`notification-record-access.ts` · 7](../src/modules/notifications/notification-record-access.ts#L7) → [`leave-review-leave-request.ts`](../src/modules/leave/leave-review-leave-request.ts) |
| notifications → payments | 5 | 5 | [`notification-recipients.ts` · 4](../src/modules/notifications/notification-recipients.ts#L4) → [`payment-access.ts`](../src/modules/payments/payment-access.ts) |
| notifications → projects | 4 | 4 | [`notification-record-access.ts` · 9](../src/modules/notifications/notification-record-access.ts#L9) → [`project-access.ts`](../src/modules/projects/project-access.ts) |
| notifications → quotations | 4 | 4 | [`notification-recipients.ts` · 5](../src/modules/notifications/notification-recipients.ts#L5) → [`quotation-approval.ts`](../src/modules/quotations/quotation-approval.ts) |
| notifications → settings | 18 | 8 | [`notification-config-input.ts` · 3](../src/modules/notifications/notification-config-input.ts#L3) → [`settings-input.ts`](../src/modules/settings/settings-input.ts) |
| notifications → support | 3 | 3 | [`notification-envelope.ts` · 5](../src/modules/notifications/notification-envelope.ts#L5) → [`support-links.ts`](../src/modules/support/support-links.ts) |
| notifications → training | 1 | 1 | [`notification-record-access.ts` · 15](../src/modules/notifications/notification-record-access.ts#L15) → [`training-access.ts`](../src/modules/training/training-access.ts) |
| payments → auth | 6 | 6 | [`payments-ops.controller.ts` · 6](../src/modules/payments/controllers/payments-ops.controller.ts#L6) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| payments → billing | 6 | 6 | [`payment-access.ts` · 3](../src/modules/payments/payment-access.ts#L3) → [`billing-access.ts`](../src/modules/billing/billing-access.ts) |
| payments → catalog | 2 | 2 | [`payment-access.ts` · 4](../src/modules/payments/payment-access.ts#L4) → [`catalog-access.service.ts`](../src/modules/catalog/services/catalog-access.service.ts) |
| payments → clients | 2 | 2 | [`payment-access.ts` · 5](../src/modules/payments/payment-access.ts#L5) → [`client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) |
| payments → commercial-documents | 33 | 31 | [`bank-reconciliation.ts` · 5](../src/modules/payments/bank-reconciliation.ts#L5) → [`document-projection.ts`](../src/modules/commercial-documents/document-projection.ts) |
| payments → commercial-engagement | 3 | 3 | [`payment-gateway.ts` · 5](../src/modules/payments/payment-gateway.ts#L5) → [`document-links.service.ts`](../src/modules/commercial-engagement/services/document-links.service.ts) |
| payments → common/decorators | 2 | 2 | [`payments-ops.controller.ts` · 4](../src/modules/payments/controllers/payments-ops.controller.ts#L4) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| payments → common/email | 3 | 3 | [`payment-receipt-sharing.ts` · 3](../src/modules/payments/payment-receipt-sharing.ts#L3) → [`email.service.ts`](../src/common/email/email.service.ts) |
| payments → common/guards | 2 | 2 | [`payments-ops.controller.ts` · 5](../src/modules/payments/controllers/payments-ops.controller.ts#L5) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| payments → projects | 1 | 1 | [`payments.module.ts` · 8](../src/modules/payments/payments.module.ts#L8) → [`project-core.module.ts`](../src/modules/projects/project-core.module.ts) |
| payments → quotations | 21 | 21 | [`bank-reconciliation.ts` · 6](../src/modules/payments/bank-reconciliation.ts#L6) → [`quotation-transactions.ts`](../src/modules/quotations/quotation-transactions.ts) |
| payments → settings | 68 | 35 | [`bank-reconciliation.ts` · 7](../src/modules/payments/bank-reconciliation.ts#L7) → [`settings-input.ts`](../src/modules/settings/settings-input.ts) |
| payments → training | 1 | 1 | [`payment-access.ts` · 8](../src/modules/payments/payment-access.ts#L8) → [`training-access.ts`](../src/modules/training/training-access.ts) |
| permissions → auth | 4 | 3 | [`permissions.controller.ts` · 24](../src/modules/permissions/controllers/permissions.controller.ts#L24) → [`jwt-auth.guard.ts`](../src/modules/auth/guards/jwt-auth.guard.ts) |
| permissions → common/audit | 2 | 2 | [`permissions.module.ts` · 5](../src/modules/permissions/permissions.module.ts#L5) → [`audit.module.ts`](../src/common/audit/audit.module.ts) |
| permissions → common/decorators | 1 | 1 | [`permissions.controller.ts` · 26](../src/modules/permissions/controllers/permissions.controller.ts#L26) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| permissions → common/guards | 1 | 1 | [`permissions.controller.ts` · 25](../src/modules/permissions/controllers/permissions.controller.ts#L25) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| permissions → database | 2 | 2 | [`permissions.module.ts` · 4](../src/modules/permissions/permissions.module.ts#L4) → [`database.module.ts`](../src/database/database.module.ts) |
| projects → auth | 7 | 7 | [`project-documents.controller.ts` · 5](../src/modules/projects/controllers/project-documents.controller.ts#L5) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| projects → billing | 1 | 1 | [`work-logs.ts` · 2](../src/modules/projects/work-logs.ts#L2) → [`billing-work-correction.ts`](../src/modules/billing/billing-work-correction.ts) |
| projects → catalog | 2 | 1 | [`project-access.ts` · 3](../src/modules/projects/project-access.ts#L3) → [`catalog-access.service.ts`](../src/modules/catalog/services/catalog-access.service.ts) |
| projects → clients | 8 | 8 | [`project-access.ts` · 4](../src/modules/projects/project-access.ts#L4) → [`client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) |
| projects → commercial-documents | 7 | 7 | [`project-commercial-values.ts` · 1](../src/modules/projects/project-commercial-values.ts#L1) → [`document-projection.ts`](../src/modules/commercial-documents/document-projection.ts) |
| projects → commercial-engagement | 1 | 1 | [`project-commercial.ts` · 7](../src/modules/projects/project-commercial.ts#L7) → [`acceptance-values.ts`](../src/modules/commercial-engagement/acceptance-values.ts) |
| projects → deals | 3 | 3 | [`project-commercial.ts` · 4](../src/modules/projects/project-commercial.ts#L4) → [`deal-access.service.ts`](../src/modules/deals/services/deal-access.service.ts) |
| projects → payments | 1 | 1 | [`project-lifecycle.ts` · 2](../src/modules/projects/project-lifecycle.ts#L2) → [`payment-restrictions.guard.ts`](../src/modules/payments/guards/payment-restrictions.guard.ts) |
| projects → quotations | 21 | 21 | [`project-commercial.ts` · 8](../src/modules/projects/project-commercial.ts#L8) → [`quotation-access.ts`](../src/modules/quotations/quotation-access.ts) |
| projects → settings | 37 | 20 | [`project-commercial.ts` · 10](../src/modules/projects/project-commercial.ts#L10) → [`settings-input.ts`](../src/modules/settings/settings-input.ts) |
| projects → tasks | 4 | 4 | [`projects.module.ts` · 9](../src/modules/projects/projects.module.ts#L9) → [`tasks.module.ts`](../src/modules/tasks/tasks.module.ts) |
| projects → training | 8 | 8 | [`project-core.module.ts` · 2](../src/modules/projects/project-core.module.ts#L2) → [`training-core.module.ts`](../src/modules/training/training-core.module.ts) |
| proposals → auth | 5 | 5 | [`proposal-attachments.controller.ts` · 4](../src/modules/proposals/controllers/proposal-attachments.controller.ts#L4) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| proposals → clients | 3 | 3 | [`proposal-access.ts` · 3](../src/modules/proposals/proposal-access.ts#L3) → [`client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) |
| proposals → commercial-documents | 10 | 10 | [`proposal-access.ts` · 8](../src/modules/proposals/proposal-access.ts#L8) → [`document-permissions.ts`](../src/modules/commercial-documents/document-permissions.ts) |
| proposals → deals | 2 | 2 | [`proposal-access.ts` · 4](../src/modules/proposals/proposal-access.ts#L4) → [`deal-access.service.ts`](../src/modules/deals/services/deal-access.service.ts) |
| proposals → quotations | 11 | 11 | [`proposal-access.ts` · 5](../src/modules/proposals/proposal-access.ts#L5) → [`quotation-access.ts`](../src/modules/quotations/quotation-access.ts) |
| proposals → settings | 13 | 9 | [`proposal-access.ts` · 7](../src/modules/proposals/proposal-access.ts#L7) → [`settings-input.ts`](../src/modules/settings/settings-input.ts) |
| quotations → auth | 7 | 7 | [`quotation-documents.controller.ts` · 3](../src/modules/quotations/controllers/quotation-documents.controller.ts#L3) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| quotations → catalog | 1 | 1 | [`quotation-access.ts` · 3](../src/modules/quotations/quotation-access.ts#L3) → [`catalog-access.service.ts`](../src/modules/catalog/services/catalog-access.service.ts) |
| quotations → clients | 4 | 4 | [`quotation-access.ts` · 4](../src/modules/quotations/quotation-access.ts#L4) → [`client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) |
| quotations → commercial-documents | 6 | 6 | [`quotation-documents.controller.ts` · 1](../src/modules/quotations/controllers/quotation-documents.controller.ts#L1) → [`commercial-privacy.interceptor.ts`](../src/modules/commercial-documents/interceptors/commercial-privacy.interceptor.ts) |
| quotations → common/decorators | 2 | 2 | [`quotation-rules.controller.ts` · 3](../src/modules/quotations/controllers/quotation-rules.controller.ts#L3) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| quotations → common/guards | 2 | 2 | [`quotation-rules.controller.ts` · 4](../src/modules/quotations/controllers/quotation-rules.controller.ts#L4) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| quotations → database | 2 | 2 | [`quotation-transactions.ts` · 3](../src/modules/quotations/quotation-transactions.ts#L3) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| quotations → deals | 4 | 4 | [`quotation-items.ts` · 4](../src/modules/quotations/quotation-items.ts#L4) → [`deal-commercial.service.ts`](../src/modules/deals/services/deal-commercial.service.ts) |
| quotations → leads | 2 | 2 | [`quotation-sources.ts` · 6](../src/modules/quotations/quotation-sources.ts#L6) → [`lead-reads.service.ts`](../src/modules/leads/services/lead-reads.service.ts) |
| quotations → settings | 32 | 24 | [`quotation-calculation.ts` · 2](../src/modules/quotations/quotation-calculation.ts#L2) → [`settings-input.ts`](../src/modules/settings/settings-input.ts) |
| roles → auth | 4 | 3 | [`roles.controller.ts` · 27](../src/modules/roles/controllers/roles.controller.ts#L27) → [`jwt-auth.guard.ts`](../src/modules/auth/guards/jwt-auth.guard.ts) |
| roles → common/audit | 2 | 2 | [`roles.module.ts` · 5](../src/modules/roles/roles.module.ts#L5) → [`audit.module.ts`](../src/common/audit/audit.module.ts) |
| roles → common/decorators | 1 | 1 | [`roles.controller.ts` · 29](../src/modules/roles/controllers/roles.controller.ts#L29) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| roles → common/guards | 1 | 1 | [`roles.controller.ts` · 28](../src/modules/roles/controllers/roles.controller.ts#L28) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| roles → database | 2 | 2 | [`roles.module.ts` · 4](../src/modules/roles/roles.module.ts#L4) → [`database.module.ts`](../src/database/database.module.ts) |
| settings → auth | 8 | 7 | [`document-settings.controller.ts` · 3](../src/modules/settings/documents/controllers/document-settings.controller.ts#L3) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| settings → catalog | 1 | 1 | [`tax-settings.ts` · 3](../src/modules/settings/tax-settings.ts#L3) → [`course-pricing.ts`](../src/modules/catalog/course-pricing.ts) |
| settings → database | 2 | 2 | [`settings-store.ts` · 4](../src/modules/settings/settings-store.ts#L4) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| settings → tasks | 5 | 5 | [`settings-brand.controller.ts` · 6](../src/modules/settings/controllers/settings-brand.controller.ts#L6) → [`multer-task-attachment.config.ts`](../src/modules/tasks/storage/config/multer-task-attachment.config.ts) |
| support → auth | 4 | 4 | [`support.controller.ts` · 5](../src/modules/support/controllers/support.controller.ts#L5) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| support → billing | 3 | 3 | [`support-reads.ts` · 5](../src/modules/support/support-reads.ts#L5) → [`billing-xlsx.ts`](../src/modules/billing/billing-xlsx.ts) |
| support → catalog | 2 | 2 | [`support-access.ts` · 3](../src/modules/support/support-access.ts#L3) → [`catalog-access.service.ts`](../src/modules/catalog/services/catalog-access.service.ts) |
| support → clients | 5 | 5 | [`support-access.ts` · 4](../src/modules/support/support-access.ts#L4) → [`client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) |
| support → commercial-documents | 4 | 4 | [`support-attachments.ts` · 3](../src/modules/support/support-attachments.ts#L3) → [`commercial-media.service.ts`](../src/modules/commercial-documents/commercial-media.service.ts) |
| support → commercial-engagement | 1 | 1 | [`support-links.ts` · 6](../src/modules/support/support-links.ts#L6) → [`document-links.service.ts`](../src/modules/commercial-engagement/services/document-links.service.ts) |
| support → common/email | 2 | 2 | [`support-links.ts` · 3](../src/modules/support/support-links.ts#L3) → [`email.service.ts`](../src/common/email/email.service.ts) |
| support → database | 9 | 9 | [`support-attachments.ts` · 2](../src/modules/support/support-attachments.ts#L2) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| support → deals | 2 | 2 | [`support-references.ts` · 6](../src/modules/support/support-references.ts#L6) → [`deal-access.service.ts`](../src/modules/deals/services/deal-access.service.ts) |
| support → leads | 2 | 2 | [`support-references.ts` · 7](../src/modules/support/support-references.ts#L7) → [`lead-reads.service.ts`](../src/modules/leads/services/lead-reads.service.ts) |
| support → payments | 3 | 3 | [`support-reads.ts` · 7](../src/modules/support/support-reads.ts#L7) → [`bank-statement-parser.ts`](../src/modules/payments/bank-statement-parser.ts) |
| support → projects | 4 | 4 | [`support-references.ts` · 9](../src/modules/support/support-references.ts#L9) → [`project-access.ts`](../src/modules/projects/project-access.ts) |
| support → quotations | 3 | 3 | [`support-references.ts` · 10](../src/modules/support/support-references.ts#L10) → [`quotation-access.ts`](../src/modules/quotations/quotation-access.ts) |
| support → settings | 21 | 12 | [`support-conversation.ts` · 4](../src/modules/support/support-conversation.ts#L4) → [`settings-input.ts`](../src/modules/settings/settings-input.ts) |
| support → tasks | 2 | 2 | [`support-work.ts` · 7](../src/modules/support/support-work.ts#L7) → [`tasks.service.ts`](../src/modules/tasks/tasks.service.ts) |
| support → training | 2 | 2 | [`support-reads.ts` · 10](../src/modules/support/support-reads.ts#L10) → [`training-access.ts`](../src/modules/training/training-access.ts) |
| tasks → auth | 3 | 3 | [`tasks.controller.ts` · 28](../src/modules/tasks/tasks.controller.ts#L28) → [`jwt-auth.guard.ts`](../src/modules/auth/guards/jwt-auth.guard.ts) |
| tasks → common/audit | 1 | 1 | [`tasks.module.ts` · 6](../src/modules/tasks/tasks.module.ts#L6) → [`audit.module.ts`](../src/common/audit/audit.module.ts) |
| tasks → common/decorators | 1 | 1 | [`tasks.controller.ts` · 30](../src/modules/tasks/tasks.controller.ts#L30) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| tasks → common/guards | 1 | 1 | [`tasks.controller.ts` · 29](../src/modules/tasks/tasks.controller.ts#L29) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| tasks → database | 11 | 11 | [`media-storage.service.ts` · 16](../src/modules/tasks/storage/media-storage.service.ts#L16) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| tasks → projects | 3 | 3 | [`tasks-find-tasks.ts` · 8](../src/modules/tasks/tasks-find-tasks.ts#L8) → [`task-execution.ts`](../src/modules/projects/task-execution.ts) |
| tasks → training | 2 | 2 | [`task-execution.dto.ts` · 4](../src/modules/tasks/dto/task-execution.dto.ts#L4) → [`training-work-context.ts`](../src/modules/training/training-work-context.ts) |
| tasks → users | 6 | 6 | [`tasks-reports.service.ts` · 8](../src/modules/tasks/tasks-reports.service.ts#L8) → [`users.service.ts`](../src/modules/users/users.service.ts) |
| training → auth | 9 | 9 | [`training-batches.controller.ts` · 3](../src/modules/training/controllers/training-batches.controller.ts#L3) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| training → catalog | 3 | 3 | [`training-access.ts` · 3](../src/modules/training/training-access.ts#L3) → [`catalog-access.service.ts`](../src/modules/catalog/services/catalog-access.service.ts) |
| training → clients | 7 | 7 | [`training-access.ts` · 4](../src/modules/training/training-access.ts#L4) → [`client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) |
| training → commercial-documents | 8 | 8 | [`training-commercial.ts` · 4](../src/modules/training/training-commercial.ts#L4) → [`document-projection.ts`](../src/modules/commercial-documents/document-projection.ts) |
| training → commercial-engagement | 1 | 1 | [`training-commercial.ts` · 6](../src/modules/training/training-commercial.ts#L6) → [`acceptance-values.ts`](../src/modules/commercial-engagement/acceptance-values.ts) |
| training → deals | 3 | 3 | [`training-commercial.ts` · 7](../src/modules/training/training-commercial.ts#L7) → [`deal-access.service.ts`](../src/modules/deals/services/deal-access.service.ts) |
| training → payments | 2 | 2 | [`training-batches.ts` · 5](../src/modules/training/training-batches.ts#L5) → [`payment-restrictions.guard.ts`](../src/modules/payments/guards/payment-restrictions.guard.ts) |
| training → projects | 4 | 4 | [`training-access.ts` · 5](../src/modules/training/training-access.ts#L5) → [`execution-audit.ts`](../src/modules/projects/execution-audit.ts) |
| training → quotations | 15 | 15 | [`training-attendance.ts` · 3](../src/modules/training/training-attendance.ts#L3) → [`quotation-transactions.ts`](../src/modules/quotations/quotation-transactions.ts) |
| training → settings | 32 | 15 | [`training-attendance.ts` · 4](../src/modules/training/training-attendance.ts#L4) → [`settings-input.ts`](../src/modules/settings/settings-input.ts) |
| training → tasks | 3 | 3 | [`training-learning.ts` · 4](../src/modules/training/training-learning.ts#L4) → [`tasks.service.ts`](../src/modules/tasks/tasks.service.ts) |
| users → auth | 7 | 7 | [`users-routes-accounts.ts` · 8](../src/modules/users/users-routes-accounts.ts#L8) → [`current-user.decorator.ts`](../src/modules/auth/decorators/current-user.decorator.ts) |
| users → common/audit | 3 | 3 | [`users-service-test-fixture.ts` · 5](../src/modules/users/users-service-test-fixture.ts#L5) → [`audit.service.ts`](../src/common/audit/audit.service.ts) |
| users → common/decorators | 3 | 3 | [`users-routes-accounts.ts` · 7](../src/modules/users/users-routes-accounts.ts#L7) → [`require-permissions.decorator.ts`](../src/common/decorators/require-permissions.decorator.ts) |
| users → common/guards | 1 | 1 | [`users.controller.ts` · 4](../src/modules/users/controllers/users.controller.ts#L4) → [`permissions.guard.ts`](../src/common/guards/permissions.guard.ts) |
| users → common/services | 2 | 2 | [`users-service-test-fixture.ts` · 4](../src/modules/users/users-service-test-fixture.ts#L4) → [`user-code.service.ts`](../src/common/services/user-code.service.ts) |
| users → database | 3 | 3 | [`users-service-test-fixture.ts` · 3](../src/modules/users/users-service-test-fixture.ts#L3) → [`prisma.service.ts`](../src/database/prisma.service.ts) |
| users → roles | 3 | 3 | [`users-service-test-fixture.ts` · 7](../src/modules/users/users-service-test-fixture.ts#L7) → [`roles.service.ts`](../src/modules/roles/roles.service.ts) |

### Circular components

The emitted check covers 2814 local import or re-export edges before deduplication. The Nest module graph has zero circular components. The emitted feature graph has 1 grouped component containing `auth`, `billing`, `catalog`, `change-orders`, `clients`, `commercial-documents`, `commercial-engagement`, `deals`, `leads`, `payments`, `projects`, `proposals`, `quotations`, `roles`, `settings`, `tasks`, `training`, `users`.

**Emitted file components**

- [`tasks-create-task.ts`](../src/modules/tasks/tasks-create-task.ts) · [`tasks-find-tasks.ts`](../src/modules/tasks/tasks-find-tasks.ts) · [`tasks-reassign-task.ts`](../src/modules/tasks/tasks-reassign-task.ts) · [`tasks-update-task.ts`](../src/modules/tasks/tasks-update-task.ts) · [`tasks.service.ts`](../src/modules/tasks/tasks.service.ts)
- [`tasks-workflow-list-comments.ts`](../src/modules/tasks/tasks-workflow-list-comments.ts) · [`tasks-workflow.service.ts`](../src/modules/tasks/tasks-workflow.service.ts)
- [`workforce-availability.ts`](../src/modules/insights/repositories/workforce-availability.ts) · [`workforce-metrics.ts`](../src/modules/insights/repositories/workforce-metrics.ts)

**Source component membership including elided imports**

- [`users-add-roles.ts`](../src/modules/users/users-add-roles.ts) · [`users-create.ts`](../src/modules/users/users-create.ts) · [`users-find-all.ts`](../src/modules/users/users-find-all.ts) · [`users-get-effective-permissions.ts`](../src/modules/users/users-get-effective-permissions.ts) · [`users-replace-departments.ts`](../src/modules/users/users-replace-departments.ts) · [`users-resolve-actor-data-scope.ts`](../src/modules/users/users-resolve-actor-data-scope.ts) · [`users-restore.ts`](../src/modules/users/users-restore.ts) · [`users-update-status.ts`](../src/modules/users/users-update-status.ts) · [`users-update.ts`](../src/modules/users/users-update.ts) · [`users.service.ts`](../src/modules/users/users.service.ts)
- [`leave-apply-leave-request.ts`](../src/modules/leave/leave-apply-leave-request.ts) · [`leave-cancel-leave-request.ts`](../src/modules/leave/leave-cancel-leave-request.ts) · [`leave-create-leave-type.ts`](../src/modules/leave/leave-create-leave-type.ts) · [`leave-delete-holiday.ts`](../src/modules/leave/leave-delete-holiday.ts) · [`leave-get-holidays.ts`](../src/modules/leave/leave-get-holidays.ts) · [`leave-get-leave-requests.ts`](../src/modules/leave/leave-get-leave-requests.ts) · [`leave-review-cancellation-request.ts`](../src/modules/leave/leave-review-cancellation-request.ts) · [`leave-review-leave-request.ts`](../src/modules/leave/leave-review-leave-request.ts) · [`leave.service.ts`](../src/modules/leave/leave.service.ts)
- [`tasks-build-actor-context.ts`](../src/modules/tasks/tasks-build-actor-context.ts) · [`tasks-create-task.ts`](../src/modules/tasks/tasks-create-task.ts) · [`tasks-find-tasks.ts`](../src/modules/tasks/tasks-find-tasks.ts) · [`tasks-get-task-history.ts`](../src/modules/tasks/tasks-get-task-history.ts) · [`tasks-reassign-task.ts`](../src/modules/tasks/tasks-reassign-task.ts) · [`tasks-update-task.ts`](../src/modules/tasks/tasks-update-task.ts) · [`tasks.service.ts`](../src/modules/tasks/tasks.service.ts)
- [`tasks-workflow-build-actor-context.ts`](../src/modules/tasks/tasks-workflow-build-actor-context.ts) · [`tasks-workflow-list-attachments.ts`](../src/modules/tasks/tasks-workflow-list-attachments.ts) · [`tasks-workflow-list-comments.ts`](../src/modules/tasks/tasks-workflow-list-comments.ts) · [`tasks-workflow-request-changes-on-review.ts`](../src/modules/tasks/tasks-workflow-request-changes-on-review.ts) · [`tasks-workflow-submit-task-for-review.ts`](../src/modules/tasks/tasks-workflow-submit-task-for-review.ts) · [`tasks-workflow.service.ts`](../src/modules/tasks/tasks-workflow.service.ts)
- [`attendance-check-in.ts`](../src/modules/attendance/attendance-check-in.ts) · [`attendance-check-out.ts`](../src/modules/attendance/attendance-check-out.ts) · [`attendance-get-attendance-history.ts`](../src/modules/attendance/attendance-get-attendance-history.ts) · [`attendance-get-today-attendance.ts`](../src/modules/attendance/attendance-get-today-attendance.ts) · [`attendance-start-break.ts`](../src/modules/attendance/attendance-start-break.ts) · [`attendance.service.ts`](../src/modules/attendance/attendance.service.ts)
- [`admin-dashboard-get-employee-activity.ts`](../src/modules/admin-dashboard/admin-dashboard-get-employee-activity.ts) · [`admin-dashboard-get-employee-tasks.ts`](../src/modules/admin-dashboard/admin-dashboard-get-employee-tasks.ts) · [`admin-dashboard-get-leads-by-source.ts`](../src/modules/admin-dashboard/admin-dashboard-get-leads-by-source.ts) · [`admin-dashboard-get-leads-summary.ts`](../src/modules/admin-dashboard/admin-dashboard-get-leads-summary.ts) · [`admin-dashboard.service.ts`](../src/modules/admin-dashboard/admin-dashboard.service.ts)
- [`auth-hash-token.ts`](../src/modules/auth/auth-hash-token.ts) · [`auth-logout-all.ts`](../src/modules/auth/auth-logout-all.ts) · [`auth-verify-otp.ts`](../src/modules/auth/auth-verify-otp.ts) · [`auth.service.ts`](../src/modules/auth/auth.service.ts)
- [`payment-collection-read.ts`](../src/modules/payments/payment-collection-read.ts) · [`payment-reports.ts`](../src/modules/payments/payment-reports.ts)
- [`insight-query.ts`](../src/modules/insights/insight-query.ts) · [`insight-aging.ts`](../src/modules/insights/repositories/insight-aging.ts)
- [`workforce-availability.ts`](../src/modules/insights/repositories/workforce-availability.ts) · [`workforce-metrics.ts`](../src/modules/insights/repositories/workforce-metrics.ts)

## Appendix C — Service bindings and architecture review register

Each binding pairs an instance-field assignment with a loose function declaring a service as its `this` parameter. Exact forwards are method bodies consisting of a single delegated call with the same arguments and no decorators. Whether an exact forward preserves a legitimate public feature or adapter boundary must be verified before removal.

| Provider member | Loose function source |
|---|---|
| [`AdminDashboardService.getEmployeeActivity` · 14](../src/modules/admin-dashboard/admin-dashboard.service.ts#L14) | [`getEmployeeActivity` · 12](../src/modules/admin-dashboard/admin-dashboard-get-employee-activity.ts#L12) |
| [`AdminDashboardService.getEmployeeSessions` · 15](../src/modules/admin-dashboard/admin-dashboard.service.ts#L15) | [`getEmployeeSessions` · 149](../src/modules/admin-dashboard/admin-dashboard-get-employee-activity.ts#L149) |
| [`AdminDashboardService.getEmployeeTasks` · 16](../src/modules/admin-dashboard/admin-dashboard.service.ts#L16) | [`getEmployeeTasks` · 11](../src/modules/admin-dashboard/admin-dashboard-get-employee-tasks.ts#L11) |
| [`AdminDashboardService.getTasksSummary` · 17](../src/modules/admin-dashboard/admin-dashboard.service.ts#L17) | [`getTasksSummary` · 138](../src/modules/admin-dashboard/admin-dashboard-get-employee-tasks.ts#L138) |
| [`AdminDashboardService.getLeadsSummary` · 18](../src/modules/admin-dashboard/admin-dashboard.service.ts#L18) | [`getLeadsSummary` · 12](../src/modules/admin-dashboard/admin-dashboard-get-leads-summary.ts#L12) |
| [`AdminDashboardService.getLeadsByEmployee` · 19](../src/modules/admin-dashboard/admin-dashboard.service.ts#L19) | [`getLeadsByEmployee` · 113](../src/modules/admin-dashboard/admin-dashboard-get-leads-summary.ts#L113) |
| [`AdminDashboardService.getLeadsTrend` · 20](../src/modules/admin-dashboard/admin-dashboard.service.ts#L20) | [`getLeadsTrend` · 204](../src/modules/admin-dashboard/admin-dashboard-get-leads-summary.ts#L204) |
| [`AdminDashboardService.getLeadsBySource` · 21](../src/modules/admin-dashboard/admin-dashboard.service.ts#L21) | [`getLeadsBySource` · 9](../src/modules/admin-dashboard/admin-dashboard-get-leads-by-source.ts#L9) |
| [`AttendanceService.checkIn` · 27](../src/modules/attendance/attendance.service.ts#L27) | [`checkIn` · 15](../src/modules/attendance/attendance-check-in.ts#L15) |
| [`AttendanceService.checkOut` · 28](../src/modules/attendance/attendance.service.ts#L28) | [`checkOut` · 13](../src/modules/attendance/attendance-check-out.ts#L13) |
| [`AttendanceService.startBreak` · 29](../src/modules/attendance/attendance.service.ts#L29) | [`startBreak` · 13](../src/modules/attendance/attendance-start-break.ts#L13) |
| [`AttendanceService.endBreak` · 30](../src/modules/attendance/attendance.service.ts#L30) | [`endBreak` · 183](../src/modules/attendance/attendance-start-break.ts#L183) |
| [`AttendanceService.getTodayAttendance` · 31](../src/modules/attendance/attendance.service.ts#L31) | [`getTodayAttendance` · 8](../src/modules/attendance/attendance-get-today-attendance.ts#L8) |
| [`AttendanceService.getAttendanceHistory` · 32](../src/modules/attendance/attendance.service.ts#L32) | [`getAttendanceHistory` · 9](../src/modules/attendance/attendance-get-attendance-history.ts#L9) |
| [`AttendanceService.recalculateRecord` · 33](../src/modules/attendance/attendance.service.ts#L33) | [`recalculateRecord` · 222](../src/modules/attendance/attendance-get-attendance-history.ts#L222) |
| [`AuthService.hashToken` · 52](../src/modules/auth/auth.service.ts#L52) | [`hashToken` · 13](../src/modules/auth/auth-hash-token.ts#L13) |
| [`AuthService.generateRawRefreshToken` · 53](../src/modules/auth/auth.service.ts#L53) | [`generateRawRefreshToken` · 20](../src/modules/auth/auth-hash-token.ts#L20) |
| [`AuthService.resolveUserPermissions` · 54](../src/modules/auth/auth.service.ts#L54) | [`resolveUserPermissions` · 30](../src/modules/auth/auth-hash-token.ts#L30) |
| [`AuthService.bootstrapSuperAdmin` · 55](../src/modules/auth/auth.service.ts#L55) | [`bootstrapSuperAdmin` · 87](../src/modules/auth/auth-hash-token.ts#L87) |
| [`AuthService.sendOtp` · 56](../src/modules/auth/auth.service.ts#L56) | [`sendOtp` · 211](../src/modules/auth/auth-hash-token.ts#L211) |
| [`AuthService.verifyOtp` · 57](../src/modules/auth/auth.service.ts#L57) | [`verifyOtp` · 14](../src/modules/auth/auth-verify-otp.ts#L14) |
| [`AuthService.refreshTokens` · 58](../src/modules/auth/auth.service.ts#L58) | [`refreshTokens` · 146](../src/modules/auth/auth-verify-otp.ts#L146) |
| [`AuthService.logout` · 59](../src/modules/auth/auth.service.ts#L59) | [`logout` · 232](../src/modules/auth/auth-verify-otp.ts#L232) |
| [`AuthService.logoutAll` · 60](../src/modules/auth/auth.service.ts#L60) | [`logoutAll` · 12](../src/modules/auth/auth-logout-all.ts#L12) |
| [`AuthService.getMe` · 61](../src/modules/auth/auth.service.ts#L61) | [`getMe` · 58](../src/modules/auth/auth-logout-all.ts#L58) |
| [`LeaveService.createLeaveType` · 24](../src/modules/leave/leave.service.ts#L24) | [`createLeaveType` · 14](../src/modules/leave/leave-create-leave-type.ts#L14) |
| [`LeaveService.getLeaveTypes` · 25](../src/modules/leave/leave.service.ts#L25) | [`getLeaveTypes` · 80](../src/modules/leave/leave-create-leave-type.ts#L80) |
| [`LeaveService.getLeaveTypeById` · 26](../src/modules/leave/leave.service.ts#L26) | [`getLeaveTypeById` · 107](../src/modules/leave/leave-create-leave-type.ts#L107) |
| [`LeaveService.updateLeaveType` · 27](../src/modules/leave/leave.service.ts#L27) | [`updateLeaveType` · 128](../src/modules/leave/leave-create-leave-type.ts#L128) |
| [`LeaveService.createPolicyVersion` · 28](../src/modules/leave/leave.service.ts#L28) | [`createPolicyVersion` · 161](../src/modules/leave/leave-create-leave-type.ts#L161) |
| [`LeaveService.createHoliday` · 29](../src/modules/leave/leave.service.ts#L29) | [`createHoliday` · 231](../src/modules/leave/leave-create-leave-type.ts#L231) |
| [`LeaveService.getHolidays` · 30](../src/modules/leave/leave.service.ts#L30) | [`getHolidays` · 13](../src/modules/leave/leave-get-holidays.ts#L13) |
| [`LeaveService.updateHoliday` · 31](../src/modules/leave/leave.service.ts#L31) | [`updateHoliday` · 62](../src/modules/leave/leave-get-holidays.ts#L62) |
| [`LeaveService.getHolidaysIcsFeed` · 32](../src/modules/leave/leave.service.ts#L32) | [`getHolidaysIcsFeed` · 143](../src/modules/leave/leave-get-holidays.ts#L143) |
| [`LeaveService.syncGoogleCalendarHolidays` · 33](../src/modules/leave/leave.service.ts#L33) | [`syncGoogleCalendarHolidays` · 190](../src/modules/leave/leave-get-holidays.ts#L190) |
| [`LeaveService.getGazettedHolidaysPreset` · 34](../src/modules/leave/leave.service.ts#L34) | [`getGazettedHolidaysPreset` · 261](../src/modules/leave/leave-get-holidays.ts#L261) |
| [`LeaveService.deleteHoliday` · 35](../src/modules/leave/leave.service.ts#L35) | [`deleteHoliday` · 13](../src/modules/leave/leave-delete-holiday.ts#L13) |
| [`LeaveService.createWeeklyOffPolicy` · 36](../src/modules/leave/leave.service.ts#L36) | [`createWeeklyOffPolicy` · 38](../src/modules/leave/leave-delete-holiday.ts#L38) |
| [`LeaveService.getWeeklyOffPolicies` · 37](../src/modules/leave/leave.service.ts#L37) | [`getWeeklyOffPolicies` · 97](../src/modules/leave/leave-delete-holiday.ts#L97) |
| [`LeaveService.getEffectiveWeeklyOffDays` · 38](../src/modules/leave/leave.service.ts#L38) | [`getEffectiveWeeklyOffDays` · 117](../src/modules/leave/leave-delete-holiday.ts#L117) |
| [`LeaveService.isDateHoliday` · 39](../src/modules/leave/leave.service.ts#L39) | [`isDateHoliday` · 143](../src/modules/leave/leave-delete-holiday.ts#L143) |
| [`LeaveService.calculateWorkingDays` · 40](../src/modules/leave/leave.service.ts#L40) | [`calculateWorkingDays` · 163](../src/modules/leave/leave-delete-holiday.ts#L163) |
| [`LeaveService.applyLeaveRequest` · 41](../src/modules/leave/leave.service.ts#L41) | [`applyLeaveRequest` · 11](../src/modules/leave/leave-apply-leave-request.ts#L11) |
| [`LeaveService.reviewLeaveRequest` · 42](../src/modules/leave/leave.service.ts#L42) | [`reviewLeaveRequest` · 16](../src/modules/leave/leave-review-leave-request.ts#L16) |
| [`LeaveService.cancelLeaveRequest` · 43](../src/modules/leave/leave.service.ts#L43) | [`cancelLeaveRequest` · 11](../src/modules/leave/leave-cancel-leave-request.ts#L11) |
| [`LeaveService.reviewCancellationRequest` · 44](../src/modules/leave/leave.service.ts#L44) | [`reviewCancellationRequest` · 12](../src/modules/leave/leave-review-cancellation-request.ts#L12) |
| [`LeaveService.adjustLeaveBalance` · 45](../src/modules/leave/leave.service.ts#L45) | [`adjustLeaveBalance` · 159](../src/modules/leave/leave-review-cancellation-request.ts#L159) |
| [`LeaveService.getEmployeeBalances` · 46](../src/modules/leave/leave.service.ts#L46) | [`getEmployeeBalances` · 258](../src/modules/leave/leave-review-cancellation-request.ts#L258) |
| [`LeaveService.getLeaveRequests` · 47](../src/modules/leave/leave.service.ts#L47) | [`getLeaveRequests` · 11](../src/modules/leave/leave-get-leave-requests.ts#L11) |
| [`LeaveService.getLeaveRequestById` · 48](../src/modules/leave/leave.service.ts#L48) | [`getLeaveRequestById` · 55](../src/modules/leave/leave-get-leave-requests.ts#L55) |
| [`LeaveService.getTransactions` · 49](../src/modules/leave/leave.service.ts#L49) | [`getTransactions` · 101](../src/modules/leave/leave-get-leave-requests.ts#L101) |
| [`LeaveService.getLeaveCalendar` · 50](../src/modules/leave/leave.service.ts#L50) | [`getLeaveCalendar` · 137](../src/modules/leave/leave-get-leave-requests.ts#L137) |
| [`LeaveService.getLeaveReportSummary` · 51](../src/modules/leave/leave.service.ts#L51) | [`getLeaveReportSummary` · 177](../src/modules/leave/leave-get-leave-requests.ts#L177) |
| [`TasksWorkflowService.buildActorContext` · 49](../src/modules/tasks/tasks-workflow.service.ts#L49) | [`buildActorContext` · 9](../src/modules/tasks/tasks-workflow-build-actor-context.ts#L9) |
| [`TasksWorkflowService.checkUserPermission` · 50](../src/modules/tasks/tasks-workflow.service.ts#L50) | [`checkUserPermission` · 42](../src/modules/tasks/tasks-workflow-build-actor-context.ts#L42) |
| [`TasksWorkflowService.validateStatusTransition` · 51](../src/modules/tasks/tasks-workflow.service.ts#L51) | [`validateStatusTransition` · 79](../src/modules/tasks/tasks-workflow-build-actor-context.ts#L79) |
| [`TasksWorkflowService.assertTaskVisible` · 52](../src/modules/tasks/tasks-workflow.service.ts#L52) | [`assertTaskVisible` · 175](../src/modules/tasks/tasks-workflow-build-actor-context.ts#L175) |
| [`TasksWorkflowService.submitTaskForReview` · 53](../src/modules/tasks/tasks-workflow.service.ts#L53) | [`submitTaskForReview` · 10](../src/modules/tasks/tasks-workflow-submit-task-for-review.ts#L10) |
| [`TasksWorkflowService.approveTaskReview` · 54](../src/modules/tasks/tasks-workflow.service.ts#L54) | [`approveTaskReview` · 126](../src/modules/tasks/tasks-workflow-submit-task-for-review.ts#L126) |
| [`TasksWorkflowService.requestChangesOnReview` · 55](../src/modules/tasks/tasks-workflow.service.ts#L55) | [`requestChangesOnReview` · 11](../src/modules/tasks/tasks-workflow-request-changes-on-review.ts#L11) |
| [`TasksWorkflowService.rejectTaskReview` · 56](../src/modules/tasks/tasks-workflow.service.ts#L56) | [`rejectTaskReview` · 87](../src/modules/tasks/tasks-workflow-request-changes-on-review.ts#L87) |
| [`TasksWorkflowService.listTaskReviews` · 57](../src/modules/tasks/tasks-workflow.service.ts#L57) | [`listTaskReviews` · 166](../src/modules/tasks/tasks-workflow-request-changes-on-review.ts#L166) |
| [`TasksWorkflowService.resolvePendingReview` · 58](../src/modules/tasks/tasks-workflow.service.ts#L58) | [`resolvePendingReview` · 185](../src/modules/tasks/tasks-workflow-request-changes-on-review.ts#L185) |
| [`TasksWorkflowService.addComment` · 59](../src/modules/tasks/tasks-workflow.service.ts#L59) | [`addComment` · 212](../src/modules/tasks/tasks-workflow-request-changes-on-review.ts#L212) |
| [`TasksWorkflowService.listComments` · 60](../src/modules/tasks/tasks-workflow.service.ts#L60) | [`listComments` · 12](../src/modules/tasks/tasks-workflow-list-comments.ts#L12) |
| [`TasksWorkflowService.updateComment` · 61](../src/modules/tasks/tasks-workflow.service.ts#L61) | [`updateComment` · 58](../src/modules/tasks/tasks-workflow-list-comments.ts#L58) |
| [`TasksWorkflowService.deleteComment` · 62](../src/modules/tasks/tasks-workflow.service.ts#L62) | [`deleteComment` · 105](../src/modules/tasks/tasks-workflow-list-comments.ts#L105) |
| [`TasksWorkflowService.addAttachment` · 63](../src/modules/tasks/tasks-workflow.service.ts#L63) | [`addAttachment` · 149](../src/modules/tasks/tasks-workflow-list-comments.ts#L149) |
| [`TasksWorkflowService.listAttachments` · 64](../src/modules/tasks/tasks-workflow.service.ts#L64) | [`listAttachments` · 8](../src/modules/tasks/tasks-workflow-list-attachments.ts#L8) |
| [`TasksWorkflowService.downloadAttachment` · 65](../src/modules/tasks/tasks-workflow.service.ts#L65) | [`downloadAttachment` · 58](../src/modules/tasks/tasks-workflow-list-attachments.ts#L58) |
| [`TasksWorkflowService.previewAttachment` · 66](../src/modules/tasks/tasks-workflow.service.ts#L66) | [`previewAttachment` · 71](../src/modules/tasks/tasks-workflow-list-attachments.ts#L71) |
| [`TasksWorkflowService.rescanAttachment` · 67](../src/modules/tasks/tasks-workflow.service.ts#L67) | [`rescanAttachment` · 84](../src/modules/tasks/tasks-workflow-list-attachments.ts#L84) |
| [`TasksWorkflowService.deleteAttachment` · 68](../src/modules/tasks/tasks-workflow.service.ts#L68) | [`deleteAttachment` · 108](../src/modules/tasks/tasks-workflow-list-attachments.ts#L108) |
| [`TasksWorkflowService.cancelTask` · 69](../src/modules/tasks/tasks-workflow.service.ts#L69) | [`cancelTask` · 128](../src/modules/tasks/tasks-workflow-list-attachments.ts#L128) |
| [`TasksWorkflowService.reopenTask` · 70](../src/modules/tasks/tasks-workflow.service.ts#L70) | [`reopenTask` · 195](../src/modules/tasks/tasks-workflow-list-attachments.ts#L195) |
| [`TasksService.buildActorContext` · 48](../src/modules/tasks/tasks.service.ts#L48) | [`buildActorContext` · 9](../src/modules/tasks/tasks-build-actor-context.ts#L9) |
| [`TasksService.resolveUserDepartment` · 49](../src/modules/tasks/tasks.service.ts#L49) | [`resolveUserDepartment` · 45](../src/modules/tasks/tasks-build-actor-context.ts#L45) |
| [`TasksService.createTask` · 50](../src/modules/tasks/tasks.service.ts#L50) | [`createTask` · 10](../src/modules/tasks/tasks-create-task.ts#L10) |
| [`TasksService.findTasks` · 51](../src/modules/tasks/tasks.service.ts#L51) | [`findTasks` · 13](../src/modules/tasks/tasks-find-tasks.ts#L13) |
| [`TasksService.findMyTasks` · 52](../src/modules/tasks/tasks.service.ts#L52) | [`findMyTasks` · 142](../src/modules/tasks/tasks-find-tasks.ts#L142) |
| [`TasksService.findTaskById` · 53](../src/modules/tasks/tasks.service.ts#L53) | [`findTaskById` · 232](../src/modules/tasks/tasks-find-tasks.ts#L232) |
| [`TasksService.updateTask` · 54](../src/modules/tasks/tasks.service.ts#L54) | [`updateTask` · 11](../src/modules/tasks/tasks-update-task.ts#L11) |
| [`TasksService.reassignTask` · 55](../src/modules/tasks/tasks.service.ts#L55) | [`reassignTask` · 11](../src/modules/tasks/tasks-reassign-task.ts#L11) |
| [`TasksService.deleteTask` · 56](../src/modules/tasks/tasks.service.ts#L56) | [`deleteTask` · 265](../src/modules/tasks/tasks-reassign-task.ts#L265) |
| [`TasksService.getTaskHistory` · 57](../src/modules/tasks/tasks.service.ts#L57) | [`getTaskHistory` · 9](../src/modules/tasks/tasks-get-task-history.ts#L9) |
| [`TasksService.listTags` · 58](../src/modules/tasks/tasks.service.ts#L58) | [`listTags` · 50](../src/modules/tasks/tasks-get-task-history.ts#L50) |
| [`TasksService.createTag` · 59](../src/modules/tasks/tasks.service.ts#L59) | [`createTag` · 64](../src/modules/tasks/tasks-get-task-history.ts#L64) |
| [`TasksService.deleteTag` · 60](../src/modules/tasks/tasks.service.ts#L60) | [`deleteTag` · 85](../src/modules/tasks/tasks-get-task-history.ts#L85) |
| [`TasksService.checkUserPermission` · 61](../src/modules/tasks/tasks.service.ts#L61) | [`checkUserPermission` · 107](../src/modules/tasks/tasks-get-task-history.ts#L107) |
| [`UsersService.resolveActorDataScope` · 31](../src/modules/users/users.service.ts#L31) | [`resolveActorDataScope` · 11](../src/modules/users/users-resolve-actor-data-scope.ts#L11) |
| [`UsersService.buildDataScopeWhere` · 32](../src/modules/users/users.service.ts#L32) | [`buildDataScopeWhere` · 84](../src/modules/users/users-resolve-actor-data-scope.ts#L84) |
| [`UsersService.requireTargetScope` · 33](../src/modules/users/users.service.ts#L33) | [`requireTargetScope` · 155](../src/modules/users/users-resolve-actor-data-scope.ts#L155) |
| [`UsersService.create` · 34](../src/modules/users/users.service.ts#L34) | [`create` · 6](../src/modules/users/users-create.ts#L6) |
| [`UsersService.findAll` · 35](../src/modules/users/users.service.ts#L35) | [`findAll` · 9](../src/modules/users/users-find-all.ts#L9) |
| [`UsersService.findOne` · 36](../src/modules/users/users.service.ts#L36) | [`findOne` · 170](../src/modules/users/users-find-all.ts#L170) |
| [`UsersService.update` · 37](../src/modules/users/users.service.ts#L37) | [`update` · 13](../src/modules/users/users-update.ts#L13) |
| [`UsersService.assertNotLastActiveSuperAdmin` · 38](../src/modules/users/users.service.ts#L38) | [`assertNotLastActiveSuperAdmin` · 204](../src/modules/users/users-update.ts#L204) |
| [`UsersService.updateStatus` · 39](../src/modules/users/users.service.ts#L39) | [`updateStatus` · 10](../src/modules/users/users-update-status.ts#L10) |
| [`UsersService.remove` · 40](../src/modules/users/users.service.ts#L40) | [`remove` · 106](../src/modules/users/users-update-status.ts#L106) |
| [`UsersService.restore` · 41](../src/modules/users/users.service.ts#L41) | [`restore` · 10](../src/modules/users/users-restore.ts#L10) |
| [`UsersService.replaceRoles` · 42](../src/modules/users/users.service.ts#L42) | [`replaceRoles` · 150](../src/modules/users/users-restore.ts#L150) |
| [`UsersService.addRoles` · 43](../src/modules/users/users.service.ts#L43) | [`addRoles` · 9](../src/modules/users/users-add-roles.ts#L9) |
| [`UsersService.removeRole` · 44](../src/modules/users/users.service.ts#L44) | [`removeRole` · 125](../src/modules/users/users-add-roles.ts#L125) |
| [`UsersService.replaceDepartments` · 45](../src/modules/users/users.service.ts#L45) | [`replaceDepartments` · 11](../src/modules/users/users-replace-departments.ts#L11) |
| [`UsersService.replacePermissions` · 46](../src/modules/users/users.service.ts#L46) | [`replacePermissions` · 129](../src/modules/users/users-replace-departments.ts#L129) |
| [`UsersService.getEffectivePermissions` · 47](../src/modules/users/users.service.ts#L47) | [`getEffectivePermissions` · 9](../src/modules/users/users-get-effective-permissions.ts#L9) |
| [`UsersService.findCreatedUserDetails` · 48](../src/modules/users/users.service.ts#L48) | [`findCreatedUserDetails` · 176](../src/modules/users/users-get-effective-permissions.ts#L176) |

### Typed input and indirection reference sets

- [`CatalogMediaService.list` · 26](../src/modules/catalog/services/catalog-media.service.ts#L26) → `this.records.list`
- [`ClientPersistence.read` · 11](../src/modules/clients/services/client-persistence.service.ts#L11) → `this.transactions.read`
- [`CommercialMedia.discard` · 50](../src/modules/commercial-documents/commercial-media.service.ts#L50) → `this.storage.delete`
- [`LeadPipelineService.getPipelineStages` · 17](../src/modules/leads/services/lead-pipeline.service.ts#L17) → `this.queries.getPipelineStages`
- [`LeadPipelineService.getMetricsSummary` · 18](../src/modules/leads/services/lead-pipeline.service.ts#L18) → `this.queries.getMetricsSummary`
- [`LeadPipelineService.getPipelineMetrics` · 19](../src/modules/leads/services/lead-pipeline.service.ts#L19) → `this.queries.getPipelineMetrics`
- [`LeadPipelineService.exportLeadsToCsv` · 20](../src/modules/leads/services/lead-pipeline.service.ts#L20) → `this.queries.exportLeadsToCsv`
- [`LeadPipelineService.assignLead` · 22](../src/modules/leads/services/lead-pipeline.service.ts#L22) → `this.assignments.assignLead`
- [`LeadsService.resolveActorDataScope` · 12](../src/modules/leads/services/leads.service.ts#L12) → `this.reads.resolveActorDataScope`
- [`LeadsService.buildLeadVisibilityWhere` · 16](../src/modules/leads/services/leads.service.ts#L16) → `this.reads.buildLeadVisibilityWhere`
- [`LeadsService.findAll` · 20](../src/modules/leads/services/leads.service.ts#L20) → `this.reads.findAll`
- [`LeadsService.findOne` · 24](../src/modules/leads/services/leads.service.ts#L24) → `this.reads.findOne`

#### Explicit any locations in production

- [`src/common/audit/audit.service.ts`](../src/common/audit/audit.service.ts) — 28, 28, 44, 67, 68, 105
- [`src/common/filters/http-exception.filter.ts`](../src/common/filters/http-exception.filter.ts) — 83, 92, 97, 102, 113, 114, 123, 124, 126, 157, 164
- [`src/common/interfaces/api-response.interface.ts`](../src/common/interfaces/api-response.interface.ts) — 1, 5, 6
- [`src/database/prisma.service.ts`](../src/database/prisma.service.ts) — 40
- [`src/main.ts`](../src/main.ts) — 11, 11
- [`src/modules/attendance/attendance-calculation.service.ts`](../src/modules/attendance/services/attendance-calculation.service.ts) — 95, 157, 427, 491, 550, 568
- [`src/modules/attendance/attendance-check-in.ts`](../src/modules/attendance/attendance-check-in.ts) — 223
- [`src/modules/attendance/attendance-correction.controller.ts`](../src/modules/attendance/controllers/attendance-correction.controller.ts) — 51, 66, 82, 102, 124, 145, 171
- [`src/modules/attendance/attendance-correction.service.ts`](../src/modules/attendance/attendance-correction.service.ts) — 164, 203, 338, 398, 453, 516, 720, 721, 723, 906, 1059
- [`src/modules/attendance/attendance-get-attendance-history.ts`](../src/modules/attendance/attendance-get-attendance-history.ts) — 29, 121, 126, 137, 181
- [`src/modules/attendance/attendance-get-today-attendance.ts`](../src/modules/attendance/attendance-get-today-attendance.ts) — 23
- [`src/modules/attendance/attendance-overtime.controller.ts`](../src/modules/attendance/controllers/attendance-overtime.controller.ts) — 50, 70, 86, 111, 137, 159
- [`src/modules/attendance/attendance-overtime.service.ts`](../src/modules/attendance/attendance-overtime.service.ts) — 208, 282, 335
- [`src/modules/attendance/attendance-reconciliation.controller.ts`](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts) — 60, 80, 101, 121, 142, 166, 202
- [`src/modules/attendance/attendance-reconciliation.service.ts`](../src/modules/attendance/attendance-reconciliation.service.ts) — 42, 128, 213, 472, 483, 586, 613, 631, 815
- [`src/modules/attendance/attendance-shifts.controller.ts`](../src/modules/attendance/controllers/attendance-shifts.controller.ts) — 59, 82, 107, 131, 152, 174, 197, 231, 249
- [`src/modules/attendance/attendance-shifts.service.ts`](../src/modules/attendance/attendance-shifts.service.ts) — 159, 191, 213
- [`src/modules/attendance/attendance-start-break.ts`](../src/modules/attendance/attendance-start-break.ts) — 154
- [`src/modules/attendance/attendance-wfh.controller.ts`](../src/modules/attendance/controllers/attendance-wfh.controller.ts) — 47, 62, 78, 100, 120, 137
- [`src/modules/attendance/attendance-wfh.service.ts`](../src/modules/attendance/attendance-wfh.service.ts) — 99, 159, 209
- [`src/modules/attendance/attendance.controller.ts`](../src/modules/attendance/controllers/attendance.controller.ts) — 46, 60, 74, 88, 100, 115, 138
- [`src/modules/attendance/attendance.utils.ts`](../src/modules/attendance/attendance.utils.ts) — 327, 386
- [`src/modules/attendance/dto/create-correction-request.dto.ts`](../src/modules/attendance/dto/create-correction-request.dto.ts) — 106
- [`src/modules/attendance/dto/create-shift-definition.dto.ts`](../src/modules/attendance/dto/create-shift-definition.dto.ts) — 149, 155
- [`src/modules/auth/auth-service-test-fixture.ts`](../src/modules/auth/auth-service-test-fixture.ts) — 13, 14, 15, 16, 17, 18
- [`src/modules/departments/departments.service.ts`](../src/modules/departments/departments.service.ts) — 389, 406, 410
- [`src/modules/leads/dto/create-lead-activity.dto.ts`](../src/modules/leads/dto/create-lead-activity.dto.ts) — 24
- [`src/modules/leads/dto/lead-response.dto.ts`](../src/modules/leads/dto/lead-response.dto.ts) — 22
- [`src/modules/leads/lead-followups.service.ts`](../src/modules/leads/services/lead-followups.service.ts) — 84, 140
- [`src/modules/leads/lead-pipeline-queries.ts`](../src/modules/leads/lead-pipeline-queries.ts) — 153
- [`src/modules/leads/leads-activity.controller.ts`](../src/modules/leads/controllers/leads-activity.controller.ts) — 37, 54, 68, 87, 108
- [`src/modules/leads/leads-import-export.controller.ts`](../src/modules/leads/controllers/leads-import-export.controller.ts) — 28, 39
- [`src/modules/leads/leads-pipeline.controller.ts`](../src/modules/leads/controllers/leads-pipeline.controller.ts) — 25, 36
- [`src/modules/leads/leads.controller.ts`](../src/modules/leads/controllers/leads.controller.ts) — 43, 62, 77, 95, 118, 136, 159, 184, 205
- [`src/modules/leave/leave-apply-leave-request.ts`](../src/modules/leave/leave-apply-leave-request.ts) — 165
- [`src/modules/leave/leave-cancel-leave-request.ts`](../src/modules/leave/leave-cancel-leave-request.ts) — 32
- [`src/modules/leave/leave-review-cancellation-request.ts`](../src/modules/leave/leave-review-cancellation-request.ts) — 42, 187
- [`src/modules/leave/leave-review-leave-request.ts`](../src/modules/leave/leave-review-leave-request.ts) — 21, 53
- [`src/modules/leave/leave-service-test-fixture.ts`](../src/modules/leave/leave-service-test-fixture.ts) — 8, 9
- [`src/modules/permissions/permissions.service.ts`](../src/modules/permissions/services/permissions.service.ts) — 66
- [`src/modules/roles/roles.service.ts`](../src/modules/roles/roles.service.ts) — 192
- [`src/modules/tasks/storage/clamav-scanner.service.ts`](../src/modules/tasks/storage/services/clamav-scanner.service.ts) — 79
- [`src/modules/tasks/storage/local-storage.provider.ts`](../src/modules/tasks/storage/local-storage.provider.ts) — 91, 145, 190, 214
- [`src/modules/tasks/storage/media-storage.service.ts`](../src/modules/tasks/storage/media-storage.service.ts) — 278
- [`src/modules/tasks/storage/multer-task-attachment.config.ts`](../src/modules/tasks/storage/config/multer-task-attachment.config.ts) — 8, 17, 17, 17, 20, 20, 20
- [`src/modules/tasks/storage/tasks-storage-reconciliation.service.ts`](../src/modules/tasks/storage/services/tasks-storage-reconciliation.service.ts) — 54
- [`src/modules/tasks/task-timer-auto-pause.service.ts`](../src/modules/tasks/services/task-timer-auto-pause.service.ts) — 49
- [`src/modules/tasks/tasks-reassign-task.ts`](../src/modules/tasks/tasks-reassign-task.ts) — 97, 229
- [`src/modules/tasks/tasks-service-test-fixture.ts`](../src/modules/tasks/tasks-service-test-fixture.ts) — 12, 13, 14, 15, 16
- [`src/modules/tasks/tasks-timer.service.ts`](../src/modules/tasks/tasks-timer.service.ts) — 314, 472, 631
- [`src/modules/tasks/tasks-visibility.helper.ts`](../src/modules/tasks/tasks-visibility.helper.ts) — 141, 142, 158, 170
- [`src/modules/tasks/tasks.controller.ts`](../src/modules/tasks/tasks.controller.ts) — 91, 107, 122, 173, 187, 207, 223, 239, 254, 270, 286, 301, 317, 334, 356, 376, 396, 416, 434, 452, 471, 491, 510, 527, 552, 573, 594, 615, 632, 651, 668, 685, 704, 724, 746, 763, 783, 803, 830, 832, 849, 870, 909, 949, 969
- [`src/modules/users/dto/create-user.dto.ts`](../src/modules/users/dto/create-user.dto.ts) — 100
- [`src/modules/users/dto/update-user.dto.ts`](../src/modules/users/dto/update-user.dto.ts) — 65
- [`src/modules/users/dto/user-query.dto.ts`](../src/modules/users/dto/user-query.dto.ts) — 38
- [`src/modules/users/users-create.ts`](../src/modules/users/users-create.ts) — 172, 233
- [`src/modules/users/users-find-all.ts`](../src/modules/users/users-find-all.ts) — 25, 79, 231
- [`src/modules/users/users-resolve-actor-data-scope.ts`](../src/modules/users/users-resolve-actor-data-scope.ts) — 84, 106, 123
- [`src/modules/users/users-routes-accounts.ts`](../src/modules/users/users-routes-accounts.ts) — 39, 76, 101, 127, 165, 214, 259
- [`src/modules/users/users-routes-assignments.ts`](../src/modules/users/users-routes-assignments.ts) — 39, 83, 121
- [`src/modules/users/users-routes-lifecycle.ts`](../src/modules/users/users-routes-lifecycle.ts) — 38, 73, 132, 183, 228, 269
- [`src/modules/users/users-service-test-fixture.ts`](../src/modules/users/users-service-test-fixture.ts) — 12, 13, 14, 15, 16
- [`src/modules/users/users-update.ts`](../src/modules/users/users-update.ts) — 123, 151, 204

#### Provider naming and file taxonomy

Service class suffix, DTO paths and literal exports are explicit counting conventions. Query repositories can be class-based or functions. The catalog below records both with their current files.

The repository-named class is [`LayoutRepository` · 8](../src/modules/insights/layout-repository.ts#L8).

**Repository files**

- [`src/modules/insights/repositories/approval-metrics.ts`](../src/modules/insights/repositories/approval-metrics.ts)
- [`src/modules/insights/repositories/approval-queue-filters.ts`](../src/modules/insights/repositories/approval-queue-filters.ts)
- [`src/modules/insights/repositories/billing-service-projection.ts`](../src/modules/insights/repositories/billing-service-projection.ts)
- [`src/modules/insights/repositories/execution-metrics.ts`](../src/modules/insights/repositories/execution-metrics.ts)
- [`src/modules/insights/repositories/execution-scope.ts`](../src/modules/insights/repositories/execution-scope.ts)
- [`src/modules/insights/repositories/filter-options.ts`](../src/modules/insights/repositories/filter-options.ts)
- [`src/modules/insights/repositories/finance-metrics.ts`](../src/modules/insights/repositories/finance-metrics.ts)
- [`src/modules/insights/repositories/finance-report-rows.ts`](../src/modules/insights/repositories/finance-report-rows.ts)
- [`src/modules/insights/repositories/finance-reports.ts`](../src/modules/insights/repositories/finance-reports.ts)
- [`src/modules/insights/repositories/insight-aging.ts`](../src/modules/insights/repositories/insight-aging.ts)
- [`src/modules/insights/repositories/management-exceptions.ts`](../src/modules/insights/repositories/management-exceptions.ts)
- [`src/modules/insights/repositories/notification-metrics.ts`](../src/modules/insights/repositories/notification-metrics.ts)
- [`src/modules/insights/repositories/notification-report-scan.ts`](../src/modules/insights/repositories/notification-report-scan.ts)
- [`src/modules/insights/repositories/notification-source-scope.ts`](../src/modules/insights/repositories/notification-source-scope.ts)
- [`src/modules/insights/repositories/operational-approvals.ts`](../src/modules/insights/repositories/operational-approvals.ts)
- [`src/modules/insights/repositories/payment-project-scope.ts`](../src/modules/insights/repositories/payment-project-scope.ts)
- [`src/modules/insights/repositories/personal-contributions.ts`](../src/modules/insights/repositories/personal-contributions.ts)
- [`src/modules/insights/repositories/personal-metrics.ts`](../src/modules/insights/repositories/personal-metrics.ts)
- [`src/modules/insights/repositories/personal-performance-report.ts`](../src/modules/insights/repositories/personal-performance-report.ts)
- [`src/modules/insights/repositories/project-cost-reports.ts`](../src/modules/insights/repositories/project-cost-reports.ts)
- [`src/modules/insights/repositories/project-record-reports.ts`](../src/modules/insights/repositories/project-record-reports.ts)
- [`src/modules/insights/repositories/project-risk-projections.ts`](../src/modules/insights/repositories/project-risk-projections.ts)
- [`src/modules/insights/repositories/report-rows.ts`](../src/modules/insights/repositories/report-rows.ts)
- [`src/modules/insights/repositories/sales-attribution.ts`](../src/modules/insights/repositories/sales-attribution.ts)
- [`src/modules/insights/repositories/sales-metrics.ts`](../src/modules/insights/repositories/sales-metrics.ts)
- [`src/modules/insights/repositories/sales-performance.ts`](../src/modules/insights/repositories/sales-performance.ts)
- [`src/modules/insights/repositories/sales-record-reports.ts`](../src/modules/insights/repositories/sales-record-reports.ts)
- [`src/modules/insights/repositories/sales-scope.ts`](../src/modules/insights/repositories/sales-scope.ts)
- [`src/modules/insights/repositories/sales-staff-report.ts`](../src/modules/insights/repositories/sales-staff-report.ts)
- [`src/modules/insights/repositories/support-metrics.ts`](../src/modules/insights/repositories/support-metrics.ts)
- [`src/modules/insights/repositories/support-report-rows.ts`](../src/modules/insights/repositories/support-report-rows.ts)
- [`src/modules/insights/repositories/training-financial-scope.ts`](../src/modules/insights/repositories/training-financial-scope.ts)
- [`src/modules/insights/repositories/training-linked-report.ts`](../src/modules/insights/repositories/training-linked-report.ts)
- [`src/modules/insights/repositories/training-metrics.ts`](../src/modules/insights/repositories/training-metrics.ts)
- [`src/modules/insights/repositories/training-record-reports.ts`](../src/modules/insights/repositories/training-record-reports.ts)
- [`src/modules/insights/repositories/training-staff-report.ts`](../src/modules/insights/repositories/training-staff-report.ts)
- [`src/modules/insights/repositories/training-stipend-report.ts`](../src/modules/insights/repositories/training-stipend-report.ts)
- [`src/modules/insights/repositories/training-workload.ts`](../src/modules/insights/repositories/training-workload.ts)
- [`src/modules/insights/repositories/workforce-availability.ts`](../src/modules/insights/repositories/workforce-availability.ts)
- [`src/modules/insights/repositories/workforce-metrics.ts`](../src/modules/insights/repositories/workforce-metrics.ts)
- [`src/modules/insights/repositories/workforce-record-reports.ts`](../src/modules/insights/repositories/workforce-record-reports.ts)

**DTO source files and class counts**

- [`src/modules/admin-dashboard/dto/index.ts`](../src/modules/admin-dashboard/dto/index.ts) — 0
- [`src/modules/admin-dashboard/dto/query-date-range.dto.ts`](../src/modules/admin-dashboard/dto/query-date-range.dto.ts) — 1 — `QueryDateRangeDto`
- [`src/modules/admin-dashboard/dto/query-employee-activity.dto.ts`](../src/modules/admin-dashboard/dto/query-employee-activity.dto.ts) — 1 — `QueryEmployeeActivityDto`
- [`src/modules/admin-dashboard/dto/query-employee-sessions.dto.ts`](../src/modules/admin-dashboard/dto/query-employee-sessions.dto.ts) — 1 — `QueryEmployeeSessionsDto`
- [`src/modules/admin-dashboard/dto/query-employee-tasks.dto.ts`](../src/modules/admin-dashboard/dto/query-employee-tasks.dto.ts) — 1 — `QueryEmployeeTasksDto`
- [`src/modules/admin-dashboard/dto/query-lead-trend.dto.ts`](../src/modules/admin-dashboard/dto/query-lead-trend.dto.ts) — 1 — `QueryLeadTrendDto`
- [`src/modules/attendance/dto/approve-correction-request.dto.ts`](../src/modules/attendance/dto/approve-correction-request.dto.ts) — 1 — `ApproveCorrectionRequestDto`
- [`src/modules/attendance/dto/approve-overtime-request.dto.ts`](../src/modules/attendance/dto/approve-overtime-request.dto.ts) — 1 — `ApproveOvertimeRequestDto`
- [`src/modules/attendance/dto/assign-shift.dto.ts`](../src/modules/attendance/dto/assign-shift.dto.ts) — 2 — `AssignShiftDto`, `UpdateShiftAssignmentDto`
- [`src/modules/attendance/dto/break-policy.dto.ts`](../src/modules/attendance/dto/break-policy.dto.ts) — 2 — `BreakTypeConfigDto`, `BreakPolicyDto`
- [`src/modules/attendance/dto/check-in.dto.ts`](../src/modules/attendance/dto/check-in.dto.ts) — 1 — `CheckInDto`
- [`src/modules/attendance/dto/check-out.dto.ts`](../src/modules/attendance/dto/check-out.dto.ts) — 1 — `CheckOutDto`
- [`src/modules/attendance/dto/create-correction-request.dto.ts`](../src/modules/attendance/dto/create-correction-request.dto.ts) — 1 — `CreateCorrectionRequestDto`
- [`src/modules/attendance/dto/create-overtime-request.dto.ts`](../src/modules/attendance/dto/create-overtime-request.dto.ts) — 1 — `CreateOvertimeRequestDto`
- [`src/modules/attendance/dto/create-shift-definition.dto.ts`](../src/modules/attendance/dto/create-shift-definition.dto.ts) — 1 — `CreateShiftDefinitionDto`
- [`src/modules/attendance/dto/create-wfh-request.dto.ts`](../src/modules/attendance/dto/create-wfh-request.dto.ts) — 1 — `CreateWfhRequestDto`
- [`src/modules/attendance/dto/query-anomalies.dto.ts`](../src/modules/attendance/dto/query-anomalies.dto.ts) — 1 — `QueryAnomaliesDto`
- [`src/modules/attendance/dto/query-attendance-history.dto.ts`](../src/modules/attendance/dto/query-attendance-history.dto.ts) — 1 — `QueryAttendanceHistoryDto`
- [`src/modules/attendance/dto/query-correction-requests.dto.ts`](../src/modules/attendance/dto/query-correction-requests.dto.ts) — 1 — `QueryCorrectionRequestsDto`
- [`src/modules/attendance/dto/query-overtime-requests.dto.ts`](../src/modules/attendance/dto/query-overtime-requests.dto.ts) — 1 — `QueryOvertimeRequestsDto`
- [`src/modules/attendance/dto/query-reconciliation-runs.dto.ts`](../src/modules/attendance/dto/query-reconciliation-runs.dto.ts) — 1 — `QueryReconciliationRunsDto`
- [`src/modules/attendance/dto/query-reconciliation-status.dto.ts`](../src/modules/attendance/dto/query-reconciliation-status.dto.ts) — 1 — `QueryReconciliationStatusDto`
- [`src/modules/attendance/dto/query-shifts.dto.ts`](../src/modules/attendance/dto/query-shifts.dto.ts) — 1 — `QueryShiftsDto`
- [`src/modules/attendance/dto/query-wfh-requests.dto.ts`](../src/modules/attendance/dto/query-wfh-requests.dto.ts) — 1 — `QueryWfhRequestsDto`
- [`src/modules/attendance/dto/recalculate-attendance.dto.ts`](../src/modules/attendance/dto/recalculate-attendance.dto.ts) — 1 — `RecalculateAttendanceDto`
- [`src/modules/attendance/dto/reject-correction-request.dto.ts`](../src/modules/attendance/dto/reject-correction-request.dto.ts) — 1 — `RejectCorrectionRequestDto`
- [`src/modules/attendance/dto/reject-overtime-request.dto.ts`](../src/modules/attendance/dto/reject-overtime-request.dto.ts) — 1 — `RejectOvertimeRequestDto`
- [`src/modules/attendance/dto/reject-wfh-request.dto.ts`](../src/modules/attendance/dto/reject-wfh-request.dto.ts) — 1 — `RejectWfhRequestDto`
- [`src/modules/attendance/dto/resolve-anomaly.dto.ts`](../src/modules/attendance/dto/resolve-anomaly.dto.ts) — 1 — `ResolveAnomalyDto`
- [`src/modules/attendance/dto/start-break.dto.ts`](../src/modules/attendance/dto/start-break.dto.ts) — 2 — `StartBreakDto`, `EndBreakDto`
- [`src/modules/attendance/dto/trigger-reconciliation.dto.ts`](../src/modules/attendance/dto/trigger-reconciliation.dto.ts) — 1 — `TriggerReconciliationDto`
- [`src/modules/attendance/dto/update-shift-definition.dto.ts`](../src/modules/attendance/dto/update-shift-definition.dto.ts) — 1 — `UpdateShiftDefinitionDto`
- [`src/modules/auth/dto/bootstrap-super-admin.dto.ts`](../src/modules/auth/dto/bootstrap-super-admin.dto.ts) — 1 — `BootstrapSuperAdminDto`
- [`src/modules/auth/dto/refresh-token.dto.ts`](../src/modules/auth/dto/refresh-token.dto.ts) — 1 — `RefreshTokenDto`
- [`src/modules/auth/dto/send-otp.dto.ts`](../src/modules/auth/dto/send-otp.dto.ts) — 1 — `SendOtpDto`
- [`src/modules/auth/dto/verify-otp.dto.ts`](../src/modules/auth/dto/verify-otp.dto.ts) — 1 — `VerifyOtpDto`
- [`src/modules/catalog/dto/catalog-assignments.dto.ts`](../src/modules/catalog/dto/catalog-assignments.dto.ts) — 7 — `AssignmentQueryDto`, `EligibleEmployeeQueryDto`, `AssignmentFieldsDto`, `CreateAssignmentDto`, `UpdateOfferingEmployeeAssignmentDto`, `AssignmentStatusDto`, `AssignmentRouteDto`
- [`src/modules/catalog/dto/catalog-media.dto.ts`](../src/modules/catalog/dto/catalog-media.dto.ts) — 1 — `MediaQueryDto`
- [`src/modules/catalog/dto/catalog.dto.ts`](../src/modules/catalog/dto/catalog.dto.ts) — 13 — `CatalogPageDto`, `CatalogListDto`, `CatalogMasterQueryDto`, `OfferingQueryDto`, `CatalogMasterFieldsDto`, `CreateCatalogMasterDto`, `UpdateCatalogMasterDto`, `CatalogStatusDto`, `OfferingStatusDto`, `OfferingTechnologiesDto`, `DevelopmentOfferingFieldsDto`, `CreateDevelopmentOfferingDto`, `UpdateDevelopmentOfferingDto`
- [`src/modules/catalog/dto/courses.dto.ts`](../src/modules/catalog/dto/courses.dto.ts) — 11 — `CourseFieldsDto`, `CreateCourseDto`, `UpdateCourseDto`, `CourseQueryDto`, `CreateCoursePlanDto`, `UpdateCoursePlanDto`, `CoursePlanQueryDto`, `SyllabusItemDto`, `UpdateSyllabusItemDto`, `SyllabusOrderDto`, `SyllabusOverrideDto`
- [`src/modules/catalog/dto/internships.dto.ts`](../src/modules/catalog/dto/internships.dto.ts) — 5 — `CreateInternshipDto`, `UpdateInternshipDto`, `CreateInternshipPlanDto`, `UpdateInternshipPlanDto`, `InternshipPlanQueryDto`
- [`src/modules/clients/client.dto.ts`](../src/modules/clients/dto/client.dto.ts) — 14 — `ClientFieldsDto`, `ContactDto`, `AddressDto`, `AssignmentDto`, `UpdateAssignmentDto`, `DepartmentDto`, `ManualActivityDto`, `CreateClientDto`, `UpdateClientDto`, `UpdateContactDto`, `UpdateAddressDto`, `ClientPageDto`, `ClientHistoryQuery`, `DepartmentQuery`
- [`src/modules/deals/deal.dto.ts`](../src/modules/deals/dto/deal.dto.ts) — 14 — `DealPricingDto`, `DealTextDto`, `UpdateDealDto`, `DealDraftDto`, `CreateDealDto`, `AssignDealDto`, `CancelDealDto`, `DealListDto`, `DealEmployeeQueryDto`, `DealHistoryDto`, `DealDepartmentDto`, `DealClientSuggestionsDto`, `BusinessConvertLeadDto`, `ReconcileLeadDto`
- [`src/modules/departments/dto/create-department.dto.ts`](../src/modules/departments/dto/create-department.dto.ts) — 1 — `CreateDepartmentDto`
- [`src/modules/departments/dto/query-departments.dto.ts`](../src/modules/departments/dto/query-departments.dto.ts) — 1 — `QueryDepartmentsDto`
- [`src/modules/departments/dto/update-department.dto.ts`](../src/modules/departments/dto/update-department.dto.ts) — 1 — `UpdateDepartmentDto`
- [`src/modules/leads/dto/assign-lead.dto.ts`](../src/modules/leads/dto/assign-lead.dto.ts) — 1 — `AssignLeadDto`
- [`src/modules/leads/dto/create-lead-activity.dto.ts`](../src/modules/leads/dto/create-lead-activity.dto.ts) — 1 — `CreateLeadActivityDto`
- [`src/modules/leads/dto/create-lead-followup.dto.ts`](../src/modules/leads/dto/create-lead-followup.dto.ts) — 2 — `CreateLeadFollowUpDto`, `UpdateLeadFollowUpDto`
- [`src/modules/leads/dto/create-lead.dto.ts`](../src/modules/leads/dto/create-lead.dto.ts) — 1 — `CreateLeadDto`
- [`src/modules/leads/dto/import-leads.dto.ts`](../src/modules/leads/dto/import-leads.dto.ts) — 2 — `ImportLeadRowDto`, `ImportLeadsDto`
- [`src/modules/leads/dto/index.ts`](../src/modules/leads/dto/index.ts) — 0
- [`src/modules/leads/dto/lead-catalog-query.dto.ts`](../src/modules/leads/dto/lead-catalog-query.dto.ts) — 1 — `LeadCatalogQueryDto`
- [`src/modules/leads/dto/lead-classification.dto.ts`](../src/modules/leads/dto/lead-classification.dto.ts) — 1 — `LeadClassificationDto`
- [`src/modules/leads/dto/lead-qualification.dto.ts`](../src/modules/leads/dto/lead-qualification.dto.ts) — 3 — `QualifyLeadDto`, `ChangeLeadStatusDto`, `ConvertLeadDto`
- [`src/modules/leads/dto/lead-response.dto.ts`](../src/modules/leads/dto/lead-response.dto.ts) — 1 — `LeadSummaryDto`
- [`src/modules/leads/dto/public-inquiry.dto.ts`](../src/modules/leads/dto/public-inquiry.dto.ts) — 1 — `PublicInquiryDto`
- [`src/modules/leads/dto/query-leads.dto.ts`](../src/modules/leads/dto/query-leads.dto.ts) — 1 — `QueryLeadsDto`
- [`src/modules/leads/dto/update-lead.dto.ts`](../src/modules/leads/dto/update-lead.dto.ts) — 1 — `UpdateLeadDto`
- [`src/modules/leave/dto/adjust-leave-balance.dto.ts`](../src/modules/leave/dto/adjust-leave-balance.dto.ts) — 1 — `AdjustLeaveBalanceDto`
- [`src/modules/leave/dto/apply-leave-request.dto.ts`](../src/modules/leave/dto/apply-leave-request.dto.ts) — 1 — `ApplyLeaveRequestDto`
- [`src/modules/leave/dto/create-cancellation-request.dto.ts`](../src/modules/leave/dto/create-cancellation-request.dto.ts) — 1 — `CreateCancellationRequestDto`
- [`src/modules/leave/dto/create-holiday.dto.ts`](../src/modules/leave/dto/create-holiday.dto.ts) — 1 — `CreateHolidayDto`
- [`src/modules/leave/dto/create-leave-type.dto.ts`](../src/modules/leave/dto/create-leave-type.dto.ts) — 1 — `CreateLeaveTypeDto`
- [`src/modules/leave/dto/create-policy-version.dto.ts`](../src/modules/leave/dto/create-policy-version.dto.ts) — 1 — `CreatePolicyVersionDto`
- [`src/modules/leave/dto/create-weekly-off-policy.dto.ts`](../src/modules/leave/dto/create-weekly-off-policy.dto.ts) — 1 — `CreateWeeklyOffPolicyDto`
- [`src/modules/leave/dto/query-leave.dto.ts`](../src/modules/leave/dto/query-leave.dto.ts) — 7 — `QueryLeaveRequestsDto`, `QueryLeaveBalancesDto`, `QueryLeaveTransactionsDto`, `QueryHolidaysDto`, `QueryWeeklyOffPoliciesDto`, `QueryLeaveCalendarDto`, `QueryLeaveReportDto`
- [`src/modules/leave/dto/review-cancellation-request.dto.ts`](../src/modules/leave/dto/review-cancellation-request.dto.ts) — 1 — `ReviewCancellationRequestDto`
- [`src/modules/leave/dto/review-leave-request.dto.ts`](../src/modules/leave/dto/review-leave-request.dto.ts) — 1 — `ReviewLeaveRequestDto`
- [`src/modules/leave/dto/sync-google-holidays.dto.ts`](../src/modules/leave/dto/sync-google-holidays.dto.ts) — 1 — `SyncGoogleHolidaysDto`
- [`src/modules/leave/dto/update-holiday.dto.ts`](../src/modules/leave/dto/update-holiday.dto.ts) — 1 — `UpdateHolidayDto`
- [`src/modules/leave/dto/update-leave-type.dto.ts`](../src/modules/leave/dto/update-leave-type.dto.ts) — 1 — `UpdateLeaveTypeDto`
- [`src/modules/permissions/dto/create-permission.dto.ts`](../src/modules/permissions/dto/create-permission.dto.ts) — 1 — `CreatePermissionDto`
- [`src/modules/permissions/dto/permission-query.dto.ts`](../src/modules/permissions/dto/permission-query.dto.ts) — 1 — `PermissionQueryDto`
- [`src/modules/permissions/dto/update-permission.dto.ts`](../src/modules/permissions/dto/update-permission.dto.ts) — 1 — `UpdatePermissionDto`
- [`src/modules/roles/dto/assign-permissions.dto.ts`](../src/modules/roles/dto/assign-permissions.dto.ts) — 1 — `AssignPermissionsDto`
- [`src/modules/roles/dto/create-role.dto.ts`](../src/modules/roles/dto/create-role.dto.ts) — 1 — `CreateRoleDto`
- [`src/modules/roles/dto/permission-assignment-item.dto.ts`](../src/modules/roles/dto/permission-assignment-item.dto.ts) — 1 — `PermissionAssignmentItemDto`
- [`src/modules/roles/dto/role-query.dto.ts`](../src/modules/roles/dto/role-query.dto.ts) — 1 — `RoleQueryDto`
- [`src/modules/roles/dto/update-role.dto.ts`](../src/modules/roles/dto/update-role.dto.ts) — 1 — `UpdateRoleDto`
- [`src/modules/tasks/dto/approve-task-review.dto.ts`](../src/modules/tasks/dto/approve-task-review.dto.ts) — 1 — `ApproveTaskReviewDto`
- [`src/modules/tasks/dto/assign-task.dto.ts`](../src/modules/tasks/dto/assign-task.dto.ts) — 1 — `AssignTaskDto`
- [`src/modules/tasks/dto/create-task-attachment.dto.ts`](../src/modules/tasks/dto/create-task-attachment.dto.ts) — 1 — `CreateTaskAttachmentDto`
- [`src/modules/tasks/dto/create-task-comment.dto.ts`](../src/modules/tasks/dto/create-task-comment.dto.ts) — 1 — `CreateTaskCommentDto`
- [`src/modules/tasks/dto/create-task-tag.dto.ts`](../src/modules/tasks/dto/create-task-tag.dto.ts) — 1 — `CreateTaskTagDto`
- [`src/modules/tasks/dto/create-task.dto.ts`](../src/modules/tasks/dto/create-task.dto.ts) — 1 — `CreateTaskDto`
- [`src/modules/tasks/dto/pause-task-timer.dto.ts`](../src/modules/tasks/dto/pause-task-timer.dto.ts) — 1 — `PauseTaskTimerDto`
- [`src/modules/tasks/dto/play-task-timer.dto.ts`](../src/modules/tasks/dto/play-task-timer.dto.ts) — 1 — `PlayTaskTimerDto`
- [`src/modules/tasks/dto/query-employee-performance-report.dto.ts`](../src/modules/tasks/dto/query-employee-performance-report.dto.ts) — 1 — `QueryEmployeePerformanceReportDto`
- [`src/modules/tasks/dto/query-my-tasks.dto.ts`](../src/modules/tasks/dto/query-my-tasks.dto.ts) — 1 — `QueryMyTasksDto`
- [`src/modules/tasks/dto/query-my-time-summary.dto.ts`](../src/modules/tasks/dto/query-my-time-summary.dto.ts) — 1 — `QueryMyTimeSummaryDto`
- [`src/modules/tasks/dto/query-overdue-tasks-report.dto.ts`](../src/modules/tasks/dto/query-overdue-tasks-report.dto.ts) — 1 — `QueryOverdueTasksReportDto`
- [`src/modules/tasks/dto/query-review-summary-report.dto.ts`](../src/modules/tasks/dto/query-review-summary-report.dto.ts) — 1 — `QueryReviewSummaryReportDto`
- [`src/modules/tasks/dto/query-task-comments.dto.ts`](../src/modules/tasks/dto/query-task-comments.dto.ts) — 1 — `QueryTaskCommentsDto`
- [`src/modules/tasks/dto/query-task-dashboard.dto.ts`](../src/modules/tasks/dto/query-task-dashboard.dto.ts) — 1 — `QueryTaskDashboardDto`
- [`src/modules/tasks/dto/query-task-summary-report.dto.ts`](../src/modules/tasks/dto/query-task-summary-report.dto.ts) — 1 — `QueryTaskSummaryReportDto`
- [`src/modules/tasks/dto/query-task-time-entries.dto.ts`](../src/modules/tasks/dto/query-task-time-entries.dto.ts) — 1 — `QueryTaskTimeEntriesDto`
- [`src/modules/tasks/dto/query-task-time-summary.dto.ts`](../src/modules/tasks/dto/query-task-time-summary.dto.ts) — 1 — `QueryTaskTimeSummaryDto`
- [`src/modules/tasks/dto/query-tasks.dto.ts`](../src/modules/tasks/dto/query-tasks.dto.ts) — 1 — `QueryTasksDto`
- [`src/modules/tasks/dto/query-working-hours-report.dto.ts`](../src/modules/tasks/dto/query-working-hours-report.dto.ts) — 1 — `QueryWorkingHoursReportDto`
- [`src/modules/tasks/dto/reject-task-review.dto.ts`](../src/modules/tasks/dto/reject-task-review.dto.ts) — 1 — `RejectTaskReviewDto`
- [`src/modules/tasks/dto/request-changes.dto.ts`](../src/modules/tasks/dto/request-changes.dto.ts) — 1 — `RequestChangesDto`
- [`src/modules/tasks/dto/resume-task-timer.dto.ts`](../src/modules/tasks/dto/resume-task-timer.dto.ts) — 1 — `ResumeTaskTimerDto`
- [`src/modules/tasks/dto/stop-task-timer.dto.ts`](../src/modules/tasks/dto/stop-task-timer.dto.ts) — 1 — `StopTaskTimerDto`
- [`src/modules/tasks/dto/submit-task.dto.ts`](../src/modules/tasks/dto/submit-task.dto.ts) — 1 — `SubmitTaskDto`
- [`src/modules/tasks/dto/task-execution.dto.ts`](../src/modules/tasks/dto/task-execution.dto.ts) — 1 — `TaskExecutionDto`
- [`src/modules/tasks/dto/update-task-comment.dto.ts`](../src/modules/tasks/dto/update-task-comment.dto.ts) — 1 — `UpdateTaskCommentDto`
- [`src/modules/tasks/dto/update-task.dto.ts`](../src/modules/tasks/dto/update-task.dto.ts) — 1 — `UpdateTaskDto`
- [`src/modules/training/training.dto.ts`](../src/modules/training/dto/training.dto.ts) — 2 — `TrainingBatchQueryDto`, `TrainingEnrollmentDto`
- [`src/modules/users/dto/assign-user-departments.dto.ts`](../src/modules/users/dto/assign-user-departments.dto.ts) — 2 — `UserDepartmentItemDto`, `AssignUserDepartmentsDto`
- [`src/modules/users/dto/assign-user-permissions.dto.ts`](../src/modules/users/dto/assign-user-permissions.dto.ts) — 2 — `UserPermissionOverrideItemDto`, `AssignUserPermissionsDto`
- [`src/modules/users/dto/assign-user-roles.dto.ts`](../src/modules/users/dto/assign-user-roles.dto.ts) — 1 — `AssignUserRolesDto`
- [`src/modules/users/dto/create-user.dto.ts`](../src/modules/users/dto/create-user.dto.ts) — 1 — `CreateUserDto`
- [`src/modules/users/dto/employee-profile.dto.ts`](../src/modules/users/dto/employee-profile.dto.ts) — 1 — `EmployeeProfileDto`
- [`src/modules/users/dto/is-valid-user-profile.decorator.ts`](../src/modules/users/decorators/is-valid-user-profile.decorator.ts) — 1 — `IsValidUserProfileConstraint`
- [`src/modules/users/dto/restore-user.dto.ts`](../src/modules/users/dto/restore-user.dto.ts) — 1 — `RestoreUserDto`
- [`src/modules/users/dto/update-employee-profile.dto.ts`](../src/modules/users/dto/update-employee-profile.dto.ts) — 1 — `UpdateEmployeeProfileDto`
- [`src/modules/users/dto/update-user-status.dto.ts`](../src/modules/users/dto/update-user-status.dto.ts) — 1 — `UpdateUserStatusDto`
- [`src/modules/users/dto/update-user.dto.ts`](../src/modules/users/dto/update-user.dto.ts) — 1 — `UpdateUserDto`
- [`src/modules/users/dto/user-query.dto.ts`](../src/modules/users/dto/user-query.dto.ts) — 1 — `UserQueryDto`

**Literal constants exported from production source**

- [`PERMISSIONS_KEY` · 3](../src/common/decorators/require-permissions.decorator.ts#L3)
- [`REQUIRE_ANY_PERMISSIONS_KEY` · 7](../src/common/decorators/require-permissions.decorator.ts#L7)
- [`ASIA_KOLKATA_TIMEZONE` · 7](../src/modules/admin-dashboard/admin-dashboard.utils.ts#L7)
- [`activeLoginIdentity` · 4](../src/modules/auth/auth-eligibility.ts#L4)
- [`IS_PUBLIC_KEY` · 3](../src/modules/auth/decorators/public.decorator.ts#L3)
- [`registerHeadings` · 9](../src/modules/billing/billing-report-exports.ts#L9)
- [`courseType` · 24](../src/modules/catalog/catalog-course-queries.ts#L24)
- [`development` · 21](../src/modules/catalog/catalog-offering-records.ts#L21)
- [`activeCatalogParent` · 22](../src/modules/catalog/catalog-offering-records.ts#L22)
- [`staff` · 17](../src/modules/catalog/catalog-test-fixture.ts#L17)
- [`primary` · 18](../src/modules/catalog/catalog-test-fixture.ts#L18)
- [`offering` · 20](../src/modules/catalog/catalog-test-fixture.ts#L20)
- [`category` · 33](../src/modules/catalog/catalog-test-fixture.ts#L33)
- [`draft` · 40](../src/modules/catalog/catalog-test-fixture.ts#L40)
- [`actor` · 20](../src/modules/catalog/course-test-fixture.ts#L20)
- [`info` · 21](../src/modules/catalog/course-test-fixture.ts#L21)
- [`course` · 26](../src/modules/catalog/course-test-fixture.ts#L26)
- [`plan` · 35](../src/modules/catalog/course-test-fixture.ts#L35)
- [`newCourse` · 49](../src/modules/catalog/course-test-fixture.ts#L49)
- [`newPlan` · 55](../src/modules/catalog/course-test-fixture.ts#L55)
- [`insightPermissions` · 11](../src/modules/insights/insight-contract.ts#L11)
- [`reports` · 46](../src/modules/insights/report-catalog.ts#L46)
- [`sourceReport` · 117](../src/modules/insights/report-catalog.ts#L117)
- [`approvalQueueLabels` · 1](../src/modules/insights/repositories/approval-queue-filters.ts#L1)
- [`reportRows` · 159](../src/modules/insights/repositories/report-rows.ts#L159)
- [`punctualityBasis` · 8](../src/modules/insights/repositories/workforce-metrics.ts#L8)
- [`recalculatedLate` · 9](../src/modules/insights/repositories/workforce-metrics.ts#L9)
- [`leadConflictMessage` · 7](../src/modules/leads/lead-enquiry.ts#L7)
- [`supportKinds` · 53](../src/modules/notifications/notification-events.ts#L53)
- [`eventTypes` · 63](../src/modules/notifications/notification-events.ts#L63)
- [`modules` · 64](../src/modules/notifications/notification-events.ts#L64)
- [`allowedConditions` · 65](../src/modules/notifications/notification-events.ts#L65)
- [`chequeHoldWhere` · 10](../src/modules/payments/payment-cheque-hold.ts#L10)
- [`withoutChequeHold` · 13](../src/modules/payments/payment-cheque-hold.ts#L13)
- [`terminalProjects` · 9](../src/modules/projects/project-access.ts#L9)
- [`projectTransitions` · 14](../src/modules/projects/project-lifecycle.ts#L14)
- [`developmentMilestones` · 12](../src/modules/projects/project-milestones.ts#L12)
- [`amountLimit` · 5](../src/modules/quotations/quotation-calculation.ts#L5)
- [`createFields` · 12](../src/modules/quotations/quotation-input.ts#L12)
- [`transitionPermission` · 19](../src/modules/quotations/quotation-lifecycle.service.ts#L19)
- [`supportLock` · 17](../src/modules/support/support-tickets.ts#L17)
- [`ASIA_KOLKATA_TIMEZONE` · 6](../src/modules/tasks/task-time.utils.ts#L6)
- [`terminal` · 9](../src/modules/training/training-access.ts#L9)

**Named utility and helper files**

- [`src/modules/admin-dashboard/admin-dashboard.utils.ts`](../src/modules/admin-dashboard/admin-dashboard.utils.ts)
- [`src/modules/attendance/attendance-interval.utils.ts`](../src/modules/attendance/attendance-interval.utils.ts)
- [`src/modules/attendance/attendance.utils.ts`](../src/modules/attendance/attendance.utils.ts)
- [`src/modules/leads/lead-date.util.ts`](../src/modules/leads/utils/lead-date.util.ts)
- [`src/modules/leads/lead-phone.util.ts`](../src/modules/leads/utils/lead-phone.util.ts)
- [`src/modules/leave/leave.utils.ts`](../src/modules/leave/leave.utils.ts)
- [`src/modules/payments/bank-recon-helpers.ts`](../src/modules/payments/bank-recon-helpers.ts)
- [`src/modules/payments/payment-gst-helpers.ts`](../src/modules/payments/payment-gst-helpers.ts)
- [`src/modules/tasks/storage/file-validation.utils.ts`](../src/modules/tasks/storage/file-validation.utils.ts)
- [`src/modules/tasks/task-time.utils.ts`](../src/modules/tasks/task-time.utils.ts)
- [`src/modules/tasks/tasks-visibility.helper.ts`](../src/modules/tasks/tasks-visibility.helper.ts)

## Appendix D — Exact API operation inventory

Method and path pairs are in source controller scan order with inherited routes resolved. Swagger confirms the complete set. The response column shows codes documented by the running Swagger endpoint and schemas when declared. A method returning an inferred payload is traced to the method or delegated provider. HTTP defaults, middleware, filters and explicit response handlers constrain runtime behavior, along with the guards and policies in the business services.

The running Swagger document provides response status declarations but no response content schema for any operation. The full list includes 698 staff JWT operations and 28 bootstrap, session or public/capability operations. Permission metadata is quoted symbolically from source to preserve references to registry constants and any/all semantics. A blank permission decorator cell for a staff route can still require service-level authorization. Internal type names record the DTO binding; unknown parameters are validated downstream where implemented.

Swagger lists 726 method/path pairs across 592 distinct paths. The observed source-vs-Swagger distinct path-order difference is 0 positions. Capture actual dispatch in isolated route tests rather than using Swagger serialization as dispatch evidence. Swagger JSON/UI, assets and automatic adapter HEAD/OPTIONS are outside the business REST total.

### AppModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api` | [`AppController.getHello` · 8](../src/app.controller.ts#L8) | — | — | `200` · `Type string` |

### HealthModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/health` | [`HealthController.checkHealth` · 5](../src/health/health.controller.ts#L5) | — | — | `200` · `Handler response` |

### AuthModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `POST /api/auth/bootstrap-super-admin` | [`AuthController.bootstrapSuperAdmin` · 34](../src/modules/auth/controllers/auth.controller.ts#L34) | — | `Body dto BootstrapSuperAdminDto` · `Headers userAgent string ('user-agent')` · `Swagger application/json BootstrapSuperAdminDto` | `201` · `403` · `@HttpCode(HttpStatus.CREATED)` · `Handler response` |
| `POST /api/auth/send-otp` | [`AuthController.sendOtp` · 68](../src/modules/auth/controllers/auth.controller.ts#L68) | — | `Body dto SendOtpDto` · `Headers userAgent string ('user-agent')` · `Swagger application/json SendOtpDto` | `200` · `429` · `@HttpCode(HttpStatus.OK)` · `Handler response` |
| `POST /api/auth/verify-otp` | [`AuthController.verifyOtp` · 96](../src/modules/auth/controllers/auth.controller.ts#L96) | — | `Body dto VerifyOtpDto` · `Headers userAgent string ('user-agent')` · `Swagger application/json VerifyOtpDto` | `200` · `401` · `@HttpCode(HttpStatus.OK)` · `Handler response` |
| `POST /api/auth/refresh` | [`AuthController.refresh` · 125](../src/modules/auth/controllers/auth.controller.ts#L125) | — | `Body dto RefreshTokenDto` · `Headers userAgent string ('user-agent')` · `Swagger application/json RefreshTokenDto` | `200` · `401` · `@HttpCode(HttpStatus.OK)` · `Handler response` |
| `POST /api/auth/logout` | [`AuthController.logout` · 153](../src/modules/auth/controllers/auth.controller.ts#L153) | `@UseGuards(JwtAuthGuard)` | `CurrentUser user JwtPayload` · `Headers userAgent string ('user-agent')` | `200` · `@HttpCode(HttpStatus.OK)` · `Handler response` |
| `POST /api/auth/logout-all` | [`AuthController.logoutAll` · 182](../src/modules/auth/controllers/auth.controller.ts#L182) | `@UseGuards(JwtAuthGuard)` | `CurrentUser user JwtPayload` · `Headers userAgent string ('user-agent')` | `200` · `@HttpCode(HttpStatus.OK)` · `Handler response` |
| `GET /api/auth/me` | [`AuthController.getMe` · 206](../src/modules/auth/controllers/auth.controller.ts#L206) | `@UseGuards(JwtAuthGuard)` | `CurrentUser user JwtPayload` | `200` · `Handler response` |

### PermissionsModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `POST /api/permissions` | [`PermissionsController.create` · 37](../src/modules/permissions/controllers/permissions.controller.ts#L37) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('permissions.assign')` | `Body dto CreatePermissionDto` · `CurrentUser user JwtPayload` · `Swagger application/json CreatePermissionDto` | `201` · `409` · `@HttpCode(HttpStatus.CREATED)` · `Handler response` |
| `GET /api/permissions` | [`PermissionsController.findAll` · 58](../src/modules/permissions/controllers/permissions.controller.ts#L58) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('permissions.view')` | `Query query PermissionQueryDto` | `200` · `Handler response` |
| `GET /api/permissions/modules` | [`PermissionsController.findGroupedByModule` · 74](../src/modules/permissions/controllers/permissions.controller.ts#L74) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('permissions.view')` | — | `200` · `Handler response` |
| `GET /api/permissions/:id` | [`PermissionsController.findOne` · 93](../src/modules/permissions/controllers/permissions.controller.ts#L93) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('permissions.view')` | `Param id string ('id')` | `200` · `404` · `Handler response` |
| `PATCH /api/permissions/:id` | [`PermissionsController.update` · 107](../src/modules/permissions/controllers/permissions.controller.ts#L107) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('permissions.assign')` | `Param id string ('id')` · `Body dto UpdatePermissionDto` · `CurrentUser user JwtPayload` · `Swagger application/json UpdatePermissionDto` | `200` · `404` · `Handler response` |
| `DELETE /api/permissions/:id` | [`PermissionsController.remove` · 125](../src/modules/permissions/controllers/permissions.controller.ts#L125) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('permissions.assign')` | `Param id string ('id')` · `CurrentUser user JwtPayload` | `200` · `400` · `Handler response` |

### RolesModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `POST /api/roles` | [`RolesController.create` · 40](../src/modules/roles/controllers/roles.controller.ts#L40) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.create')` | `Body dto CreateRoleDto` · `CurrentUser user JwtPayload` · `Swagger application/json CreateRoleDto` | `201` · `403` · `409` · `@HttpCode(HttpStatus.CREATED)` · `Handler response` |
| `GET /api/roles` | [`RolesController.findAll` · 62](../src/modules/roles/controllers/roles.controller.ts#L62) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.view')` | `Query query RoleQueryDto` | `200` · `Handler response` |
| `GET /api/roles/:id` | [`RolesController.findOne` · 78](../src/modules/roles/controllers/roles.controller.ts#L78) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.view')` | `Param id string ('id')` | `200` · `404` · `Handler response` |
| `PATCH /api/roles/:id` | [`RolesController.update` · 92](../src/modules/roles/controllers/roles.controller.ts#L92) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.update')` | `Param id string ('id')` · `Body dto UpdateRoleDto` · `CurrentUser user JwtPayload` · `Swagger application/json UpdateRoleDto` | `200` · `403` · `404` · `Handler response` |
| `DELETE /api/roles/:id` | [`RolesController.remove` · 111](../src/modules/roles/controllers/roles.controller.ts#L111) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.delete')` | `Param id string ('id')` · `CurrentUser user JwtPayload` | `200` · `400` · `Handler response` |
| `PATCH /api/roles/:id/restore` | [`RolesController.restore` · 130](../src/modules/roles/controllers/roles.controller.ts#L130) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.delete')` | `Param id string ('id')` · `CurrentUser user JwtPayload` | `200` · `400` · `403` · `404` · `Handler response` |
| `GET /api/roles/:id/permissions` | [`RolesController.getPermissions` · 152](../src/modules/roles/controllers/roles.controller.ts#L152) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.view')` | `Param id string ('id')` | `200` · `Handler response` |
| `PUT /api/roles/:id/permissions` | [`RolesController.replacePermissions` · 165](../src/modules/roles/controllers/roles.controller.ts#L165) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.assign')` | `Param id string ('id')` · `Body dto AssignPermissionsDto` · `CurrentUser user JwtPayload` · `Swagger application/json AssignPermissionsDto` | `200` · `403` · `Handler response` |
| `POST /api/roles/:id/permissions` | [`RolesController.addPermission` · 191](../src/modules/roles/controllers/roles.controller.ts#L191) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.assign')` | `Param id string ('id')` · `Body dto PermissionAssignmentItemDto` · `CurrentUser user JwtPayload` · `Swagger application/json PermissionAssignmentItemDto` | `200` · `403` · `@HttpCode(HttpStatus.OK)` · `Handler response` |
| `DELETE /api/roles/:id/permissions/:permissionId` | [`RolesController.removePermission` · 215](../src/modules/roles/controllers/roles.controller.ts#L215) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.assign')` | `Param id string ('id')` · `Param permissionId string ('permissionId')` · `CurrentUser user JwtPayload` | `200` · `403` · `Handler response` |

### UsersModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `POST /api/users` | [`UserAccountsRoutes.create` · 12](../src/modules/users/users-routes-accounts.ts#L12) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('users.create')` | `Body dto CreateUserDto` · `CurrentUser actor any` · `Swagger application/json CreateUserDto` | `201` · `400` · `403` · `409` · `@HttpCode(HttpStatus.CREATED)` · `Handler response` |
| `GET /api/users` | [`UserAccountsRoutes.findAll` · 55](../src/modules/users/users-routes-accounts.ts#L55) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('users.view')` | `Query query UserQueryDto` · `CurrentUser actor any` | `200` · `400` · `403` · `Handler response` |
| `GET /api/users/me` | [`UserAccountsRoutes.getMe` · 91](../src/modules/users/users-routes-accounts.ts#L91) | `JwtAuthGuard, PermissionsGuard` | `CurrentUser actor any` | `200` · `Handler response` |
| `PATCH /api/users/me` | [`UserAccountsRoutes.updateMe` · 115](../src/modules/users/users-routes-accounts.ts#L115) | `JwtAuthGuard, PermissionsGuard` | `Body dto UpdateUserDto` · `CurrentUser actor any` · `Swagger application/json UpdateUserDto` | `200` · `Handler response` |
| `GET /api/users/:id` | [`UserAccountsRoutes.findOne` · 143](../src/modules/users/users-routes-accounts.ts#L143) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('users.view')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `403` · `404` · `Handler response` |
| `PATCH /api/users/:id` | [`UserAccountsRoutes.update` · 180](../src/modules/users/users-routes-accounts.ts#L180) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('users.update')` | `Param id string ('id')` · `Body dto UpdateUserDto` · `CurrentUser actor any` · `Swagger application/json UpdateUserDto` | `200` · `400` · `403` · `404` · `409` · `Handler response` |
| `PATCH /api/users/:id/status` | [`UserAccountsRoutes.updateStatus` · 230](../src/modules/users/users-routes-accounts.ts#L230) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('users.update')` | `Param id string ('id')` · `Body dto UpdateUserStatusDto` · `CurrentUser actor any` · `Swagger application/json UpdateUserStatusDto` | `200` · `400` · `403` · `404` · `Handler response` |
| `DELETE /api/users/:id` | [`UserLifecycleRoutes.remove` · 10](../src/modules/users/users-routes-lifecycle.ts#L10) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('users.delete')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `400` · `403` · `404` · `Handler response` |
| `POST /api/users/restore` | [`UserLifecycleRoutes.restoreByIdentifier` · 51](../src/modules/users/users-routes-lifecycle.ts#L51) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('users.delete')` | `Body dto RestoreUserDto` · `CurrentUser actor any` · `Swagger application/json RestoreUserDto` | `200` · `400` · `404` · `@HttpCode(HttpStatus.OK)` · `Handler response` |
| `PATCH /api/users/:id/restore` | [`UserLifecycleRoutes.restore` · 95](../src/modules/users/users-routes-lifecycle.ts#L95) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('users.delete')` | `Param id string ('id')` · `Body dto RestoreUserDto` · `CurrentUser actor any` · `Swagger application/json RestoreUserDto` | `200` · `400` · `403` · `404` · `409` · `Handler response` |
| `PUT /api/users/:id/roles` | [`UserLifecycleRoutes.replaceRoles` · 155](../src/modules/users/users-routes-lifecycle.ts#L155) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.assign')` | `Param id string ('id')` · `Body dto AssignUserRolesDto` · `CurrentUser actor any` · `Swagger application/json AssignUserRolesDto` | `200` · `400` · `403` · `404` · `Handler response` |
| `POST /api/users/:id/roles` | [`UserLifecycleRoutes.addRoles` · 199](../src/modules/users/users-routes-lifecycle.ts#L199) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.assign')` | `Param id string ('id')` · `Body dto AssignUserRolesDto` · `CurrentUser actor any` · `Swagger application/json AssignUserRolesDto` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Handler response` |
| `DELETE /api/users/:id/roles/:roleId` | [`UserLifecycleRoutes.removeRole` · 244](../src/modules/users/users-routes-lifecycle.ts#L244) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('roles.assign')` | `Param id string ('id')` · `Param roleId string ('roleId')` · `CurrentUser actor any` | `200` · `403` · `404` · `Handler response` |
| `PUT /api/users/:id/departments` | [`UserAssignmentsRoutes.replaceDepartments` · 10](../src/modules/users/users-routes-assignments.ts#L10) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('departments.update')` | `Param id string ('id')` · `Body dto AssignUserDepartmentsDto` · `CurrentUser actor any` · `Swagger application/json AssignUserDepartmentsDto` | `200` · `400` · `403` · `404` · `Handler response` |
| `PUT /api/users/:id/permissions` | [`UserAssignmentsRoutes.replacePermissions` · 55](../src/modules/users/users-routes-assignments.ts#L55) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('permissions.assign')` | `Param id string ('id')` · `Body dto AssignUserPermissionsDto` · `CurrentUser actor any` · `Swagger application/json AssignUserPermissionsDto` | `200` · `400` · `403` · `404` · `Handler response` |
| `GET /api/users/:id/permissions` | [`UserAssignmentsRoutes.getEffectivePermissions` · 99](../src/modules/users/users-routes-assignments.ts#L99) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('users.view')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `403` · `404` · `Handler response` |

### AttendanceModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `POST /api/attendance/shifts` | [`AttendanceShiftsController.createShift` · 47](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L47) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.manage_shifts')` | `Body dto CreateShiftDefinitionDto` · `CurrentUser actor any` · `Swagger application/json CreateShiftDefinitionDto` | `201` · `400` · `409` · `Via this.shiftsService.createShiftDefinition` |
| `GET /api/attendance/shifts` | [`AttendanceShiftsController.listShifts` · 64](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L64) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view')` | `Query query QueryShiftsDto` | `200` · `Via this.shiftsService.findAllShiftDefinitions` |
| `GET /api/attendance/shifts/my-assignments` | [`AttendanceShiftsController.getMyAssignments` · 75](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L75) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view')` | `CurrentUser actor any` | `200` · `Via this.shiftsService.getEmployeeShiftAssignments` |
| `GET /api/attendance/shifts/effective/:userId` | [`AttendanceShiftsController.getEffectiveShift` · 90](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L90) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view')` | `Param userId string ('userId')` · `Query date string ('date')` · `CurrentUser actor any` | `200` · `Via this.shiftsService.getEffectiveShiftForDate` |
| `GET /api/attendance/shifts/assignments/:userId` | [`AttendanceShiftsController.getEmployeeAssignments` · 119](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L119) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view')` | `Param userId string ('userId')` · `CurrentUser actor any` | `200` · `403` · `Via this.shiftsService.getEmployeeShiftAssignments` |
| `POST /api/attendance/shifts/assign` | [`AttendanceShiftsController.assignShift` · 140](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L140) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.manage_shifts')` | `Body dto AssignShiftDto` · `CurrentUser actor any` · `Swagger application/json AssignShiftDto` | `201` · `403` · `409` · `Via this.shiftsService.assignShiftToEmployee` |
| `PATCH /api/attendance/shifts/assignments/:assignmentId` | [`AttendanceShiftsController.updateAssignment` · 161](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L161) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.manage_shifts')` | `Param assignmentId string ('assignmentId')` · `Body dto UpdateShiftAssignmentDto` · `CurrentUser actor any` · `Swagger application/json UpdateShiftAssignmentDto` | `200` · `409` · `Via this.shiftsService.updateShiftAssignment` |
| `DELETE /api/attendance/shifts/assignments/:assignmentId` | [`AttendanceShiftsController.deleteAssignment` · 184](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L184) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.manage_shifts')` | `Param assignmentId string ('assignmentId')` · `CurrentUser actor any` | `200` · `400` · `@HttpCode(HttpStatus.OK)` · `Via this.shiftsService.deleteShiftAssignment` |
| `GET /api/attendance/shifts/:id` | [`AttendanceShiftsController.getShiftById` · 206](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L206) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view')` | `Param id string ('id')` | `200` · `404` · `Via this.shiftsService.findShiftDefinitionById` |
| `PATCH /api/attendance/shifts/:id` | [`AttendanceShiftsController.updateShift` · 219](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L219) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.manage_shifts')` | `Param id string ('id')` · `Body dto UpdateShiftDefinitionDto` · `CurrentUser actor any` · `Swagger application/json UpdateShiftDefinitionDto` | `200` · `404` · `Via this.shiftsService.updateShiftDefinition` |
| `DELETE /api/attendance/shifts/:id` | [`AttendanceShiftsController.deleteShift` · 236](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L236) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.manage_shifts')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `400` · `@HttpCode(HttpStatus.OK)` · `Via this.shiftsService.deleteShiftDefinition` |
| `POST /api/attendance/check-in` | [`AttendanceController.checkIn` · 36](../src/modules/attendance/controllers/attendance.controller.ts#L36) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.check_in')` | `Body dto CheckInDto` · `CurrentUser actor any` · `Swagger application/json CheckInDto` | `201` · `400` · `409` · `Via this.attendanceService.checkIn` |
| `POST /api/attendance/check-out` | [`AttendanceController.checkOut` · 50](../src/modules/attendance/controllers/attendance.controller.ts#L50) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.check_out')` | `Body dto CheckOutDto` · `CurrentUser actor any` · `Swagger application/json CheckOutDto` | `200` · `400` · `@HttpCode(HttpStatus.OK)` · `Via this.attendanceService.checkOut` |
| `POST /api/attendance/breaks/start` | [`AttendanceController.startBreak` · 64](../src/modules/attendance/controllers/attendance.controller.ts#L64) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.break_manage')` | `Body dto StartBreakDto` · `CurrentUser actor any` · `Swagger application/json StartBreakDto` | `201` · `400` · `409` · `Via this.attendanceService.startBreak` |
| `POST /api/attendance/breaks/end` | [`AttendanceController.endBreak` · 78](../src/modules/attendance/controllers/attendance.controller.ts#L78) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.break_manage')` | `Body dto EndBreakDto` · `CurrentUser actor any` · `Swagger application/json EndBreakDto` | `200` · `400` · `@HttpCode(HttpStatus.OK)` · `Via this.attendanceService.endBreak` |
| `GET /api/attendance/today` | [`AttendanceController.getToday` · 92](../src/modules/attendance/controllers/attendance.controller.ts#L92) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view')` | `CurrentUser actor any` | `200` · `Via this.attendanceService.getTodayAttendance` |
| `GET /api/attendance/history` | [`AttendanceController.getHistory` · 104](../src/modules/attendance/controllers/attendance.controller.ts#L104) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view')` | `Query query QueryAttendanceHistoryDto` · `CurrentUser actor any` | `200` · `403` · `Via this.attendanceService.getAttendanceHistory` |
| `POST /api/attendance/records/:recordId/recalculate` | [`AttendanceController.recalculate` · 124](../src/modules/attendance/controllers/attendance.controller.ts#L124) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.manage_shifts')` | `Param recordId string ('recordId')` · `Body dto RecalculateAttendanceDto` · `CurrentUser actor any` · `Swagger application/json RecalculateAttendanceDto` | `200` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.attendanceService.recalculateRecord` |
| `POST /api/attendance/overtime` | [`AttendanceOvertimeController.createRequest` · 38](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L38) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.request_overtime')` | `Body dto CreateOvertimeRequestDto` · `CurrentUser actor any` · `Swagger application/json CreateOvertimeRequestDto` | `201` · `400` · `409` · `Via this.overtimeService.createRequest` |
| `GET /api/attendance/overtime/my-requests` | [`AttendanceOvertimeController.getMyRequests` · 60](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L60) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.request_overtime')` | `Query query QueryOvertimeRequestsDto` · `CurrentUser actor any` | `200` · `Via this.overtimeService.getMyRequests` |
| `GET /api/attendance/overtime` | [`AttendanceOvertimeController.getScopedRequests` · 75](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L75) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view_overtime')` | `Query query QueryOvertimeRequestsDto` · `CurrentUser actor any` | `200` · `403` · `Via this.overtimeService.getScopedRequests` |
| `POST /api/attendance/overtime/:id/approve` | [`AttendanceOvertimeController.approveRequest` · 95](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L95) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.approve_overtime')` | `Param id string ('id')` · `Body dto ApproveOvertimeRequestDto` · `CurrentUser actor any` · `Swagger application/json ApproveOvertimeRequestDto` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.overtimeService.approveRequest` |
| `POST /api/attendance/overtime/:id/reject` | [`AttendanceOvertimeController.rejectRequest` · 121](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L121) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.approve_overtime')` | `Param id string ('id')` · `Body dto RejectOvertimeRequestDto` · `CurrentUser actor any` · `Swagger application/json RejectOvertimeRequestDto` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.overtimeService.rejectRequest` |
| `POST /api/attendance/overtime/:id/cancel` | [`AttendanceOvertimeController.cancelRequest` · 147](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L147) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.request_overtime')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.overtimeService.cancelRequest` |
| `POST /api/attendance/wfh` | [`AttendanceWfhController.createRequest` · 35](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L35) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.request_wfh')` | `Body dto CreateWfhRequestDto` · `CurrentUser actor any` · `Swagger application/json CreateWfhRequestDto` | `201` · `400` · `409` · `Via this.wfhService.createRequest` |
| `GET /api/attendance/wfh/my-requests` | [`AttendanceWfhController.getMyRequests` · 52](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L52) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.request_wfh')` | `Query query QueryWfhRequestsDto` · `CurrentUser actor any` | `200` · `Via this.wfhService.getMyRequests` |
| `GET /api/attendance/wfh` | [`AttendanceWfhController.getScopedRequests` · 67](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L67) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view_wfh')` | `Query query QueryWfhRequestsDto` · `CurrentUser actor any` | `200` · `403` · `Via this.wfhService.getScopedRequests` |
| `POST /api/attendance/wfh/:id/approve` | [`AttendanceWfhController.approveRequest` · 87](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L87) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.approve_wfh')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.wfhService.approveRequest` |
| `POST /api/attendance/wfh/:id/reject` | [`AttendanceWfhController.rejectRequest` · 104](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L104) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.approve_wfh')` | `Param id string ('id')` · `Body dto RejectWfhRequestDto` · `CurrentUser actor any` · `Swagger application/json RejectWfhRequestDto` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.wfhService.rejectRequest` |
| `POST /api/attendance/wfh/:id/cancel` | [`AttendanceWfhController.cancelRequest` · 125](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L125) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.request_wfh')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.wfhService.cancelRequest` |
| `POST /api/attendance/corrections` | [`AttendanceCorrectionController.createRequest` · 39](../src/modules/attendance/controllers/attendance-correction.controller.ts#L39) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.correct_own')` | `Body dto CreateCorrectionRequestDto` · `CurrentUser actor any` · `Swagger application/json CreateCorrectionRequestDto` | `201` · `400` · `409` · `Via this.correctionService.createRequest` |
| `GET /api/attendance/corrections/my-requests` | [`AttendanceCorrectionController.getMyRequests` · 56](../src/modules/attendance/controllers/attendance-correction.controller.ts#L56) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.correct_own')` | `Query query QueryCorrectionRequestsDto` · `CurrentUser actor any` | `200` · `Via this.correctionService.getMyRequests` |
| `GET /api/attendance/corrections` | [`AttendanceCorrectionController.getScopedRequests` · 71](../src/modules/attendance/controllers/attendance-correction.controller.ts#L71) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.review_correction')` | `Query query QueryCorrectionRequestsDto` · `CurrentUser actor any` | `200` · `403` · `Via this.correctionService.getScopedRequests` |
| `GET /api/attendance/corrections/:id` | [`AttendanceCorrectionController.getRequestById` · 91](../src/modules/attendance/controllers/attendance-correction.controller.ts#L91) | `JwtAuthGuard, PermissionsGuard` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `403` · `404` · `Via this.correctionService.getRequestById` |
| `POST /api/attendance/corrections/:id/cancel` | [`AttendanceCorrectionController.cancelRequest` · 111](../src/modules/attendance/controllers/attendance-correction.controller.ts#L111) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.correct_own')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.correctionService.cancelRequest` |
| `POST /api/attendance/corrections/:id/approve` | [`AttendanceCorrectionController.approveRequest` · 129](../src/modules/attendance/controllers/attendance-correction.controller.ts#L129) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.approve_correction')` | `Param id string ('id')` · `Body dto ApproveCorrectionRequestDto` · `CurrentUser actor any` · `Swagger application/json ApproveCorrectionRequestDto` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.correctionService.approveRequest` |
| `POST /api/attendance/corrections/:id/reject` | [`AttendanceCorrectionController.rejectRequest` · 155](../src/modules/attendance/controllers/attendance-correction.controller.ts#L155) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.approve_correction')` | `Param id string ('id')` · `Body dto RejectCorrectionRequestDto` · `CurrentUser actor any` · `Swagger application/json RejectCorrectionRequestDto` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.correctionService.rejectRequest` |
| `POST /api/attendance/reconciliation/run` | [`AttendanceReconciliationController.triggerReconciliation` · 38](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L38) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.reconcile')` | `Body dto TriggerReconciliationDto` · `CurrentUser actor any` · `Swagger application/json TriggerReconciliationDto` | `200` · `400` · `403` · `@HttpCode(HttpStatus.OK)` · `Via this.reconciliationService.executeReconciliation` |
| `GET /api/attendance/reconciliation/runs` | [`AttendanceReconciliationController.listRuns` · 69](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L69) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.reconcile')` | `Query query QueryReconciliationRunsDto` · `CurrentUser actor any` | `200` · `Via this.reconciliationService.listRuns` |
| `GET /api/attendance/reconciliation/runs/:id` | [`AttendanceReconciliationController.getRunDetails` · 89](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L89) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.reconcile')` | `Param runId string ('id')` · `CurrentUser actor any` | `200` · `404` · `Via this.reconciliationService.getRunDetails` |
| `GET /api/attendance/reconciliation/status` | [`AttendanceReconciliationController.getReconciliationStatus` · 110](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L110) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view')` | `Query query QueryReconciliationStatusDto` · `CurrentUser actor any` | `200` · `Via this.reconciliationService.getReconciliationStatus` |
| `GET /api/attendance/anomalies` | [`AttendanceReconciliationController.listAnomalies` · 131](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L131) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view_anomalies')` | `Query query QueryAnomaliesDto` · `CurrentUser actor any` | `200` · `Via this.reconciliationService.listAnomalies` |
| `GET /api/attendance/anomalies/:recordId` | [`AttendanceReconciliationController.getAnomalyDetails` · 151](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L151) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.view_anomalies')` | `Param recordId string ('recordId')` · `CurrentUser actor any` | `200` · `404` · `Via this.reconciliationService.getAnomalyDetails` |
| `POST /api/attendance/anomalies/:recordId/resolve` | [`AttendanceReconciliationController.resolveAnomaly` · 175](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L175) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('attendance.resolve_incident')` | `Param recordId string ('recordId')` · `Body dto ResolveAnomalyDto` · `CurrentUser actor any` · `Swagger application/json ResolveAnomalyDto` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.reconciliationService.resolveAnomaly` |

### TasksModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `POST /api/tasks` | [`TasksController.createTask` · 79](../src/modules/tasks/tasks.controller.ts#L79) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.create')` | `Body dto CreateTaskDto` · `CurrentUser actor any` · `Swagger application/json CreateTaskDto` | `201` · `400` · `403` · `Via this.tasksService.createTask` |
| `GET /api/tasks` | [`TasksController.findTasks` · 96](../src/modules/tasks/tasks.controller.ts#L96) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.view')` | `Query query QueryTasksDto` · `CurrentUser actor any` | `200` · `403` · `Via this.tasksService.findTasks` |
| `GET /api/tasks/my-tasks` | [`TasksController.findMyTasks` · 112](../src/modules/tasks/tasks.controller.ts#L112) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.view_own')` | `Query query QueryMyTasksDto` · `CurrentUser actor any` | `200` · `Via this.tasksService.findMyTasks` |
| `GET /api/tasks/tags` | [`TasksController.listTags` · 127](../src/modules/tasks/tasks.controller.ts#L127) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.view', 'tasks.manage_tags')` | — | `200` · `Via this.tasksService.listTags` |
| `POST /api/tasks/tags` | [`TasksController.createTag` · 138](../src/modules/tasks/tasks.controller.ts#L138) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.manage_tags')` | `Body dto CreateTaskTagDto` · `Swagger application/json CreateTaskTagDto` | `201` · `400` · `403` · `Via this.tasksService.createTag` |
| `DELETE /api/tasks/tags/:tagId` | [`TasksController.deleteTag` · 151](../src/modules/tasks/tasks.controller.ts#L151) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.manage_tags')` | `Param tagId string ('tagId')` | `200` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksService.deleteTag` |
| `GET /api/tasks/timer/active` | [`TasksController.getActiveTimer` · 165](../src/modules/tasks/tasks.controller.ts#L165) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.timer.view_active')` | `CurrentUser actor any` | `200` · `Via this.tasksTimerService.getActiveTimer` |
| `GET /api/tasks/my-time-summary` | [`TasksController.getMyTimeSummary` · 177](../src/modules/tasks/tasks.controller.ts#L177) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.time.view_own', 'tasks.time.view_summary')` | `Query query QueryMyTimeSummaryDto` · `CurrentUser actor any` | `200` · `Via this.tasksTimerService.getMyTimeSummary` |
| `GET /api/tasks/dashboard/my` | [`TasksController.getEmployeeDashboard` · 196](../src/modules/tasks/tasks.controller.ts#L196) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('dashboard.view', 'tasks.view_own')` | `Query query QueryTaskDashboardDto` · `CurrentUser actor any` | `200` · `403` · `Via this.tasksReportsService.getEmployeeDashboard` |
| `GET /api/tasks/dashboard/team` | [`TasksController.getTeamDashboard` · 212](../src/modules/tasks/tasks.controller.ts#L212) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('reports.view', 'tasks.view')` | `Query query QueryTaskDashboardDto` · `CurrentUser actor any` | `200` · `403` · `Via this.tasksReportsService.getTeamDashboard` |
| `GET /api/tasks/dashboard/organization` | [`TasksController.getOrganizationDashboard` · 228](../src/modules/tasks/tasks.controller.ts#L228) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('reports.view')` | `Query query QueryTaskDashboardDto` · `CurrentUser actor any` | `200` · `403` · `Via this.tasksReportsService.getOrganizationDashboard` |
| `GET /api/tasks/reports/summary` | [`TasksController.getTaskSummaryReport` · 244](../src/modules/tasks/tasks.controller.ts#L244) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('reports.view', 'tasks.view')` | `Query query QueryTaskSummaryReportDto` · `CurrentUser actor any` | `200` · `Via this.tasksReportsService.getTaskSummaryReport` |
| `GET /api/tasks/reports/working-hours` | [`TasksController.getWorkingHoursReport` · 259](../src/modules/tasks/tasks.controller.ts#L259) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.time.view', 'tasks.time.view_summary', 'reports.view')` | `Query query QueryWorkingHoursReportDto` · `CurrentUser actor any` | `200` · `403` · `Via this.tasksReportsService.getWorkingHoursReport` |
| `GET /api/tasks/reports/employee-performance` | [`TasksController.getEmployeePerformanceReport` · 275](../src/modules/tasks/tasks.controller.ts#L275) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('reports.view', 'tasks.view')` | `Query query QueryEmployeePerformanceReportDto` · `CurrentUser actor any` | `200` · `403` · `Via this.tasksReportsService.getEmployeePerformanceReport` |
| `GET /api/tasks/reports/overdue` | [`TasksController.getOverdueTasksReport` · 291](../src/modules/tasks/tasks.controller.ts#L291) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('reports.view', 'tasks.view')` | `Query query QueryOverdueTasksReportDto` · `CurrentUser actor any` | `200` · `Via this.tasksReportsService.getOverdueTasksReport` |
| `GET /api/tasks/reports/reviews` | [`TasksController.getReviewSummaryReport` · 306](../src/modules/tasks/tasks.controller.ts#L306) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('reports.view', 'tasks.review', 'tasks.approve')` | `Query query QueryReviewSummaryReportDto` · `CurrentUser actor any` | `200` · `403` · `Via this.tasksReportsService.getReviewSummaryReport` |
| `GET /api/tasks/:id` | [`TasksController.findTaskById` · 322](../src/modules/tasks/tasks.controller.ts#L322) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.view', 'tasks.view_own')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `404` · `Via this.tasksService.findTaskById` |
| `POST /api/tasks/:id/timer/play` | [`TasksController.playTimer` · 339](../src/modules/tasks/tasks.controller.ts#L339) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.timer.play')` | `Param id string ('id')` · `Body dto PlayTaskTimerDto` · `CurrentUser actor any` · `Swagger application/json PlayTaskTimerDto` | `200` · `400` · `403` · `404` · `409` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksTimerService.playTimer` |
| `POST /api/tasks/:id/timer/pause` | [`TasksController.pauseTimer` · 361](../src/modules/tasks/tasks.controller.ts#L361) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.timer.pause')` | `Param id string ('id')` · `Body dto PauseTaskTimerDto` · `CurrentUser actor any` · `Swagger application/json PauseTaskTimerDto` | `200` · `400` · `403` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksTimerService.pauseTimer` |
| `POST /api/tasks/:id/timer/resume` | [`TasksController.resumeTimer` · 381](../src/modules/tasks/tasks.controller.ts#L381) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.timer.resume')` | `Param id string ('id')` · `Body dto ResumeTaskTimerDto` · `CurrentUser actor any` · `Swagger application/json ResumeTaskTimerDto` | `200` · `400` · `403` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksTimerService.resumeTimer` |
| `POST /api/tasks/:id/timer/stop` | [`TasksController.stopTimer` · 401](../src/modules/tasks/tasks.controller.ts#L401) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.timer.stop')` | `Param id string ('id')` · `Body dto StopTaskTimerDto` · `CurrentUser actor any` · `Swagger application/json StopTaskTimerDto` | `200` · `400` · `403` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksTimerService.stopTimer` |
| `GET /api/tasks/:id/time-entries` | [`TasksController.getTimeEntries` · 421](../src/modules/tasks/tasks.controller.ts#L421) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.time.view', 'tasks.time.view_own')` | `Param id string ('id')` · `Query query QueryTaskTimeEntriesDto` · `CurrentUser actor any` | `200` · `404` · `Via this.tasksTimerService.getTimeEntries` |
| `GET /api/tasks/:id/time-summary` | [`TasksController.getTimeSummary` · 439](../src/modules/tasks/tasks.controller.ts#L439) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.time.view_summary', 'tasks.time.view_own')` | `Param id string ('id')` · `Query query QueryTaskTimeSummaryDto` · `CurrentUser actor any` | `200` · `404` · `Via this.tasksTimerService.getTimeSummary` |
| `PATCH /api/tasks/:id` | [`TasksController.updateTask` · 457](../src/modules/tasks/tasks.controller.ts#L457) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.update')` | `Param id string ('id')` · `Body dto UpdateTaskDto` · `CurrentUser actor any` · `Swagger application/json UpdateTaskDto` | `200` · `400` · `404` · `Via this.tasksService.updateTask` |
| `PATCH /api/tasks/:id/assign` | [`TasksController.reassignTask` · 476](../src/modules/tasks/tasks.controller.ts#L476) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.assign')` | `Param id string ('id')` · `Body dto AssignTaskDto` · `CurrentUser actor any` · `Swagger application/json AssignTaskDto` | `200` · `400` · `404` · `409` · `Via this.tasksService.reassignTask` |
| `DELETE /api/tasks/:id` | [`TasksController.deleteTask` · 496](../src/modules/tasks/tasks.controller.ts#L496) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.delete')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `400` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksService.deleteTask` |
| `GET /api/tasks/:id/history` | [`TasksController.getTaskHistory` · 515](../src/modules/tasks/tasks.controller.ts#L515) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.view_history', 'tasks.view_own')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `404` · `Via this.tasksService.getTaskHistory` |
| `POST /api/tasks/:id/submit` | [`TasksController.submitTask` · 536](../src/modules/tasks/tasks.controller.ts#L536) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.submit')` | `Param id string ('id')` · `Body dto SubmitTaskDto` · `CurrentUser actor any` · `Swagger application/json SubmitTaskDto` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.submitTaskForReview` |
| `POST /api/tasks/:id/approve` | [`TasksController.approveTask` · 557](../src/modules/tasks/tasks.controller.ts#L557) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.approve')` | `Param id string ('id')` · `Body dto ApproveTaskReviewDto` · `CurrentUser actor any` · `Swagger application/json ApproveTaskReviewDto` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.approveTaskReview` |
| `POST /api/tasks/:id/reviews/:reviewId/approve` | [`TasksController.approveTaskReview` · 578](../src/modules/tasks/tasks.controller.ts#L578) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.approve')` | `Param id string ('id')` · `Param reviewId string ('reviewId')` · `Body dto ApproveTaskReviewDto` · `CurrentUser actor any` · `Swagger application/json ApproveTaskReviewDto` | `200` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.approveTaskReview` |
| `POST /api/tasks/:id/request-changes` | [`TasksController.requestChanges` · 599](../src/modules/tasks/tasks.controller.ts#L599) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.review', 'tasks.approve')` | `Param id string ('id')` · `Body dto RequestChangesDto` · `CurrentUser actor any` · `Swagger application/json RequestChangesDto` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.requestChangesOnReview` |
| `POST /api/tasks/:id/reviews/:reviewId/request-changes` | [`TasksController.requestChangesOnReview` · 620](../src/modules/tasks/tasks.controller.ts#L620) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.review', 'tasks.approve')` | `Param id string ('id')` · `Param reviewId string ('reviewId')` · `Body dto RequestChangesDto` · `CurrentUser actor any` · `Swagger application/json RequestChangesDto` | `200` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.requestChangesOnReview` |
| `POST /api/tasks/:id/reject` | [`TasksController.rejectTask` · 637](../src/modules/tasks/tasks.controller.ts#L637) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.approve')` | `Param id string ('id')` · `Body dto RejectTaskReviewDto` · `CurrentUser actor any` · `Swagger application/json RejectTaskReviewDto` | `200` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.rejectTaskReview` |
| `POST /api/tasks/:id/reviews/:reviewId/reject` | [`TasksController.rejectTaskReview` · 656](../src/modules/tasks/tasks.controller.ts#L656) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.approve')` | `Param id string ('id')` · `Param reviewId string ('reviewId')` · `Body dto RejectTaskReviewDto` · `CurrentUser actor any` · `Swagger application/json RejectTaskReviewDto` | `200` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.rejectTaskReview` |
| `GET /api/tasks/:id/reviews` | [`TasksController.listReviews` · 673](../src/modules/tasks/tasks.controller.ts#L673) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.view', 'tasks.view_own')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `404` · `Via this.tasksWorkflowService.listTaskReviews` |
| `POST /api/tasks/:id/cancel` | [`TasksController.cancelTask` · 690](../src/modules/tasks/tasks.controller.ts#L690) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.update')` | `Param id string ('id')` · `Body reason string ('reason')` · `CurrentUser actor any` | `200` · `400` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.cancelTask` |
| `POST /api/tasks/:id/reopen` | [`TasksController.reopenTask` · 709](../src/modules/tasks/tasks.controller.ts#L709) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.approve')` | `Param id string ('id')` · `Body reason string ('reason')` · `CurrentUser actor any` | `200` · `400` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.reopenTask` |
| `POST /api/tasks/:id/comments` | [`TasksController.addComment` · 733](../src/modules/tasks/tasks.controller.ts#L733) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.comment')` | `Param id string ('id')` · `Body dto CreateTaskCommentDto` · `CurrentUser actor any` · `Swagger application/json CreateTaskCommentDto` | `201` · `400` · `404` · `Via this.tasksWorkflowService.addComment` |
| `GET /api/tasks/:id/comments` | [`TasksController.listComments` · 751](../src/modules/tasks/tasks.controller.ts#L751) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.view', 'tasks.view_own')` | `Param id string ('id')` · `Query query QueryTaskCommentsDto` · `CurrentUser actor any` | `200` · `404` · `Via this.tasksWorkflowService.listComments` |
| `PATCH /api/tasks/:id/comments/:commentId` | [`TasksController.updateComment` · 768](../src/modules/tasks/tasks.controller.ts#L768) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.comment')` | `Param id string ('id')` · `Param commentId string ('commentId')` · `Body dto UpdateTaskCommentDto` · `CurrentUser actor any` · `Swagger application/json UpdateTaskCommentDto` | `200` · `403` · `404` · `Via this.tasksWorkflowService.updateComment` |
| `DELETE /api/tasks/:id/comments/:commentId` | [`TasksController.deleteComment` · 788](../src/modules/tasks/tasks.controller.ts#L788) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.comment')` | `Param id string ('id')` · `Param commentId string ('commentId')` · `CurrentUser actor any` | `200` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.deleteComment` |
| `POST /api/tasks/:id/attachments` | [`TasksController.addAttachment` · 812](../src/modules/tasks/tasks.controller.ts#L812) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.attachment')` | `Param id string ('id')` · `CurrentUser actor any` · `Body dto CreateTaskAttachmentDto` · `UploadedFile file any` · `Swagger multipart/form-data CreateTaskAttachmentDto / application/json CreateTaskAttachmentDto` | `201` · `400` · `403` · `404` · `413` · `422` · `@UseInterceptors(FileInterceptor('file', getTaskAttachmentMulterOptions()))` · `Via this.tasksWorkflowService.addAttachment` |
| `GET /api/tasks/:id/attachments` | [`TasksController.listAttachments` · 837](../src/modules/tasks/tasks.controller.ts#L837) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.view', 'tasks.view_own')` | `Param id string ('id')` · `CurrentUser actor any` | `200` · `403` · `404` · `Via this.tasksWorkflowService.listAttachments` |
| `GET /api/tasks/:id/attachments/:attachmentId/download` | [`TasksController.downloadAttachment` · 854](../src/modules/tasks/tasks.controller.ts#L854) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.view', 'tasks.view_own')` | `Param id string ('id')` · `Param attachmentId string ('attachmentId')` · `CurrentUser actor any` · `Res res Response` | `200` · `403` · `404` · `423` · `Handler response` |
| `GET /api/tasks/:id/attachments/:attachmentId/preview` | [`TasksController.previewAttachment` · 892](../src/modules/tasks/tasks.controller.ts#L892) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.view', 'tasks.view_own')` | `Param id string ('id')` · `Param attachmentId string ('attachmentId')` · `CurrentUser actor any` · `Res res Response` | `200` · `400` · `403` · `404` · `423` · `Handler response` |
| `POST /api/tasks/:id/attachments/:attachmentId/rescan` | [`TasksController.rescanAttachment` · 932](../src/modules/tasks/tasks.controller.ts#L932) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions('tasks.approve', 'tasks.review')` | `Param id string ('id')` · `Param attachmentId string ('attachmentId')` · `CurrentUser actor any` | `200` · `403` · `404` · `409` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.rescanAttachment` |
| `DELETE /api/tasks/:id/attachments/:attachmentId` | [`TasksController.deleteAttachment` · 954](../src/modules/tasks/tasks.controller.ts#L954) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('tasks.attachment')` | `Param id string ('id')` · `Param attachmentId string ('attachmentId')` · `CurrentUser actor any` | `200` · `403` · `404` · `@HttpCode(HttpStatus.OK)` · `Via this.tasksWorkflowService.deleteAttachment` |

### ClientModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/clients` | [`ClientController.list` · 18](../src/modules/clients/controllers/client.controller.ts#L18) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Query query ClientPageDto` | `200` · `Via this.clients.list` |
| `GET /api/clients/archived` | [`ClientController.archived` · 23](../src/modules/clients/controllers/client.controller.ts#L23) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Query query ClientPageDto` | `200` · `Via this.clients.list` |
| `GET /api/clients/lookup` | [`ClientController.lookup` · 28](../src/modules/clients/controllers/client.controller.ts#L28) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Query query ClientPageDto` | `200` · `Via this.clients.list` |
| `GET /api/clients/lookups/departments` | [`ClientController.departments` · 33](../src/modules/clients/controllers/client.controller.ts#L33) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Query query DepartmentQuery` | `200` · `Via this.clients.departments` |
| `GET /api/clients/:id` | [`ClientController.detail` · 38](../src/modules/clients/controllers/client.controller.ts#L38) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Query archived boolean ('archived', new ParseBoolPipe({ optional: true }))` | `200` · `Via this.clients.detail` |
| `POST /api/clients` | [`ClientController.create` · 44](../src/modules/clients/controllers/client.controller.ts#L44) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Body dto CreateClientDto` · `Swagger application/json CreateClientDto` | `201` · `Via this.clients.save` |
| `PATCH /api/clients/:id` | [`ClientController.update` · 49](../src/modules/clients/controllers/client.controller.ts#L49) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Body dto UpdateClientDto` · `Swagger application/json UpdateClientDto` | `200` · `Via this.clients.save` |
| `PATCH /api/clients/:id/status` | [`ClientController.status` · 54](../src/modules/clients/controllers/client.controller.ts#L54) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Body dto CatalogStatusDto` · `Swagger application/json CatalogStatusDto` | `200` · `Via this.clients.lifecycle` |
| `DELETE /api/clients/:id` | [`ClientController.archive` · 59](../src/modules/clients/controllers/client.controller.ts#L59) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` | `200` · `Via this.clients.lifecycle` |
| `POST /api/clients/:id/restore` | [`ClientController.restore` · 64](../src/modules/clients/controllers/client.controller.ts#L64) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` | `200` · `@HttpCode(200)` · `Via this.clients.lifecycle` |
| `PATCH /api/clients/:id/department` | [`ClientController.move` · 70](../src/modules/clients/controllers/client.controller.ts#L70) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Body dto DepartmentDto` · `Swagger application/json DepartmentDto` | `200` · `Via this.clients.move` |
| `GET /api/clients/:id/activities` | [`ClientController.activities` · 75](../src/modules/clients/controllers/client.controller.ts#L75) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Query query ClientHistoryQuery` | `200` · `Via this.clients.activities` |
| `POST /api/clients/:id/activities` | [`ClientController.addActivity` · 80](../src/modules/clients/controllers/client.controller.ts#L80) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Body dto ManualActivityDto` · `Swagger application/json ManualActivityDto` | `201` · `Via this.clients.addActivity` |
| `GET /api/clients/:id/employees` | [`ClientController.employees` · 85](../src/modules/clients/controllers/client.controller.ts#L85) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Query query CatalogPageDto` | `200` · `Via this.relationships.lookup` |
| `POST /api/clients/:id/contacts` | [`ClientChildrenController.createContact` · 20](../src/modules/clients/controllers/client-children.controller.ts#L20) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Body dto ContactDto` · `Swagger application/json ContactDto` | `201` · `Via this.children.change` |
| `PATCH /api/clients/:id/contacts/:childId` | [`ClientChildrenController.updateContact` · 25](../src/modules/clients/controllers/client-children.controller.ts#L25) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Param childId string ('childId')` · `Body dto UpdateContactDto` · `Swagger application/json UpdateContactDto` | `200` · `Via this.children.change` |
| `POST /api/clients/:id/addresses` | [`ClientChildrenController.createAddress` · 31](../src/modules/clients/controllers/client-children.controller.ts#L31) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Body dto AddressDto` · `Swagger application/json AddressDto` | `201` · `Via this.children.change` |
| `PATCH /api/clients/:id/addresses/:childId` | [`ClientChildrenController.updateAddress` · 36](../src/modules/clients/controllers/client-children.controller.ts#L36) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Param childId string ('childId')` · `Body dto UpdateAddressDto` · `Swagger application/json UpdateAddressDto` | `200` · `Via this.children.change` |
| `POST /api/clients/:id/assignments` | [`ClientChildrenController.createAssignment` · 42](../src/modules/clients/controllers/client-children.controller.ts#L42) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Body dto AssignmentDto` · `Swagger application/json AssignmentDto` | `201` · `Via this.children.change` |
| `PATCH /api/clients/:id/assignments/:childId` | [`ClientChildrenController.updateAssignment` · 47](../src/modules/clients/controllers/client-children.controller.ts#L47) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Param childId string ('childId')` · `Body dto UpdateAssignmentDto` · `Swagger application/json UpdateAssignmentDto` | `200` · `Via this.children.change` |
| `GET /api/clients/:id/:kind` | [`ClientChildrenController.list` · 53](../src/modules/clients/controllers/client-children.controller.ts#L53) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Param kind ChildKind ('kind', childKind)` · `Query query ClientHistoryQuery` | `200` · `Via this.children.list` |
| `DELETE /api/clients/:id/:kind/:childId` | [`ClientChildrenController.archive` · 59](../src/modules/clients/controllers/client-children.controller.ts#L59) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Param kind ChildKind ('kind', childKind)` · `Param childId string ('childId')` | `200` · `Via this.children.lifecycle` |
| `POST /api/clients/:id/:kind/:childId/restore` | [`ClientChildrenController.restore` · 65](../src/modules/clients/controllers/client-children.controller.ts#L65) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Param kind ChildKind ('kind', childKind)` · `Param childId string ('childId')` | `200` · `@HttpCode(200)` · `Via this.children.lifecycle` |
| `PATCH /api/clients/:id/:kind/:childId/status` | [`ClientChildrenController.status` · 72](../src/modules/clients/controllers/client-children.controller.ts#L72) | `JwtAuthGuard` | `CurrentUser actor ClientActor` · `Param id string ('id')` · `Param kind ChildKind ('kind', childKind)` · `Param childId string ('childId')` · `Body dto CatalogStatusDto` · `Swagger application/json CatalogStatusDto` | `200` · `Via this.children.lifecycle` |

### LeadsModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/leads/catalog/categories` | [`LeadsCatalogController.categories` · 16](../src/modules/leads/controllers/leads-catalog.controller.ts#L16) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(catalogPermissions.select)` | `Query query LeadCatalogQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.catalog.categories` |
| `GET /api/leads/catalog/offerings` | [`LeadsCatalogController.offerings` · 21](../src/modules/leads/controllers/leads-catalog.controller.ts#L21) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(catalogPermissions.select)` | `Query query LeadCatalogQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.catalog.offerings` |
| `POST /api/leads/public/inquire` | [`LeadsPublicController.submitInquiry` · 22](../src/modules/leads/controllers/leads-public.controller.ts#L22) | — | `Body dto PublicInquiryDto` · `Headers userAgent string ('user-agent')` · `Swagger application/json PublicInquiryDto` | `201` · `Via this.leadSourcesService.handlePublicInquiry` |
| `POST /api/leads/:id/activities` | [`LeadsActivityController.createActivity` · 32](../src/modules/leads/controllers/leads-activity.controller.ts#L32) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.update')` | `Param leadId string ('id')` · `Body dto CreateLeadActivityDto` · `Req req any` · `Swagger application/json CreateLeadActivityDto` | `201` · `Handler response` |
| `GET /api/leads/:id/timeline` | [`LeadsActivityController.getTimeline` · 52](../src/modules/leads/controllers/leads-activity.controller.ts#L52) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.view')` | `Param leadId string ('id')` · `Req req any` | `200` · `Handler response` |
| `POST /api/leads/:id/follow-ups` | [`LeadsActivityController.createFollowUp` · 63](../src/modules/leads/controllers/leads-activity.controller.ts#L63) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.update')` | `Param leadId string ('id')` · `Body dto CreateLeadFollowUpDto` · `Req req any` · `Swagger application/json CreateLeadFollowUpDto` | `201` · `Handler response` |
| `GET /api/leads/follow-ups/my` | [`LeadsActivityController.getMyFollowUps` · 83](../src/modules/leads/controllers/leads-activity.controller.ts#L83) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.view')` | `Query status FollowUpStatus ('status')` · `Req req any` | `200` · `Handler response` |
| `PUT /api/leads/follow-ups/:id` | [`LeadsActivityController.updateFollowUp` · 103](../src/modules/leads/controllers/leads-activity.controller.ts#L103) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.update')` | `Param followUpId string ('id')` · `Body dto UpdateLeadFollowUpDto` · `Req req any` · `Swagger application/json UpdateLeadFollowUpDto` | `200` · `Handler response` |
| `POST /api/leads/import` | [`LeadsImportExportController.importLeads` · 26](../src/modules/leads/controllers/leads-import-export.controller.ts#L26) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.import')` | `Body dto ImportLeadsDto` · `Req req any` · `Swagger application/json ImportLeadsDto` | `201` · `Handler response` |
| `GET /api/leads/export` | [`LeadsImportExportController.exportLeads` · 37](../src/modules/leads/controllers/leads-import-export.controller.ts#L37) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.export')` | `Req req any` · `Res res Response` | `200` · `Handler response` |
| `GET /api/leads/pipeline/stages` | [`LeadsPipelineController.getStages` · 12](../src/modules/leads/controllers/leads-pipeline.controller.ts#L12) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.view')` | — | `200` · `Handler response` |
| `GET /api/leads/metrics/summary` | [`LeadsPipelineController.getSummaryMetrics` · 23](../src/modules/leads/controllers/leads-pipeline.controller.ts#L23) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.view')` | `Req req any` | `200` · `Handler response` |
| `GET /api/leads/metrics/pipeline` | [`LeadsPipelineController.getPipelineMetrics` · 34](../src/modules/leads/controllers/leads-pipeline.controller.ts#L34) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.view')` | `Req req any` | `200` · `Handler response` |
| `POST /api/leads` | [`LeadsController.create` · 39](../src/modules/leads/controllers/leads.controller.ts#L39) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.create')` | `Body dto CreateLeadDto` · `Req req any` · `Headers userAgent string ('user-agent')` · `Swagger application/json CreateLeadDto` | `201` · `Handler response` |
| `GET /api/leads` | [`LeadsController.findAll` · 60](../src/modules/leads/controllers/leads.controller.ts#L60) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.view')` | `Query query QueryLeadsDto` · `Req req any` | `200` · `Handler response` |
| `GET /api/leads/:id` | [`LeadsController.findOne` · 75](../src/modules/leads/controllers/leads.controller.ts#L75) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.view')` | `Param id string ('id')` · `Req req any` | `200` · `Handler response` |
| `PUT /api/leads/:id` | [`LeadsController.update` · 90](../src/modules/leads/controllers/leads.controller.ts#L90) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.update')` | `Param id string ('id')` · `Body dto UpdateLeadDto` · `Req req any` · `Headers userAgent string ('user-agent')` · `Swagger application/json UpdateLeadDto` | `200` · `Handler response` |
| `DELETE /api/leads/:id` | [`LeadsController.remove` · 114](../src/modules/leads/controllers/leads.controller.ts#L114) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.delete')` | `Param id string ('id')` · `Req req any` · `Headers userAgent string ('user-agent')` | `200` · `Via this.leadsService.remove` |
| `POST /api/leads/:id/restore` | [`LeadsController.restore` · 131](../src/modules/leads/controllers/leads.controller.ts#L131) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.restore')` | `Param id string ('id')` · `Req req any` · `Headers userAgent string ('user-agent')` | `200` · `@HttpCode(HttpStatus.OK)` · `Handler response` |
| `POST /api/leads/:id/assign` | [`LeadsController.assign` · 153](../src/modules/leads/controllers/leads.controller.ts#L153) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.assign')` | `Param id string ('id')` · `Body dto AssignLeadDto` · `Req req any` · `Headers userAgent string ('user-agent')` · `Swagger application/json AssignLeadDto` | `200` · `@HttpCode(HttpStatus.OK)` · `Handler response` |
| `POST /api/leads/:id/qualify` | [`LeadsController.qualify` · 178](../src/modules/leads/controllers/leads.controller.ts#L178) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.update')` | `Param id string ('id')` · `Body dto QualifyLeadDto` · `Req req any` · `Swagger application/json QualifyLeadDto` | `200` · `@HttpCode(HttpStatus.OK)` · `Handler response` |
| `POST /api/leads/:id/status` | [`LeadsController.changeStatus` · 199](../src/modules/leads/controllers/leads.controller.ts#L199) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.update')` | `Param id string ('id')` · `Body dto ChangeLeadStatusDto` · `Req req any` · `Swagger application/json ChangeLeadStatusDto` | `200` · `@HttpCode(HttpStatus.OK)` · `Handler response` |

### DealsModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/deals` | [`DealsController.list` · 23](../src/modules/deals/controllers/deals.controller.ts#L23) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor CatalogActor` · `Query query DealListDto` | `200` · `Via this.reads.list` |
| `GET /api/deals/archived` | [`DealsController.archived` · 26](../src/modules/deals/controllers/deals.controller.ts#L26) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archived)` | `CurrentUser actor CatalogActor` · `Query query DealListDto` | `200` · `Via this.reads.list` |
| `GET /api/deals/lookups/departments` | [`DealsController.departments` · 29](../src/modules/deals/controllers/deals.controller.ts#L29) | `JwtAuthGuard, PermissionsGuard` | `CurrentUser actor CatalogActor` · `Query query DealDepartmentDto` | `200` · `Via this.reads.departments` |
| `GET /api/deals/lookups/employees` | [`DealsController.employees` · 34](../src/modules/deals/controllers/deals.controller.ts#L34) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.assign)` | `CurrentUser actor CatalogActor` · `Query query DealEmployeeQueryDto` | `200` · `Via this.reads.employees` |
| `POST /api/deals` | [`DealsController.create` · 39](../src/modules/deals/controllers/deals.controller.ts#L39) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.create)` | `CurrentUser actor CatalogActor` · `Body dto CreateDealDto` · `Swagger application/json CreateDealDto` | `201` · `Via this.deals.create` |
| `POST /api/deals/preview` | [`DealsController.preview` · 42](../src/modules/deals/controllers/deals.controller.ts#L42) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.create)` | `CurrentUser actor CatalogActor` · `Body dto DealDraftDto` · `Swagger application/json DealDraftDto` | `200` · `@HttpCode(200)` · `Via this.deals.preview` |
| `GET /api/deals/:id` | [`DealsController.detail` · 45](../src/modules/deals/controllers/deals.controller.ts#L45) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` · `Query archived string ('archived')` | `200` · `Via this.reads.detail` |
| `PATCH /api/deals/:id` | [`DealsController.update` · 50](../src/modules/deals/controllers/deals.controller.ts#L50) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.update)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` · `Body dto UpdateDealDto` · `Swagger application/json UpdateDealDto` | `200` · `Via this.deals.update` |
| `PATCH /api/deals/:id/assignment` | [`DealsController.assign` · 53](../src/modules/deals/controllers/deals.controller.ts#L53) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.assign)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` · `Body dto AssignDealDto` · `Swagger application/json AssignDealDto` | `200` · `Via this.deals.assign` |
| `PATCH /api/deals/:id/pricing` | [`DealsController.price` · 56](../src/modules/deals/controllers/deals.controller.ts#L56) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.pricing)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` · `Body dto DealPricingDto` · `Swagger application/json DealPricingDto` | `200` · `Via this.deals.reprice` |
| `POST /api/deals/:id/confirm` | [`DealsController.confirm` · 59](../src/modules/deals/controllers/deals.controller.ts#L59) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.approve)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` | `200` · `@HttpCode(200)` · `Via this.deals.transition` |
| `POST /api/deals/:id/complete` | [`DealsController.complete` · 62](../src/modules/deals/controllers/deals.controller.ts#L62) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.status)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` | `200` · `@HttpCode(200)` · `Via this.deals.transition` |
| `POST /api/deals/:id/cancel` | [`DealsController.cancel` · 65](../src/modules/deals/controllers/deals.controller.ts#L65) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.status)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` · `Body dto CancelDealDto` · `Swagger application/json CancelDealDto` | `200` · `@HttpCode(200)` · `Via this.deals.transition` |
| `DELETE /api/deals/:id` | [`DealsController.archive` · 70](../src/modules/deals/controllers/deals.controller.ts#L70) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.archive)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` | `200` · `Via this.deals.archive` |
| `POST /api/deals/:id/restore` | [`DealsController.restore` · 73](../src/modules/deals/controllers/deals.controller.ts#L73) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.restore, p.archived)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` | `200` · `@HttpCode(200)` · `Via this.deals.archive` |
| `GET /api/deals/:id/activities` | [`DealsController.activity` · 76](../src/modules/deals/controllers/deals.controller.ts#L76) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` · `Query query DealHistoryDto` | `200` · `Via this.reads.history` |
| `GET /api/deals/:id/audit` | [`DealsController.audit` · 82](../src/modules/deals/controllers/deals.controller.ts#L82) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` · `Query query DealHistoryDto` | `200` · `Via this.reads.history` |
| `POST /api/leads/:id/convert` | [`LeadBusinessConversionController.convert` · 19](../src/modules/deals/controllers/lead-business-conversion.controller.ts#L19) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.update', p.convert)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` · `Body dto BusinessConvertLeadDto` · `Swagger application/json BusinessConvertLeadDto` | `200` · `@HttpCode(200)` · `Via this.conversion.convert` |
| `POST /api/leads/:id/reconcile-conversion` | [`LeadBusinessConversionController.reconcile` · 24](../src/modules/deals/controllers/lead-business-conversion.controller.ts#L24) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leads.update', p.reconcile)` | `CurrentUser actor CatalogActor` · `Param id string ('id')` · `Body dto ReconcileLeadDto` · `Swagger application/json ReconcileLeadDto` | `200` · `@HttpCode(200)` · `Via this.conversion.reconcile` |
| `GET /api/leads/:id/conversion/clients` | [`LeadBusinessConversionController.clients` · 29](../src/modules/deals/controllers/lead-business-conversion.controller.ts#L29) | `JwtAuthGuard, PermissionsGuard` | `CurrentUser actor CatalogActor` · `Param id string ('id')` · `Query query DealClientSuggestionsDto` | `200` · `Via this.conversion.suggestions` |

### AdminDashboardModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/admin/employees/activity` | [`AdminDashboardController.getEmployeeActivity` · 31](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L31) | `JwtAuthGuard, SuperAdminGuard` | `Query query QueryEmployeeActivityDto` | `200` · `403` · `Handler response` |
| `GET /api/admin/employees/:id/sessions` | [`AdminDashboardController.getEmployeeSessions` · 48](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L48) | `JwtAuthGuard, SuperAdminGuard` | `Param id string ('id')` · `Query query QueryEmployeeSessionsDto` | `200` · `404` · `Handler response` |
| `GET /api/admin/employees/:id/tasks` | [`AdminDashboardController.getEmployeeTasks` · 73](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L73) | `JwtAuthGuard, SuperAdminGuard` | `Param id string ('id')` · `Query query QueryEmployeeTasksDto` | `200` · `404` · `Handler response` |
| `GET /api/admin/tasks/summary` | [`AdminDashboardController.getTasksSummary` · 94](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L94) | `JwtAuthGuard, SuperAdminGuard` | `Query query QueryDateRangeDto` | `200` · `Handler response` |
| `GET /api/admin/leads/summary` | [`AdminDashboardController.getLeadsSummary` · 114](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L114) | `JwtAuthGuard, SuperAdminGuard` | `Query query QueryDateRangeDto` | `200` · `Handler response` |
| `GET /api/admin/leads/by-employee` | [`AdminDashboardController.getLeadsByEmployee` · 130](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L130) | `JwtAuthGuard, SuperAdminGuard` | `Query query QueryDateRangeDto` | `200` · `Handler response` |
| `GET /api/admin/leads/trend` | [`AdminDashboardController.getLeadsTrend` · 146](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L146) | `JwtAuthGuard, SuperAdminGuard` | `Query query QueryLeadTrendDto` | `200` · `Handler response` |
| `GET /api/admin/leads/by-source` | [`AdminDashboardController.getLeadsBySource` · 162](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L162) | `JwtAuthGuard, SuperAdminGuard` | `Query query QueryDateRangeDto` | `200` · `Handler response` |

### LeaveModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `POST /api/leave/types` | [`LeaveController.createLeaveType` · 59](../src/modules/leave/leave.controller.ts#L59) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.manage_types')` | `Body dto CreateLeaveTypeDto` · `CurrentUser user JwtPayload` · `Swagger application/json CreateLeaveTypeDto` | `201` · `Handler response` |
| `GET /api/leave/types` | [`LeaveController.getLeaveTypes` · 75](../src/modules/leave/leave.controller.ts#L75) | `JwtAuthGuard, PermissionsGuard` | `Query includeInactive boolean ('includeInactive')` | `200` · `Handler response` |
| `GET /api/leave/types/:id` | [`LeaveController.getLeaveTypeById` · 87](../src/modules/leave/leave.controller.ts#L87) | `JwtAuthGuard, PermissionsGuard` | `Param id string ('id')` | `200` · `Handler response` |
| `PATCH /api/leave/types/:id` | [`LeaveController.updateLeaveType` · 99](../src/modules/leave/leave.controller.ts#L99) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.manage_types')` | `Param id string ('id')` · `Body dto UpdateLeaveTypeDto` · `CurrentUser user JwtPayload` · `Swagger application/json UpdateLeaveTypeDto` | `200` · `Handler response` |
| `POST /api/leave/types/:id/versions` | [`LeaveController.createPolicyVersion` · 116](../src/modules/leave/leave.controller.ts#L116) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.manage_policies')` | `Param id string ('id')` · `Body dto CreatePolicyVersionDto` · `CurrentUser user JwtPayload` · `Swagger application/json CreatePolicyVersionDto` | `201` · `Handler response` |
| `POST /api/leave/holidays` | [`LeaveController.createHoliday` · 137](../src/modules/leave/leave.controller.ts#L137) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.manage_holidays')` | `Body dto CreateHolidayDto` · `CurrentUser user JwtPayload` · `Swagger application/json CreateHolidayDto` | `201` · `Handler response` |
| `GET /api/leave/holidays` | [`LeaveController.getHolidays` · 153](../src/modules/leave/leave.controller.ts#L153) | `JwtAuthGuard, PermissionsGuard` | `Query query QueryHolidaysDto` | `200` · `Handler response` |
| `GET /api/leave/holidays/calendar.ics` | [`LeaveController.getHolidaysIcsFeed` · 165](../src/modules/leave/leave.controller.ts#L165) | `JwtAuthGuard, PermissionsGuard` | `Query year string ('year')` · `Res res Response` | `200` · `Handler response` |
| `POST /api/leave/holidays/sync-google-calendar` | [`LeaveController.syncGoogleCalendarHolidays` · 179](../src/modules/leave/leave.controller.ts#L179) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.manage_holidays')` | `Body dto SyncGoogleHolidaysDto` · `CurrentUser user JwtPayload` · `Swagger application/json SyncGoogleHolidaysDto` | `200` · `Handler response` |
| `PATCH /api/leave/holidays/:id` | [`LeaveController.updateHoliday` · 195](../src/modules/leave/leave.controller.ts#L195) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.manage_holidays')` | `Param id string ('id')` · `Body dto UpdateHolidayDto` · `CurrentUser user JwtPayload` · `Swagger application/json UpdateHolidayDto` | `200` · `404` · `Handler response` |
| `DELETE /api/leave/holidays/:id` | [`LeaveController.deleteHoliday` · 213](../src/modules/leave/leave.controller.ts#L213) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.manage_holidays')` | `Param id string ('id')` · `CurrentUser user JwtPayload` | `200` · `Handler response` |
| `POST /api/leave/weekly-off-policies` | [`LeaveController.createWeeklyOffPolicy` · 229](../src/modules/leave/leave.controller.ts#L229) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.manage_weekly_offs')` | `Body dto CreateWeeklyOffPolicyDto` · `CurrentUser user JwtPayload` · `Swagger application/json CreateWeeklyOffPolicyDto` | `201` · `Handler response` |
| `GET /api/leave/weekly-off-policies` | [`LeaveController.getWeeklyOffPolicies` · 245](../src/modules/leave/leave.controller.ts#L245) | `JwtAuthGuard, PermissionsGuard` | `Query query QueryWeeklyOffPoliciesDto` | `200` · `Handler response` |
| `POST /api/leave/requests` | [`LeaveController.applyLeaveRequest` · 261](../src/modules/leave/leave.controller.ts#L261) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.apply')` | `Body dto ApplyLeaveRequestDto` · `CurrentUser user JwtPayload` · `Swagger application/json ApplyLeaveRequestDto` | `201` · `Handler response` |
| `GET /api/leave/requests/my` | [`LeaveController.getMyLeaveRequests` · 277](../src/modules/leave/leave.controller.ts#L277) | `JwtAuthGuard, PermissionsGuard` | `Query query QueryLeaveRequestsDto` · `CurrentUser user JwtPayload` | `200` · `Handler response` |
| `GET /api/leave/requests` | [`LeaveController.getLeaveRequests` · 293](../src/modules/leave/leave.controller.ts#L293) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.view_requests')` | `Query query QueryLeaveRequestsDto` | `200` · `Handler response` |
| `GET /api/leave/requests/:id` | [`LeaveController.getLeaveRequestById` · 306](../src/modules/leave/leave.controller.ts#L306) | `JwtAuthGuard, PermissionsGuard` | `Param id string ('id')` | `200` · `Handler response` |
| `POST /api/leave/requests/:id/review` | [`LeaveController.reviewLeaveRequest` · 318](../src/modules/leave/leave.controller.ts#L318) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.approve')` | `Param id string ('id')` · `Body dto ReviewLeaveRequestDto` · `CurrentUser user JwtPayload` · `Swagger application/json ReviewLeaveRequestDto` | `200` · `Handler response` |
| `POST /api/leave/requests/:id/cancel` | [`LeaveController.cancelLeaveRequest` · 335](../src/modules/leave/leave.controller.ts#L335) | `JwtAuthGuard, PermissionsGuard` | `Param id string ('id')` · `Body dto CreateCancellationRequestDto` · `CurrentUser user JwtPayload` · `Swagger application/json CreateCancellationRequestDto` | `200` · `Handler response` |
| `POST /api/leave/cancellations/:id/review` | [`LeaveController.reviewCancellationRequest` · 351](../src/modules/leave/leave.controller.ts#L351) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.approve')` | `Param id string ('id')` · `Body dto ReviewCancellationRequestDto` · `CurrentUser user JwtPayload` · `Swagger application/json ReviewCancellationRequestDto` | `200` · `Handler response` |
| `GET /api/leave/balances/my` | [`LeaveController.getMyBalances` · 372](../src/modules/leave/leave.controller.ts#L372) | `JwtAuthGuard, PermissionsGuard` | `Query yearStr string ('year')` · `CurrentUser user JwtPayload` | `200` · `Handler response` |
| `GET /api/leave/balances` | [`LeaveController.getEmployeeBalances` · 388](../src/modules/leave/leave.controller.ts#L388) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.view_balances')` | `Query query QueryLeaveBalancesDto` | `200` · `Handler response` |
| `POST /api/leave/balances/adjust` | [`LeaveController.adjustLeaveBalance` · 409](../src/modules/leave/leave.controller.ts#L409) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.adjust_balances')` | `Body dto AdjustLeaveBalanceDto` · `CurrentUser user JwtPayload` · `Swagger application/json AdjustLeaveBalanceDto` | `200` · `Handler response` |
| `GET /api/leave/transactions` | [`LeaveController.getTransactions` · 425](../src/modules/leave/leave.controller.ts#L425) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.view_balances')` | `Query query QueryLeaveTransactionsDto` | `200` · `Handler response` |
| `GET /api/leave/calendar` | [`LeaveController.getLeaveCalendar` · 442](../src/modules/leave/leave.controller.ts#L442) | `JwtAuthGuard, PermissionsGuard` | `Query query QueryLeaveCalendarDto` | `200` · `Handler response` |
| `GET /api/leave/reports/summary` | [`LeaveController.getLeaveReportSummary` · 454](../src/modules/leave/leave.controller.ts#L454) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('leave.view_reports')` | `Query query QueryLeaveReportDto` | `200` · `Handler response` |

### DepartmentsModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/departments` | [`DepartmentsController.getDepartments` · 37](../src/modules/departments/controllers/departments.controller.ts#L37) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('departments.view')` | `Query query QueryDepartmentsDto` | `200` · `Handler response` |
| `GET /api/departments/:id` | [`DepartmentsController.getDepartmentById` · 60](../src/modules/departments/controllers/departments.controller.ts#L60) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('departments.view')` | `Param id string ('id')` | `200` · `404` · `Handler response` |
| `POST /api/departments` | [`DepartmentsController.createDepartment` · 76](../src/modules/departments/controllers/departments.controller.ts#L76) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('departments.create')` | `Body dto CreateDepartmentDto` · `CurrentUser user JwtPayload` · `Swagger application/json CreateDepartmentDto` | `201` · `400` · `409` · `@HttpCode(HttpStatus.CREATED)` · `Handler response` |
| `PATCH /api/departments/:id` | [`DepartmentsController.updateDepartment` · 98](../src/modules/departments/controllers/departments.controller.ts#L98) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('departments.update')` | `Param id string ('id')` · `Body dto UpdateDepartmentDto` · `CurrentUser user JwtPayload` · `Swagger application/json UpdateDepartmentDto` | `200` · `400` · `404` · `Handler response` |
| `DELETE /api/departments/:id` | [`DepartmentsController.deleteDepartment` · 120](../src/modules/departments/controllers/departments.controller.ts#L120) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions('departments.delete')` | `Param id string ('id')` · `CurrentUser user JwtPayload` | `200` · `400` · `404` · `Handler response` |

### CatalogModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/catalog/:kind/:offeringId/assignments` | [`CatalogAssignmentsController.list` · 56](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L56) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param kind string ('kind')` · `Param offeringId string ('offeringId')` · `Query query AssignmentQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.queries.list` |
| `GET /api/catalog/:kind/:offeringId/assignments/history` | [`CatalogAssignmentsController.history` · 68](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L68) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param kind string ('kind')` · `Param offeringId string ('offeringId')` · `Query query AssignmentQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.queries.list` |
| `GET /api/catalog/:kind/:offeringId/assignments/eligible` | [`CatalogAssignmentsController.eligible` · 80](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L80) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` · `@RequireAnyPermissions(p.assignTrainers, p.assignMentors)` | `Param kind string ('kind')` · `Param offeringId string ('offeringId')` · `Query query EligibleEmployeeQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.queries.eligible` |
| `POST /api/catalog/:kind/:offeringId/assignments/:responsibility` | [`CatalogAssignmentsController.create` · 93](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L93) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(p.assignTrainers, p.assignMentors)` | `Param kind string ('kind')` · `Param offeringId string ('offeringId')` · `Param value string ('responsibility')` · `Body dto CreateAssignmentDto` · `CurrentUser actor CatalogActor` · `Swagger application/json CreateAssignmentDto` | `201` · `Via this.mutations.create` |
| `PATCH /api/catalog/:kind/:offeringId/assignments/:responsibility/:assignmentId` | [`CatalogAssignmentsController.update` · 112](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L112) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(p.assignTrainers, p.assignMentors)` | `Param kind string ('kind')` · `Param offeringId string ('offeringId')` · `Param value string ('responsibility')` · `Param assignmentId string ('assignmentId')` · `Body dto UpdateOfferingEmployeeAssignmentDto` · `CurrentUser actor CatalogActor` · `Swagger application/json UpdateOfferingEmployeeAssignmentDto` | `200` · `Via this.mutations.update` |
| `PATCH /api/catalog/:kind/:offeringId/assignments/:responsibility/:assignmentId/status` | [`CatalogAssignmentsController.status` · 133](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L133) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(p.assignTrainers, p.assignMentors)` | `Param kind string ('kind')` · `Param offeringId string ('offeringId')` · `Param value string ('responsibility')` · `Param assignmentId string ('assignmentId')` · `Body dto AssignmentStatusDto` · `CurrentUser actor CatalogActor` · `Swagger application/json AssignmentStatusDto` | `200` · `Via this.mutations.status` |
| `PATCH /api/catalog/:kind/:offeringId/assignments/:responsibility/:assignmentId/primary` | [`CatalogAssignmentsController.primary` · 154](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L154) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(p.assignTrainers, p.assignMentors)` | `Param kind string ('kind')` · `Param offeringId string ('offeringId')` · `Param value string ('responsibility')` · `Param assignmentId string ('assignmentId')` · `CurrentUser actor CatalogActor` | `200` · `Via this.mutations.primary` |
| `DELETE /api/catalog/:kind/:offeringId/assignments/:responsibility/:assignmentId` | [`CatalogAssignmentsController.archive` · 173](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L173) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.archive)` · `@RequireAnyPermissions(p.assignTrainers, p.assignMentors)` | `Param kind string ('kind')` · `Param offeringId string ('offeringId')` · `Param value string ('responsibility')` · `Param assignmentId string ('assignmentId')` · `CurrentUser actor CatalogActor` | `200` · `Via this.mutations.archiveOrRestore` |
| `POST /api/catalog/:kind/:offeringId/assignments/:responsibility/:assignmentId/restore` | [`CatalogAssignmentsController.restore` · 194](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L194) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.restore)` · `@RequireAnyPermissions(p.assignTrainers, p.assignMentors)` | `Param kind string ('kind')` · `Param offeringId string ('offeringId')` · `Param value string ('responsibility')` · `Param assignmentId string ('assignmentId')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.mutations.archiveOrRestore` |
| `GET /api/catalog/offerings/:offeringId/media` | [`CatalogMediaController.list` · 49](../src/modules/catalog/controllers/catalog-media.controller.ts#L49) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Query query MediaQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.media.list` |
| `GET /api/catalog/offerings/:offeringId/plans/:planId/media` | [`CatalogMediaController.list` · 49](../src/modules/catalog/controllers/catalog-media.controller.ts#L49) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Query query MediaQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.media.list` |
| `GET /api/catalog/offerings/:offeringId/media/:id` | [`CatalogMediaController.detail` · 56](../src/modules/catalog/controllers/catalog-media.controller.ts#L56) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param id string ('id')` · `Query historical boolean ('historical', new ParseBoolPipe({ optional: true }))` · `CurrentUser actor CatalogActor` | `200` · `Via this.media.detail` |
| `GET /api/catalog/offerings/:offeringId/plans/:planId/media/:id` | [`CatalogMediaController.detail` · 56](../src/modules/catalog/controllers/catalog-media.controller.ts#L56) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param id string ('id')` · `Query historical boolean ('historical', new ParseBoolPipe({ optional: true }))` · `CurrentUser actor CatalogActor` | `200` · `Via this.media.detail` |
| `GET /api/catalog/offerings/:offeringId/media/:id/content` | [`CatalogMediaController.content` · 64](../src/modules/catalog/controllers/catalog-media.controller.ts#L64) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param id string ('id')` · `Query historical boolean ('historical', new ParseBoolPipe({ optional: true }))` · `Query preview boolean ('preview', new ParseBoolPipe({ optional: true }))` · `CurrentUser actor CatalogActor` | `200` · `@Header('Cache-Control', 'private, no-store')` · `@Header('X-Content-Type-Options', 'nosniff')` · `@Header('Content-Security-Policy', "default-src 'none'; sandbox")` · `Via this.media.content` |
| `GET /api/catalog/offerings/:offeringId/plans/:planId/media/:id/content` | [`CatalogMediaController.content` · 64](../src/modules/catalog/controllers/catalog-media.controller.ts#L64) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param id string ('id')` · `Query historical boolean ('historical', new ParseBoolPipe({ optional: true }))` · `Query preview boolean ('preview', new ParseBoolPipe({ optional: true }))` · `CurrentUser actor CatalogActor` | `200` · `@Header('Cache-Control', 'private, no-store')` · `@Header('X-Content-Type-Options', 'nosniff')` · `@Header('Content-Security-Policy', "default-src 'none'; sandbox")` · `Via this.media.content` |
| `POST /api/catalog/offerings/:offeringId/media` | [`CatalogMediaController.upload` · 76](../src/modules/catalog/controllers/catalog-media.controller.ts#L76) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.media)` · `@UseGuards(CatalogMediaUploadGuard)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param replacesId string &#124; undefined ('replacesId')` · `Query purpose CatalogMediaPurpose ('purpose')` · `UploadedFile file CatalogUpload &#124; undefined` · `CurrentUser actor CatalogActor` | `201` · `@UseInterceptors(FileInterceptor('file', uploadOptions))` · `Via this.media.upload` |
| `POST /api/catalog/offerings/:offeringId/plans/:planId/media` | [`CatalogMediaController.upload` · 76](../src/modules/catalog/controllers/catalog-media.controller.ts#L76) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.media)` · `@UseGuards(CatalogMediaUploadGuard)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param replacesId string &#124; undefined ('replacesId')` · `Query purpose CatalogMediaPurpose ('purpose')` · `UploadedFile file CatalogUpload &#124; undefined` · `CurrentUser actor CatalogActor` | `201` · `@UseInterceptors(FileInterceptor('file', uploadOptions))` · `Via this.media.upload` |
| `POST /api/catalog/offerings/:offeringId/media/:replacesId/replacement` | [`CatalogMediaController.upload` · 76](../src/modules/catalog/controllers/catalog-media.controller.ts#L76) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.media)` · `@UseGuards(CatalogMediaUploadGuard)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param replacesId string &#124; undefined ('replacesId')` · `Query purpose CatalogMediaPurpose ('purpose')` · `UploadedFile file CatalogUpload &#124; undefined` · `CurrentUser actor CatalogActor` | `201` · `@UseInterceptors(FileInterceptor('file', uploadOptions))` · `Via this.media.upload` |
| `POST /api/catalog/offerings/:offeringId/plans/:planId/media/:replacesId/replacement` | [`CatalogMediaController.upload` · 76](../src/modules/catalog/controllers/catalog-media.controller.ts#L76) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.media)` · `@UseGuards(CatalogMediaUploadGuard)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param replacesId string &#124; undefined ('replacesId')` · `Query purpose CatalogMediaPurpose ('purpose')` · `UploadedFile file CatalogUpload &#124; undefined` · `CurrentUser actor CatalogActor` | `201` · `@UseInterceptors(FileInterceptor('file', uploadOptions))` · `Via this.media.upload` |
| `POST /api/catalog/offerings/:offeringId/media/:id/rescan` | [`CatalogMediaController.rescan` · 87](../src/modules/catalog/controllers/catalog-media.controller.ts#L87) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.media)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.media.refreshScan` |
| `POST /api/catalog/offerings/:offeringId/plans/:planId/media/:id/rescan` | [`CatalogMediaController.rescan` · 87](../src/modules/catalog/controllers/catalog-media.controller.ts#L87) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.media)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.media.refreshScan` |
| `DELETE /api/catalog/offerings/:offeringId/media/:id` | [`CatalogMediaController.archive` · 96](../src/modules/catalog/controllers/catalog-media.controller.ts#L96) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.media, p.archive)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.media.transition` |
| `DELETE /api/catalog/offerings/:offeringId/plans/:planId/media/:id` | [`CatalogMediaController.archive` · 96](../src/modules/catalog/controllers/catalog-media.controller.ts#L96) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.media, p.archive)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.media.transition` |
| `POST /api/catalog/offerings/:offeringId/media/:id/restore` | [`CatalogMediaController.restore` · 103](../src/modules/catalog/controllers/catalog-media.controller.ts#L103) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.media, p.restore)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.media.transition` |
| `POST /api/catalog/offerings/:offeringId/plans/:planId/media/:id/restore` | [`CatalogMediaController.restore` · 103](../src/modules/catalog/controllers/catalog-media.controller.ts#L103) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.media, p.restore)` | `Param offeringId string ('offeringId')` · `Param planId string &#124; undefined ('planId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.media.transition` |
| `GET /api/catalog/internships` | [`CatalogInternshipsController.listInternships` · 41](../src/modules/catalog/controllers/catalog-internships.controller.ts#L41) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Query query CourseQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.internships.list` |
| `GET /api/catalog/internships/archived` | [`CatalogInternshipsController.listArchivedInternships` · 50](../src/modules/catalog/controllers/catalog-internships.controller.ts#L50) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Query query CourseQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.internships.list` |
| `GET /api/catalog/internships/archived/:id` | [`CatalogInternshipsController.getArchivedInternship` · 59](../src/modules/catalog/controllers/catalog-internships.controller.ts#L59) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.internships.detail` |
| `GET /api/catalog/internships/:id` | [`CatalogInternshipsController.getInternship` · 68](../src/modules/catalog/controllers/catalog-internships.controller.ts#L68) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.internships.detail` |
| `POST /api/catalog/internships` | [`CatalogInternshipsController.createInternship` · 74](../src/modules/catalog/controllers/catalog-internships.controller.ts#L74) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.internships)` | `Body dto CreateInternshipDto` · `CurrentUser actor CatalogActor` · `Swagger application/json CreateInternshipDto` | `201` · `Via this.internships.create` |
| `PATCH /api/catalog/internships/:id` | [`CatalogInternshipsController.updateInternship` · 83](../src/modules/catalog/controllers/catalog-internships.controller.ts#L83) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.internships)` | `Param id string ('id')` · `Body dto UpdateInternshipDto` · `CurrentUser actor CatalogActor` · `Swagger application/json UpdateInternshipDto` | `200` · `Via this.internships.update` |
| `PATCH /api/catalog/internships/:id/status` | [`CatalogInternshipsController.changeInternshipStatus` · 93](../src/modules/catalog/controllers/catalog-internships.controller.ts#L93) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.internships)` | `Param id string ('id')` · `Body dto OfferingStatusDto` · `CurrentUser actor CatalogActor` · `Swagger application/json OfferingStatusDto` | `200` · `Via this.internships.transition` |
| `PUT /api/catalog/internships/:id/technologies` | [`CatalogInternshipsController.replaceInternshipTechnologies` · 108](../src/modules/catalog/controllers/catalog-internships.controller.ts#L108) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.internships)` | `Param id string ('id')` · `Body dto OfferingTechnologiesDto` · `CurrentUser actor CatalogActor` · `Swagger application/json OfferingTechnologiesDto` | `200` · `Via this.offerings.mapTechnologies` |
| `DELETE /api/catalog/internships/:id` | [`CatalogInternshipsController.archiveInternship` · 123](../src/modules/catalog/controllers/catalog-internships.controller.ts#L123) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.internships, p.archive)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.internships.transition` |
| `POST /api/catalog/internships/:id/restore` | [`CatalogInternshipsController.restoreInternship` · 129](../src/modules/catalog/controllers/catalog-internships.controller.ts#L129) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.internships, p.restore)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.internships.transition` |
| `GET /api/catalog/internships/:internshipId/plans` | [`CatalogInternshipPlansController.listInternshipPlans` · 36](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L36) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param internshipId string ('internshipId')` · `Query query InternshipPlanQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.plans.list` |
| `GET /api/catalog/internships/:internshipId/plans/archived` | [`CatalogInternshipPlansController.listArchivedInternshipPlans` · 46](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L46) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param internshipId string ('internshipId')` · `Query query InternshipPlanQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.plans.list` |
| `GET /api/catalog/internships/:internshipId/plans/archived/:id` | [`CatalogInternshipPlansController.getArchivedInternshipPlan` · 56](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L56) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param internshipId string ('internshipId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.plans.detail` |
| `GET /api/catalog/internships/:internshipId/plans/:id` | [`CatalogInternshipPlansController.getInternshipPlan` · 66](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L66) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param internshipId string ('internshipId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.plans.detail` |
| `POST /api/catalog/internships/:internshipId/plans` | [`CatalogInternshipPlansController.createInternshipPlan` · 76](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L76) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.internshipPlans)` | `Param internshipId string ('internshipId')` · `Body dto CreateInternshipPlanDto` · `CurrentUser actor CatalogActor` · `Swagger application/json CreateInternshipPlanDto` | `201` · `Via this.plans.create` |
| `PATCH /api/catalog/internships/:internshipId/plans/:id` | [`CatalogInternshipPlansController.updateInternshipPlan` · 86](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L86) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.internshipPlans)` | `Param internshipId string ('internshipId')` · `Param id string ('id')` · `Body dto UpdateInternshipPlanDto` · `CurrentUser actor CatalogActor` · `Swagger application/json UpdateInternshipPlanDto` | `200` · `Via this.plans.update` |
| `PATCH /api/catalog/internships/:internshipId/plans/:id/status` | [`CatalogInternshipPlansController.changeInternshipPlanStatus` · 97](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L97) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.internshipPlans)` | `Param internshipId string ('internshipId')` · `Param id string ('id')` · `Body dto OfferingStatusDto` · `CurrentUser actor CatalogActor` · `Swagger application/json OfferingStatusDto` | `200` · `Via this.plans.transition` |
| `DELETE /api/catalog/internships/:internshipId/plans/:id` | [`CatalogInternshipPlansController.archiveInternshipPlan` · 114](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L114) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.internshipPlans, p.archive)` | `Param internshipId string ('internshipId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.plans.transition` |
| `POST /api/catalog/internships/:internshipId/plans/:id/restore` | [`CatalogInternshipPlansController.restoreInternshipPlan` · 124](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L124) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.internshipPlans, p.restore)` | `Param internshipId string ('internshipId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.plans.transition` |
| `GET /api/catalog/lookups/categories` | [`CatalogLookupsController.categories` · 37](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L37) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(catalogPermissions.select)` | `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.masters.lookup` |
| `GET /api/catalog/lookups/technologies` | [`CatalogLookupsController.technologies` · 46](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L46) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(catalogPermissions.select)` | `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.masters.lookup` |
| `GET /api/catalog/lookups/offerings` | [`CatalogLookupsController.development` · 55](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L55) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(catalogPermissions.select)` | `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.offerings.lookup` |
| `GET /api/catalog/lookups/departments` | [`CatalogLookupsController.departments` · 64](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L64) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(catalogPermissions.select)` | `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.offerings.departments` |
| `GET /api/catalog/lookups/courses` | [`CatalogLookupsController.selectCourses` · 72](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L72) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(catalogPermissions.select)` | `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.courses.lookup` |
| `GET /api/catalog/lookups/courses/:courseId/plans` | [`CatalogLookupsController.selectCoursePlans` · 81](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L81) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(catalogPermissions.select)` | `Param courseId string ('courseId')` · `Query query CoursePlanQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.plans.list` |
| `GET /api/catalog/lookups/internships` | [`CatalogLookupsController.internshipLookup` · 90](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L90) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(catalogPermissions.select)` · `@RequirePermissions(catalogPermissions.select)` | `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.internships.lookup` |
| `GET /api/catalog/lookups/internships/:id/plans` | [`CatalogLookupsController.internshipPlanLookup` · 96](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L96) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(catalogPermissions.select)` · `@RequirePermissions(catalogPermissions.select)` | `Param id string ('id')` · `Query query InternshipPlanQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.internshipPlans.list` |
| `GET /api/catalog/offerings` | [`CatalogOfferingsController.list` · 39](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L39) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Query query OfferingQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.offerings.list` |
| `GET /api/catalog/offerings/archived` | [`CatalogOfferingsController.archived` · 46](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L46) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Query query OfferingQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.offerings.list` |
| `GET /api/catalog/offerings/archived/:id` | [`CatalogOfferingsController.archivedDetail` · 56](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L56) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.offerings.detail` |
| `GET /api/catalog/offerings/:id` | [`CatalogOfferingsController.detail` · 63](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L63) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.offerings.detail` |
| `POST /api/catalog/offerings` | [`CatalogOfferingsController.create` · 70](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L70) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.development)` | `Body dto CreateDevelopmentOfferingDto` · `CurrentUser actor CatalogActor` · `Swagger application/json CreateDevelopmentOfferingDto` | `201` · `Via this.offerings.create` |
| `PATCH /api/catalog/offerings/:id` | [`CatalogOfferingsController.update` · 80](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L80) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.development)` | `Param id string ('id')` · `Body dto UpdateDevelopmentOfferingDto` · `CurrentUser actor CatalogActor` · `Swagger application/json UpdateDevelopmentOfferingDto` | `200` · `Via this.offerings.update` |
| `PATCH /api/catalog/offerings/:id/status` | [`CatalogOfferingsController.status` · 91](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L91) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.development)` | `Param id string ('id')` · `Body dto OfferingStatusDto` · `CurrentUser actor CatalogActor` · `Swagger application/json OfferingStatusDto` | `200` · `Via this.offerings.status` |
| `PUT /api/catalog/offerings/:id/technologies` | [`CatalogOfferingsController.mapTechnologies` · 102](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L102) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.development)` | `Param id string ('id')` · `Body dto OfferingTechnologiesDto` · `CurrentUser actor CatalogActor` · `Swagger application/json OfferingTechnologiesDto` | `200` · `Via this.offerings.mapTechnologies` |
| `DELETE /api/catalog/offerings/:id` | [`CatalogOfferingsController.archive` · 115](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L115) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.development, p.archive)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.offerings.archive` |
| `POST /api/catalog/offerings/:id/restore` | [`CatalogOfferingsController.restore` · 122](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L122) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.development, p.restore)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.offerings.restore` |
| `GET /api/catalog/courses` | [`CatalogCoursesController.listCourses` · 41](../src/modules/catalog/controllers/catalog-courses.controller.ts#L41) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Query query CourseQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.courses.list` |
| `GET /api/catalog/courses/archived` | [`CatalogCoursesController.listArchivedCourses` · 50](../src/modules/catalog/controllers/catalog-courses.controller.ts#L50) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Query query CourseQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.courses.list` |
| `GET /api/catalog/courses/archived/:id` | [`CatalogCoursesController.getArchivedCourse` · 59](../src/modules/catalog/controllers/catalog-courses.controller.ts#L59) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.courses.detail` |
| `GET /api/catalog/courses/:id` | [`CatalogCoursesController.getCourse` · 68](../src/modules/catalog/controllers/catalog-courses.controller.ts#L68) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.courses.detail` |
| `POST /api/catalog/courses` | [`CatalogCoursesController.createCourse` · 74](../src/modules/catalog/controllers/catalog-courses.controller.ts#L74) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courses)` | `Body dto CreateCourseDto` · `CurrentUser actor CatalogActor` · `Swagger application/json CreateCourseDto` | `201` · `Via this.courses.create` |
| `PATCH /api/catalog/courses/:id` | [`CatalogCoursesController.updateCourse` · 83](../src/modules/catalog/controllers/catalog-courses.controller.ts#L83) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courses)` | `Param id string ('id')` · `Body dto UpdateCourseDto` · `CurrentUser actor CatalogActor` · `Swagger application/json UpdateCourseDto` | `200` · `Via this.courses.update` |
| `PATCH /api/catalog/courses/:id/status` | [`CatalogCoursesController.changeCourseStatus` · 93](../src/modules/catalog/controllers/catalog-courses.controller.ts#L93) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courses)` | `Param id string ('id')` · `Body dto OfferingStatusDto` · `CurrentUser actor CatalogActor` · `Swagger application/json OfferingStatusDto` | `200` · `Via this.courses.transition` |
| `PUT /api/catalog/courses/:id/technologies` | [`CatalogCoursesController.replaceCourseTechnologies` · 108](../src/modules/catalog/controllers/catalog-courses.controller.ts#L108) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courses)` | `Param id string ('id')` · `Body dto OfferingTechnologiesDto` · `CurrentUser actor CatalogActor` · `Swagger application/json OfferingTechnologiesDto` | `200` · `Via this.offerings.mapTechnologies` |
| `DELETE /api/catalog/courses/:id` | [`CatalogCoursesController.archiveCourse` · 123](../src/modules/catalog/controllers/catalog-courses.controller.ts#L123) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courses, p.archive)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.courses.transition` |
| `POST /api/catalog/courses/:id/restore` | [`CatalogCoursesController.restoreCourse` · 129](../src/modules/catalog/controllers/catalog-courses.controller.ts#L129) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courses, p.restore)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.courses.transition` |
| `GET /api/catalog/courses/:courseId/plans` | [`CatalogCoursePlansController.listCoursePlans` · 36](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L36) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param courseId string ('courseId')` · `Query query CoursePlanQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.plans.list` |
| `GET /api/catalog/courses/:courseId/plans/archived` | [`CatalogCoursePlansController.listArchivedCoursePlans` · 46](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L46) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param courseId string ('courseId')` · `Query query CoursePlanQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.plans.list` |
| `GET /api/catalog/courses/:courseId/plans/archived/:id` | [`CatalogCoursePlansController.getArchivedCoursePlan` · 56](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L56) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param courseId string ('courseId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.plans.detail` |
| `GET /api/catalog/courses/:courseId/plans/:id` | [`CatalogCoursePlansController.getCoursePlan` · 66](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L66) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param courseId string ('courseId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.plans.detail` |
| `POST /api/catalog/courses/:courseId/plans` | [`CatalogCoursePlansController.createCoursePlan` · 76](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L76) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.coursePlans)` | `Param courseId string ('courseId')` · `Body dto CreateCoursePlanDto` · `CurrentUser actor CatalogActor` · `Swagger application/json CreateCoursePlanDto` | `201` · `Via this.plans.create` |
| `PATCH /api/catalog/courses/:courseId/plans/:id` | [`CatalogCoursePlansController.updateCoursePlan` · 86](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L86) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.coursePlans)` | `Param courseId string ('courseId')` · `Param id string ('id')` · `Body dto UpdateCoursePlanDto` · `CurrentUser actor CatalogActor` · `Swagger application/json UpdateCoursePlanDto` | `200` · `Via this.plans.update` |
| `PATCH /api/catalog/courses/:courseId/plans/:id/status` | [`CatalogCoursePlansController.changeCoursePlanStatus` · 97](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L97) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.coursePlans)` | `Param courseId string ('courseId')` · `Param id string ('id')` · `Body dto OfferingStatusDto` · `CurrentUser actor CatalogActor` · `Swagger application/json OfferingStatusDto` | `200` · `Via this.plans.transition` |
| `DELETE /api/catalog/courses/:courseId/plans/:id` | [`CatalogCoursePlansController.archiveCoursePlan` · 114](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L114) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.coursePlans, p.archive)` | `Param courseId string ('courseId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.plans.transition` |
| `POST /api/catalog/courses/:courseId/plans/:id/restore` | [`CatalogCoursePlansController.restoreCoursePlan` · 124](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L124) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.coursePlans, p.restore)` | `Param courseId string ('courseId')` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.plans.transition` |
| `GET /api/catalog/courses/:courseId/plans/:planId/syllabus/effective` | [`CatalogCourseSyllabusController.getEffectivePlanSyllabus` · 50](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L50) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param courseId string ('courseId')` · `Param planId string ('planId')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.effective` |
| `PATCH /api/catalog/courses/:courseId/plans/:planId/syllabus/override` | [`CatalogCourseSyllabusController.changePlanSyllabusOverride` · 60](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L60) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param courseId string ('courseId')` · `Param planId string ('planId')` · `Body dto SyllabusOverrideDto` · `CurrentUser actor CatalogActor` · `Swagger application/json SyllabusOverrideDto` | `200` · `Via this.syllabus.override` |
| `GET /api/catalog/courses/:courseId/syllabus/modules/archived` | [`CatalogCourseSyllabusController.listArchivedSyllabus` · 71](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L71) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param scope SyllabusParams` · `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.list` |
| `GET /api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/archived` | [`CatalogCourseSyllabusController.listArchivedSyllabus` · 71](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L71) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param scope SyllabusParams` · `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.list` |
| `GET /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/archived` | [`CatalogCourseSyllabusController.listArchivedSyllabus` · 71](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L71) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param scope SyllabusParams` · `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.list` |
| `GET /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/archived` | [`CatalogCourseSyllabusController.listArchivedSyllabus` · 71](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L71) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param scope SyllabusParams` · `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.list` |
| `GET /api/catalog/courses/:courseId/syllabus/modules` | [`CatalogCourseSyllabusController.listSyllabus` · 81](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L81) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param scope SyllabusParams` · `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.list` |
| `GET /api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics` | [`CatalogCourseSyllabusController.listSyllabus` · 81](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L81) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param scope SyllabusParams` · `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.list` |
| `GET /api/catalog/courses/:courseId/plans/:planId/syllabus/modules` | [`CatalogCourseSyllabusController.listSyllabus` · 81](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L81) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param scope SyllabusParams` · `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.list` |
| `GET /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics` | [`CatalogCourseSyllabusController.listSyllabus` · 81](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L81) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param scope SyllabusParams` · `Query query CatalogPageDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.list` |
| `GET /api/catalog/courses/:courseId/syllabus/modules/archived/:id` | [`CatalogCourseSyllabusController.archivedDetail` · 91](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L91) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.detail` |
| `GET /api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/archived/:id` | [`CatalogCourseSyllabusController.archivedDetail` · 91](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L91) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.detail` |
| `GET /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/archived/:id` | [`CatalogCourseSyllabusController.archivedDetail` · 91](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L91) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.detail` |
| `GET /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/archived/:id` | [`CatalogCourseSyllabusController.archivedDetail` · 91](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L91) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.detail` |
| `GET /api/catalog/courses/:courseId/syllabus/modules/:id` | [`CatalogCourseSyllabusController.detail` · 102](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L102) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.detail` |
| `GET /api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/:id` | [`CatalogCourseSyllabusController.detail` · 102](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L102) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.detail` |
| `GET /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:id` | [`CatalogCourseSyllabusController.detail` · 102](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L102) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.detail` |
| `GET /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/:id` | [`CatalogCourseSyllabusController.detail` · 102](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L102) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.detail` |
| `POST /api/catalog/courses/:courseId/syllabus/modules` | [`CatalogCourseSyllabusController.createSyllabusItem` · 113](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L113) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Body dto SyllabusItemDto` · `CurrentUser actor CatalogActor` · `Swagger application/json SyllabusItemDto` | `201` · `Via this.syllabus.create` |
| `POST /api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics` | [`CatalogCourseSyllabusController.createSyllabusItem` · 113](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L113) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Body dto SyllabusItemDto` · `CurrentUser actor CatalogActor` · `Swagger application/json SyllabusItemDto` | `201` · `Via this.syllabus.create` |
| `POST /api/catalog/courses/:courseId/plans/:planId/syllabus/modules` | [`CatalogCourseSyllabusController.createSyllabusItem` · 113](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L113) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Body dto SyllabusItemDto` · `CurrentUser actor CatalogActor` · `Swagger application/json SyllabusItemDto` | `201` · `Via this.syllabus.create` |
| `POST /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics` | [`CatalogCourseSyllabusController.createSyllabusItem` · 113](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L113) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Body dto SyllabusItemDto` · `CurrentUser actor CatalogActor` · `Swagger application/json SyllabusItemDto` | `201` · `Via this.syllabus.create` |
| `PUT /api/catalog/courses/:courseId/syllabus/modules/order` | [`CatalogCourseSyllabusController.reorderSyllabus` · 123](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L123) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Body dto SyllabusOrderDto` · `CurrentUser actor CatalogActor` · `Swagger application/json SyllabusOrderDto` | `200` · `Via this.syllabus.reorder` |
| `PUT /api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/order` | [`CatalogCourseSyllabusController.reorderSyllabus` · 123](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L123) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Body dto SyllabusOrderDto` · `CurrentUser actor CatalogActor` · `Swagger application/json SyllabusOrderDto` | `200` · `Via this.syllabus.reorder` |
| `PUT /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/order` | [`CatalogCourseSyllabusController.reorderSyllabus` · 123](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L123) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Body dto SyllabusOrderDto` · `CurrentUser actor CatalogActor` · `Swagger application/json SyllabusOrderDto` | `200` · `Via this.syllabus.reorder` |
| `PUT /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/order` | [`CatalogCourseSyllabusController.reorderSyllabus` · 123](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L123) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Body dto SyllabusOrderDto` · `CurrentUser actor CatalogActor` · `Swagger application/json SyllabusOrderDto` | `200` · `Via this.syllabus.reorder` |
| `PATCH /api/catalog/courses/:courseId/syllabus/modules/:id` | [`CatalogCourseSyllabusController.updateSyllabusItem` · 133](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L133) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Param id string ('id')` · `Body dto UpdateSyllabusItemDto` · `CurrentUser actor CatalogActor` · `Swagger application/json UpdateSyllabusItemDto` | `200` · `Via this.syllabus.change` |
| `PATCH /api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/:id` | [`CatalogCourseSyllabusController.updateSyllabusItem` · 133](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L133) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Param id string ('id')` · `Body dto UpdateSyllabusItemDto` · `CurrentUser actor CatalogActor` · `Swagger application/json UpdateSyllabusItemDto` | `200` · `Via this.syllabus.change` |
| `PATCH /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:id` | [`CatalogCourseSyllabusController.updateSyllabusItem` · 133](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L133) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Param id string ('id')` · `Body dto UpdateSyllabusItemDto` · `CurrentUser actor CatalogActor` · `Swagger application/json UpdateSyllabusItemDto` | `200` · `Via this.syllabus.change` |
| `PATCH /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/:id` | [`CatalogCourseSyllabusController.updateSyllabusItem` · 133](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L133) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus)` | `Param scope SyllabusParams` · `Param id string ('id')` · `Body dto UpdateSyllabusItemDto` · `CurrentUser actor CatalogActor` · `Swagger application/json UpdateSyllabusItemDto` | `200` · `Via this.syllabus.change` |
| `DELETE /api/catalog/courses/:courseId/syllabus/modules/:id` | [`CatalogCourseSyllabusController.archiveSyllabusItem` · 144](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L144) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus, p.archive)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.change` |
| `DELETE /api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/:id` | [`CatalogCourseSyllabusController.archiveSyllabusItem` · 144](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L144) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus, p.archive)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.change` |
| `DELETE /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:id` | [`CatalogCourseSyllabusController.archiveSyllabusItem` · 144](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L144) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus, p.archive)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.change` |
| `DELETE /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/:id` | [`CatalogCourseSyllabusController.archiveSyllabusItem` · 144](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L144) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus, p.archive)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.syllabus.change` |
| `POST /api/catalog/courses/:courseId/syllabus/modules/:id/restore` | [`CatalogCourseSyllabusController.restoreSyllabusItem` · 154](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L154) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus, p.restore)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.syllabus.change` |
| `POST /api/catalog/courses/:courseId/syllabus/modules/:moduleId/topics/:id/restore` | [`CatalogCourseSyllabusController.restoreSyllabusItem` · 154](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L154) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus, p.restore)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.syllabus.change` |
| `POST /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:id/restore` | [`CatalogCourseSyllabusController.restoreSyllabusItem` · 154](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L154) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus, p.restore)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.syllabus.change` |
| `POST /api/catalog/courses/:courseId/plans/:planId/syllabus/modules/:moduleId/topics/:id/restore` | [`CatalogCourseSyllabusController.restoreSyllabusItem` · 154](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L154) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.courseSyllabus, p.restore)` | `Param scope SyllabusParams` · `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.syllabus.change` |
| `GET /api/catalog/:master` | [`CatalogMastersController.list` · 51](../src/modules/catalog/controllers/catalog-masters.controller.ts#L51) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Query query CatalogMasterQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.masters.list` |
| `GET /api/catalog/:master/archived` | [`CatalogMastersController.archived` · 62](../src/modules/catalog/controllers/catalog-masters.controller.ts#L62) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Query query CatalogMasterQueryDto` · `CurrentUser actor CatalogActor` | `200` · `Via this.masters.list` |
| `GET /api/catalog/:master/archived/:id` | [`CatalogMastersController.archivedDetail` · 73](../src/modules/catalog/controllers/catalog-masters.controller.ts#L73) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.archivedView)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.masters.detail` |
| `GET /api/catalog/:master/:id` | [`CatalogMastersController.detail` · 84](../src/modules/catalog/controllers/catalog-masters.controller.ts#L84) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.masters.detail` |
| `POST /api/catalog/:master` | [`CatalogMastersController.create` · 95](../src/modules/catalog/controllers/catalog-masters.controller.ts#L95) | `JwtAuthGuard, PermissionsGuard` | `Body dto CreateCatalogMasterDto` · `CurrentUser actor CatalogActor` · `Swagger application/json CreateCatalogMasterDto` | `201` · `Via this.masters.create` |
| `PATCH /api/catalog/:master/:id` | [`CatalogMastersController.update` · 106](../src/modules/catalog/controllers/catalog-masters.controller.ts#L106) | `JwtAuthGuard, PermissionsGuard` | `Param id string ('id')` · `Body dto UpdateCatalogMasterDto` · `CurrentUser actor CatalogActor` · `Swagger application/json UpdateCatalogMasterDto` | `200` · `Via this.masters.update` |
| `PATCH /api/catalog/:master/:id/status` | [`CatalogMastersController.status` · 118](../src/modules/catalog/controllers/catalog-masters.controller.ts#L118) | `JwtAuthGuard, PermissionsGuard` | `Param id string ('id')` · `Body dto CatalogStatusDto` · `CurrentUser actor CatalogActor` · `Swagger application/json CatalogStatusDto` | `200` · `Via this.masters.status` |
| `DELETE /api/catalog/:master/:id` | [`CatalogMastersController.archive` · 130](../src/modules/catalog/controllers/catalog-masters.controller.ts#L130) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.archive)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `Via this.masters.archive` |
| `POST /api/catalog/:master/:id/restore` | [`CatalogMastersController.restore` · 142](../src/modules/catalog/controllers/catalog-masters.controller.ts#L142) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.restore)` | `Param id string ('id')` · `CurrentUser actor CatalogActor` | `200` · `@HttpCode(200)` · `Via this.masters.restore` |

### SettingsModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/settings/experience` | [`SettingsController.experience` · 20](../src/modules/settings/controllers/settings.controller.ts#L20) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.organization.experience` |
| `GET /api/settings/profile` | [`SettingsController.profile` · 23](../src/modules/settings/controllers/settings.controller.ts#L23) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.organization.profile` |
| `PATCH /api/settings/profile` | [`SettingsController.updateProfile` · 26](../src/modules/settings/controllers/settings.controller.ts#L26) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `200` · `Via this.organization.updateProfile` |
| `GET /api/settings/general` | [`SettingsController.general` · 29](../src/modules/settings/controllers/settings.controller.ts#L29) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.organization.general` |
| `PATCH /api/settings/general` | [`SettingsController.updateGeneral` · 32](../src/modules/settings/controllers/settings.controller.ts#L32) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `200` · `Via this.organization.updateGeneral` |
| `GET /api/settings/finance` | [`SettingsController.finance` · 35](../src/modules/settings/controllers/settings.controller.ts#L35) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.financial.finance` |
| `PATCH /api/settings/finance` | [`SettingsController.financeUpdate` · 38](../src/modules/settings/controllers/settings.controller.ts#L38) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `200` · `Via this.financial.updateFinance` |
| `GET /api/settings/bank-accounts` | [`SettingsController.banks` · 41](../src/modules/settings/controllers/settings.controller.ts#L41) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query page string ('page')` · `Query limit string ('limit')` | `200` · `Via this.financial.banks` |
| `GET /api/settings/bank-accounts/:id` | [`SettingsController.bank` · 46](../src/modules/settings/controllers/settings.controller.ts#L46) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.financial.bank` |
| `POST /api/settings/bank-accounts` | [`SettingsController.createBank` · 49](../src/modules/settings/controllers/settings.controller.ts#L49) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `201` · `Via this.financial.saveBank` |
| `PATCH /api/settings/bank-accounts/:id` | [`SettingsController.updateBank` · 52](../src/modules/settings/controllers/settings.controller.ts#L52) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `200` · `Via this.financial.saveBank` |
| `GET /api/settings/payment-methods` | [`SettingsController.methods` · 57](../src/modules/settings/controllers/settings.controller.ts#L57) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query page string ('page')` · `Query limit string ('limit')` | `200` · `Via this.financial.paymentList` |
| `GET /api/settings/payment-terms` | [`SettingsController.terms` · 62](../src/modules/settings/controllers/settings.controller.ts#L62) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query page string ('page')` · `Query limit string ('limit')` | `200` · `Via this.financial.paymentList` |
| `POST /api/settings/payment-methods` | [`SettingsController.createMethod` · 67](../src/modules/settings/controllers/settings.controller.ts#L67) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `201` · `Via this.financial.savePayment` |
| `PATCH /api/settings/payment-methods/:id` | [`SettingsController.updateMethod` · 72](../src/modules/settings/controllers/settings.controller.ts#L72) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `200` · `Via this.financial.savePayment` |
| `POST /api/settings/payment-terms` | [`SettingsController.createTerms` · 77](../src/modules/settings/controllers/settings.controller.ts#L77) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `201` · `Via this.financial.savePayment` |
| `PATCH /api/settings/payment-terms/:id` | [`SettingsController.updateTerms` · 82](../src/modules/settings/controllers/settings.controller.ts#L82) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `200` · `Via this.financial.savePayment` |
| `GET /api/settings/tax-codes` | [`SettingsController.codes` · 87](../src/modules/settings/controllers/settings.controller.ts#L87) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query page string ('page')` · `Query limit string ('limit')` | `200` · `Via this.tax.codes` |
| `POST /api/settings/tax-codes` | [`SettingsController.createCode` · 92](../src/modules/settings/controllers/settings.controller.ts#L92) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `201` · `Via this.tax.createCode` |
| `GET /api/settings/tax-codes/:code/versions` | [`SettingsController.versions` · 95](../src/modules/settings/controllers/settings.controller.ts#L95) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param code string ('code')` · `Query page string ('page')` · `Query limit string ('limit')` | `200` · `Via this.tax.versions` |
| `POST /api/settings/tax-codes/:code/versions` | [`SettingsController.createVersion` · 101](../src/modules/settings/controllers/settings.controller.ts#L101) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param code string ('code')` · `Body body unknown` | `201` · `Via this.tax.saveVersion` |
| `PATCH /api/settings/tax-versions/:versionId` | [`SettingsController.updateVersion` · 106](../src/modules/settings/controllers/settings.controller.ts#L106) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param versionId string ('versionId')` · `Body body unknown` | `200` · `Via this.tax.saveVersion` |
| `POST /api/settings/tax-versions/:id/activate` | [`SettingsController.publish` · 111](../src/modules/settings/controllers/settings.controller.ts#L111) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `200` · `@HttpCode(200)` · `Via this.tax.publish` |
| `POST /api/settings/tax-versions/:id/retire` | [`SettingsController.retire` · 117](../src/modules/settings/controllers/settings.controller.ts#L117) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `200` · `@HttpCode(200)` · `Via this.tax.retire` |
| `POST /api/settings/tax-preview` | [`SettingsController.preview` · 123](../src/modules/settings/controllers/settings.controller.ts#L123) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `200` · `@HttpCode(200)` · `Via this.tax.preview` |
| `GET /api/settings/audit` | [`SettingsController.audit` · 127](../src/modules/settings/controllers/settings.controller.ts#L127) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query page string ('page')` · `Query limit string ('limit')` | `200` · `Via this.store.read` |
| `GET /api/settings/branding/logos` | [`SettingsBrandController.list` · 27](../src/modules/settings/controllers/settings-brand.controller.ts#L27) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query page string ('page')` · `Query limit string ('limit')` | `200` · `Via this.branding.list` |
| `GET /api/settings/branding/logo` | [`SettingsBrandController.logo` · 32](../src/modules/settings/controllers/settings-brand.controller.ts#L32) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `@Header('Cache-Control', 'private, no-store')` · `@Header('X-Content-Type-Options', 'nosniff')` · `@Header('Content-Security-Policy', "default-src 'none'; sandbox")` · `Via this.branding.content` |
| `GET /api/settings/experience/logo` | [`SettingsBrandController.shellLogo` · 40](../src/modules/settings/controllers/settings-brand.controller.ts#L40) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `@Header('Cache-Control', 'private, no-store')` · `@Header('X-Content-Type-Options', 'nosniff')` · `@Header('Content-Security-Policy', "default-src 'none'; sandbox")` · `Via this.branding.content` |
| `POST /api/settings/branding/logo` | [`SettingsBrandController.upload` · 48](../src/modules/settings/controllers/settings-brand.controller.ts#L48) | `JwtAuthGuard` · `@UseGuards(LogoUploadGuard)` | `CurrentUser actor Actor` · `UploadedFile file LogoUpload` | `201` · `@UseInterceptors(FileInterceptor('file', { ...spool, limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 2 } }))` · `Via this.branding.upload` |
| `POST /api/settings/branding/logo/:id/promote` | [`SettingsBrandController.promote` · 53](../src/modules/settings/controllers/settings-brand.controller.ts#L53) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `200` · `@HttpCode(200)` · `Via this.branding.promote` |
| `POST /api/settings/branding/logo/:id/rescan` | [`SettingsBrandController.rescan` · 59](../src/modules/settings/controllers/settings-brand.controller.ts#L59) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `@HttpCode(200)` · `Via this.branding.rescan` |
| `GET /api/settings/documents/numbering` | [`DocumentSettingsController.list` · 40](../src/modules/settings/documents/controllers/document-settings.controller.ts#L40) | `JwtAuthGuard, DocumentSettingsSchemaGuard` | `CurrentUser actor Actor` | `200` · `Via this.numbers.list` |
| `PATCH /api/settings/documents/numbering/:type` | [`DocumentSettingsController.saveNumbering` · 43](../src/modules/settings/documents/controllers/document-settings.controller.ts#L43) | `JwtAuthGuard, DocumentSettingsSchemaGuard` | `CurrentUser actor Actor` · `Param type string ('type')` · `Body body unknown` | `200` · `Via this.numbers.save` |
| `GET /api/settings/documents/preferences/:kind` | [`DocumentSettingsController.preference` · 48](../src/modules/settings/documents/controllers/document-settings.controller.ts#L48) | `JwtAuthGuard, DocumentSettingsSchemaGuard` | `CurrentUser actor Actor` · `Param kind string ('kind')` | `200` · `Via this.preferences.read` |
| `PATCH /api/settings/documents/preferences/:kind` | [`DocumentSettingsController.savePreference` · 53](../src/modules/settings/documents/controllers/document-settings.controller.ts#L53) | `JwtAuthGuard, DocumentSettingsSchemaGuard` | `CurrentUser actor Actor` · `Param kind string ('kind')` · `Body body unknown` | `200` · `Via this.preferences.save` |
| `GET /api/settings/documents/options` | [`DocumentSettingsController.options` · 58](../src/modules/settings/documents/controllers/document-settings.controller.ts#L58) | `JwtAuthGuard, DocumentSettingsSchemaGuard` | `CurrentUser actor Actor` | `200` · `Via this.preferences.options` |
| `POST /api/settings/documents/preview` | [`DocumentSettingsController.preview` · 61](../src/modules/settings/documents/controllers/document-settings.controller.ts#L61) | `JwtAuthGuard, DocumentSettingsSchemaGuard` | `CurrentUser actor Actor` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.store.read` |

### QuotationModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/quotations` | [`QuotationsController.list` · 31](../src/modules/quotations/quotation.controller.ts#L31) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.reads.list` |
| `GET /api/quotations/pending-approvals` | [`QuotationsController.pending` · 34](../src/modules/quotations/quotation.controller.ts#L34) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.decide)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.reads.list` |
| `GET /api/quotations/lookups` | [`QuotationsController.lookup` · 37](../src/modules/quotations/quotation.controller.ts#L37) | `JwtAuthGuard, PermissionsGuard` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.lookups.get` |
| `POST /api/quotations` | [`QuotationsController.create` · 40](../src/modules/quotations/quotation.controller.ts#L40) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.create)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.drafts.create` |
| `POST /api/quotations/preview` | [`QuotationsController.preview` · 43](../src/modules/quotations/quotation.controller.ts#L43) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.create)` | `CurrentUser actor Actor` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.drafts.create` |
| `GET /api/quotations/:id` | [`QuotationsController.detail` · 46](../src/modules/quotations/quotation.controller.ts#L46) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Query version string ('revision')` | `200` · `Via this.reads.detail` |
| `PATCH /api/quotations/:id` | [`QuotationsController.update` · 51](../src/modules/quotations/quotation.controller.ts#L51) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.edit)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `Via this.drafts.update` |
| `POST /api/quotations/:id/preview` | [`QuotationsController.previewUpdate` · 56](../src/modules/quotations/quotation.controller.ts#L56) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.edit)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.drafts.update` |
| `POST /api/quotations/:id/actions/:action` | [`QuotationsController.transition` · 61](../src/modules/quotations/quotation.controller.ts#L61) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param action string ('action')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.lifecycle.run` |
| `GET /api/quotations/:id/costs` | [`QuotationsController.costs` · 66](../src/modules/quotations/quotation.controller.ts#L66) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Query version string ('revision')` | `200` · `Via this.estimates.read` |
| `PUT /api/quotations/:id/costs` | [`QuotationsController.saveCosts` · 71](../src/modules/quotations/quotation.controller.ts#L71) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.costView, p.costEdit)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `Via this.estimates.save` |
| `GET /api/settings/quotation-approval-rules` | [`QuotationRulesController.list` · 20](../src/modules/quotations/controllers/quotation-rules.controller.ts#L20) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.rules)` | `CurrentUser actor Actor` | `200` · `Via this.rules.list` |
| `GET /api/settings/quotation-approval-rules/lookups` | [`QuotationRulesController.lookups` · 22](../src/modules/quotations/controllers/quotation-rules.controller.ts#L22) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.rules)` | `CurrentUser actor Actor` | `200` · `Via this.rules.lookups` |
| `POST /api/settings/quotation-approval-rules` | [`QuotationRulesController.create` · 24](../src/modules/quotations/controllers/quotation-rules.controller.ts#L24) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.rules)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.rules.save` |
| `PATCH /api/settings/quotation-approval-rules/:id` | [`QuotationRulesController.update` · 26](../src/modules/quotations/controllers/quotation-rules.controller.ts#L26) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.rules)` | `CurrentUser actor Actor` · `Param identifier string ('id')` · `Body input unknown` | `200` · `Via this.rules.save` |
| `POST /api/settings/quotation-approval-rules/preview` | [`QuotationRulesController.preview` · 30](../src/modules/quotations/controllers/quotation-rules.controller.ts#L30) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.rules)` | `CurrentUser actor Actor` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.rules.preview` |
| `GET /api/quotations/:id/revisions/:revision/document` | [`QuotationDocumentsController.status` · 43](../src/modules/quotations/controllers/quotation-documents.controller.ts#L43) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param key string ('id')` · `Param rev string ('revision')` | `200` · `Via this.settings.db.commercialDocument.findUnique` |
| `GET /api/quotations/:id/revisions/:revision/document/pdf` | [`QuotationDocumentsController.download` · 49](../src/modules/quotations/controllers/quotation-documents.controller.ts#L49) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param key string ('id')` · `Param rev string ('revision')` · `Query inline string ('inline')` | `200` · `Via this.docs.file` |
| `POST /api/quotations/:id/revisions/:revision/document/preview` | [`QuotationDocumentsController.preview` · 57](../src/modules/quotations/controllers/quotation-documents.controller.ts#L57) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param key string ('id')` · `Param rev string ('revision')` · `Body input unknown` | `201` · `Via this.docs.draft` |
| `POST /api/quotations/:id/revisions/:revision/document/render` | [`QuotationDocumentsController.render` · 70](../src/modules/quotations/controllers/quotation-documents.controller.ts#L70) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param key string ('id')` · `Param rev string ('revision')` · `Body input unknown` | `201` · `Via this.docs.render` |

### CommercialCoreModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/document-templates` | [`DocumentTemplatesController.list` · 19](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L19) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query type string ('type')` | `200` · `Via this.templates.list` |
| `GET /api/document-templates/choices` | [`DocumentTemplatesController.choices` · 22](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L22) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query type string ('type')` | `200` · `Via this.templates.choices` |
| `POST /api/document-templates` | [`DocumentTemplatesController.create` · 25](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L25) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.templates.create` |
| `POST /api/document-templates/system-default` | [`DocumentTemplatesController.systemDefault` · 28](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L28) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.templates.systemDefault` |
| `POST /api/document-templates/preview` | [`DocumentTemplatesController.preview` · 31](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L31) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `@Header('Cache-Control', 'no-store')` · `Via this.docs.draft` |
| `POST /api/document-templates/:id/:action` | [`DocumentTemplatesController.change` · 43](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L43) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param action string ('action')` · `Body input unknown` | `201` · `Via this.templates.change` |

### ProposalsModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/proposals` | [`ProposalsController.list` · 22](../src/modules/proposals/controllers/proposals.controller.ts#L22) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query input unknown` | `200` · `Via this.proposals.list` |
| `GET /api/proposals/lookups` | [`ProposalsController.lookup` · 24](../src/modules/proposals/controllers/proposals.controller.ts#L24) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query input unknown` | `200` · `Via this.lookups.get` |
| `GET /api/proposals/outlines` | [`ProposalsController.outlines` · 26](../src/modules/proposals/controllers/proposals.controller.ts#L26) | `JwtAuthGuard` | — | `200` · `Handler response` |
| `GET /api/proposals/:id` | [`ProposalsController.detail` · 28](../src/modules/proposals/controllers/proposals.controller.ts#L28) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Query rev string ('revision')` | `200` · `Via this.proposals.detail` |
| `POST /api/proposals` | [`ProposalsController.create` · 32](../src/modules/proposals/controllers/proposals.controller.ts#L32) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.proposals.create` |
| `PATCH /api/proposals/:id` | [`ProposalsController.save` · 34](../src/modules/proposals/controllers/proposals.controller.ts#L34) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `Via this.proposals.update` |
| `POST /api/proposals/:id/actions/:action` | [`ProposalsController.action` · 38](../src/modules/proposals/controllers/proposals.controller.ts#L38) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param action string ('action')` · `Body input unknown` | `201` · `Via this.proposals.action` |
| `GET /api/proposals/:id/revisions/:revision/pdf` | [`ProposalsController.download` · 41](../src/modules/proposals/controllers/proposals.controller.ts#L41) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param rev string ('revision')` · `Query inline string ('inline')` | `200` · `Via this.proposals.pdf` |
| `POST /api/proposals/:id/revisions/:revision/:action` | [`ProposalsController.render` · 46](../src/modules/proposals/controllers/proposals.controller.ts#L46) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param rev string ('revision')` · `Param action string ('action')` | `201` · `Via this.proposals.pdf` |
| `POST /api/proposals/:id/attachments` | [`ProposalAttachmentsController.upload` · 25](../src/modules/proposals/controllers/proposal-attachments.controller.ts#L25) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `UploadedFile file Upload &#124; undefined` | `201` · `@UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))` · `Via this.txs.write` |
| `GET /api/proposals/:id/attachments/:attachment` | [`ProposalAttachmentsController.download` · 55](../src/modules/proposals/controllers/proposal-attachments.controller.ts#L55) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param attachment string ('attachment')` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('X-Content-Type-Options', 'nosniff')` · `Via this.media.download` |

### ProjectsModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/projects` | [`ProjectsController.list` · 26](../src/modules/projects/controllers/projects.controller.ts#L26) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.projects.list` |
| `POST /api/projects` | [`ProjectsController.create` · 29](../src/modules/projects/controllers/projects.controller.ts#L29) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.projects.create` |
| `GET /api/projects/overview` | [`ProjectsController.summary` · 32](../src/modules/projects/controllers/projects.controller.ts#L32) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.overview.read` |
| `GET /api/projects/milestone-presets` | [`ProjectsController.presets` · 35](../src/modules/projects/controllers/projects.controller.ts#L35) | `JwtAuthGuard` | — | `200` · `Handler response` |
| `GET /api/projects/lookups` | [`ProjectsController.lookup` · 38](../src/modules/projects/controllers/projects.controller.ts#L38) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query kind string ('kind')` · `Query search string ('search')` · `Query departmentId string ('departmentId')` · `Query selected string ('selected')` | `200` · `Via this.lookups.find` |
| `GET /api/projects/:id/history` | [`ProjectsController.history` · 44](../src/modules/projects/controllers/projects.controller.ts#L44) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Query page string ('page')` | `200` · `Via this.lookups.history` |
| `GET /api/projects/:id` | [`ProjectsController.detail` · 49](../src/modules/projects/controllers/projects.controller.ts#L49) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.projects.detail` |
| `PATCH /api/projects/:id` | [`ProjectsController.update` · 52](../src/modules/projects/controllers/projects.controller.ts#L52) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `Via this.projects.update` |
| `GET /api/projects/:id/commercial` | [`ProjectsController.commercial` · 57](../src/modules/projects/controllers/projects.controller.ts#L57) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.projects.commercialView` |
| `GET /api/projects/:id/costing` | [`ProjectsController.costs` · 60](../src/modules/projects/controllers/projects.controller.ts#L60) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.costing.detail` |
| `PATCH /api/projects/:id/costing` | [`ProjectsController.estimate` · 63](../src/modules/projects/controllers/projects.controller.ts#L63) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `Via this.costing.setEstimate` |
| `POST /api/projects/:id/expenses` | [`ProjectsController.expense` · 68](../src/modules/projects/controllers/projects.controller.ts#L68) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.costing.expense` |
| `POST /api/projects/:id/lifecycle` | [`ProjectsController.transition` · 73](../src/modules/projects/controllers/projects.controller.ts#L73) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.lifecycle.transition` |
| `POST /api/projects/:id/progress` | [`ProjectsController.progress` · 78](../src/modules/projects/controllers/projects.controller.ts#L78) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.projects.setProgress` |
| `POST /api/projects/:id/team` | [`ProjectsController.addMember` · 83](../src/modules/projects/controllers/projects.controller.ts#L83) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.team.add` |
| `POST /api/projects/:id/team/:member/end` | [`ProjectsController.endMember` · 88](../src/modules/projects/controllers/projects.controller.ts#L88) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param member string ('member')` · `Body input unknown` | `201` · `Via this.team.end` |
| `POST /api/projects/:id/milestones` | [`ProjectsController.addMilestone` · 93](../src/modules/projects/controllers/projects.controller.ts#L93) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.milestones.save` |
| `PATCH /api/projects/:id/milestones/:milestone` | [`ProjectsController.editMilestone` · 98](../src/modules/projects/controllers/projects.controller.ts#L98) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param milestone string ('milestone')` · `Body input unknown` | `200` · `Via this.milestones.save` |
| `POST /api/projects/:id/milestone-presets` | [`ProjectsController.importPresets` · 103](../src/modules/projects/controllers/projects.controller.ts#L103) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.milestones.presets` |
| `POST /api/projects/:id/dependencies` | [`ProjectsController.dependency` · 108](../src/modules/projects/controllers/projects.controller.ts#L108) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.milestones.dependency` |
| `POST /api/projects/:id/milestones/:milestone/dependencies` | [`ProjectsController.milestoneDependency` · 113](../src/modules/projects/controllers/projects.controller.ts#L113) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param milestone string ('milestone')` · `Body input unknown` | `201` · `Via this.milestones.dependency` |
| `POST /api/projects/:id/deliverables` | [`ProjectsController.addDeliverable` · 118](../src/modules/projects/controllers/projects.controller.ts#L118) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.deliverables.save` |
| `PATCH /api/projects/:id/deliverables/:deliverable` | [`ProjectsController.editDeliverable` · 123](../src/modules/projects/controllers/projects.controller.ts#L123) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param deliverable string ('deliverable')` · `Body input unknown` | `200` · `Via this.deliverables.save` |
| `POST /api/projects/:id/deliverables/:deliverable/submit` | [`ProjectsController.submit` · 128](../src/modules/projects/controllers/projects.controller.ts#L128) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param deliverable string ('deliverable')` · `Body input unknown` | `201` · `Via this.deliverables.submit` |
| `POST /api/projects/:id/deliverables/:deliverable/review` | [`ProjectsController.review` · 133](../src/modules/projects/controllers/projects.controller.ts#L133) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param deliverable string ('deliverable')` · `Body input unknown` | `201` · `Via this.deliverables.review` |
| `GET /api/work-logs` | [`WorkLogsController.list` · 18](../src/modules/projects/controllers/work-logs.controller.ts#L18) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.logs.list` |
| `GET /api/work-logs/review` | [`WorkLogsController.pending` · 21](../src/modules/projects/controllers/work-logs.controller.ts#L21) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.logs.list` |
| `GET /api/work-logs/active` | [`WorkLogsController.active` · 24](../src/modules/projects/controllers/work-logs.controller.ts#L24) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.timers.active` |
| `POST /api/work-logs/timers` | [`WorkLogsController.start` · 27](../src/modules/projects/controllers/work-logs.controller.ts#L27) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.timers.start` |
| `POST /api/work-logs/cost-rates` | [`WorkLogsController.rate` · 30](../src/modules/projects/controllers/work-logs.controller.ts#L30) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.costing.rate` |
| `GET /api/work-logs/cost-rates/:employee` | [`WorkLogsController.rates` · 33](../src/modules/projects/controllers/work-logs.controller.ts#L33) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param employee string ('employee')` · `Query department string ('departmentId')` | `200` · `Via this.costing.rates` |
| `POST /api/work-logs` | [`WorkLogsController.create` · 38](../src/modules/projects/controllers/work-logs.controller.ts#L38) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.logs.create` |
| `PATCH /api/work-logs/:id` | [`WorkLogsController.edit` · 41](../src/modules/projects/controllers/work-logs.controller.ts#L41) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `Via this.logs.edit` |
| `POST /api/work-logs/:id/submit` | [`WorkLogsController.submit` · 46](../src/modules/projects/controllers/work-logs.controller.ts#L46) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.logs.submit` |
| `POST /api/work-logs/:id/review` | [`WorkLogsController.review` · 51](../src/modules/projects/controllers/work-logs.controller.ts#L51) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.logs.review` |
| `POST /api/work-logs/:id/correct` | [`WorkLogsController.correct` · 56](../src/modules/projects/controllers/work-logs.controller.ts#L56) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.logs.correction` |
| `POST /api/work-logs/:id/reconcile-timer` | [`WorkLogsController.reconcile` · 61](../src/modules/projects/controllers/work-logs.controller.ts#L61) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.timers.reconcile` |
| `POST /api/work-logs/:id/timer` | [`WorkLogsController.timer` · 66](../src/modules/projects/controllers/work-logs.controller.ts#L66) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.timers.change` |
| `GET /api/projects/:id/documents` | [`ProjectDocumentsController.list` · 24](../src/modules/projects/controllers/project-documents.controller.ts#L24) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Handler response` |
| `POST /api/projects/:id/documents` | [`ProjectDocumentsController.upload` · 33](../src/modules/projects/controllers/project-documents.controller.ts#L33) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `UploadedFile file Upload &#124; undefined` | `201` · `@UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))` · `Via this.store` |
| `POST /api/projects/:id/documents/deliverables/:deliverable` | [`ProjectDocumentsController.uploadDeliverable` · 40](../src/modules/projects/controllers/project-documents.controller.ts#L40) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param deliverable string ('deliverable')` · `UploadedFile file Upload &#124; undefined` | `201` · `@UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))` · `Via this.store` |
| `POST /api/projects/:id/documents/expenses/:expense` | [`ProjectDocumentsController.uploadExpense` · 48](../src/modules/projects/controllers/project-documents.controller.ts#L48) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param expense string ('expense')` · `UploadedFile file Upload &#124; undefined` | `201` · `@UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))` · `Via this.store` |
| `GET /api/projects/:id/documents/:document` | [`ProjectDocumentsController.download` · 56](../src/modules/projects/controllers/project-documents.controller.ts#L56) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param doc string ('document')` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('X-Content-Type-Options', 'nosniff')` · `Via this.media.download` |

### TrainingModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/training/batches` | [`TrainingBatchesController.list` · 23](../src/modules/training/controllers/training-batches.controller.ts#L23) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query body TrainingBatchQueryDto` | `200` · `Via this.batches.list` |
| `POST /api/training/batches` | [`TrainingBatchesController.create` · 28](../src/modules/training/controllers/training-batches.controller.ts#L28) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `201` · `Via this.batches.save` |
| `GET /api/training/batches/:batchId` | [`TrainingBatchesController.detail` · 33](../src/modules/training/controllers/training-batches.controller.ts#L33) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` | `200` · `Via this.batches.detail` |
| `PATCH /api/training/batches/:batchId` | [`TrainingBatchesController.update` · 38](../src/modules/training/controllers/training-batches.controller.ts#L38) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Body body unknown` | `200` · `Via this.batches.save` |
| `POST /api/training/batches/:batchId/lifecycle` | [`TrainingBatchesController.lifecycle` · 43](../src/modules/training/controllers/training-batches.controller.ts#L43) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Body body unknown` | `201` · `Via this.batches.transition` |
| `POST /api/training/batches/:batchId/trainers` | [`TrainingBatchesController.trainers` · 48](../src/modules/training/controllers/training-batches.controller.ts#L48) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Body body unknown` | `201` · `Via this.batches.staff` |
| `GET /api/training/batches/:batchId/history` | [`TrainingBatchesController.history` · 53](../src/modules/training/controllers/training-batches.controller.ts#L53) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Query body unknown` | `200` · `Via this.queries.history` |
| `GET /api/training/batches/:batchId/enrollments` | [`TrainingBatchesController.enrollments` · 58](../src/modules/training/controllers/training-batches.controller.ts#L58) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Query body unknown` | `200` · `Via this.enroll.list` |
| `POST /api/training/batches/:batchId/enrollments` | [`TrainingBatchesController.createEnrollment` · 63](../src/modules/training/controllers/training-batches.controller.ts#L63) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Body body TrainingEnrollmentDto` · `Swagger application/json TrainingEnrollmentDto` | `201` · `Via this.enroll.create` |
| `POST /api/training/batches/:batchId/participants` | [`TrainingBatchesController.participant` · 68](../src/modules/training/controllers/training-batches.controller.ts#L68) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Body body unknown` | `201` · `Via this.enroll.saveProfile` |
| `PATCH /api/training/batches/:batchId/participants/:id` | [`TrainingBatchesController.editProfile` · 73](../src/modules/training/controllers/training-batches.controller.ts#L73) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Body body unknown` · `Param id string ('id')` | `200` · `Via this.enroll.saveProfile` |
| `GET /api/training/batches/:batchId/enrollments/:id/commercial` | [`TrainingBatchesController.commercial` · 78](../src/modules/training/controllers/training-batches.controller.ts#L78) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` | `200` · `Via this.enroll.provenance` |
| `POST /api/training/batches/:batchId/enrollments/:id/change` | [`TrainingBatchesController.change` · 83](../src/modules/training/controllers/training-batches.controller.ts#L83) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` · `Body body unknown` | `201` · `Via this.enroll.change` |
| `GET /api/training/batches/:batchId/sessions` | [`TrainingBatchesController.sessions` · 88](../src/modules/training/controllers/training-batches.controller.ts#L88) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Query body unknown` | `200` · `Via this.schedule.list` |
| `POST /api/training/batches/:batchId/sessions` | [`TrainingBatchesController.session` · 93](../src/modules/training/controllers/training-batches.controller.ts#L93) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Body body unknown` | `201` · `Via this.schedule.session` |
| `PATCH /api/training/batches/:batchId/sessions/:id` | [`TrainingBatchesController.editSession` · 98](../src/modules/training/controllers/training-batches.controller.ts#L98) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` · `Body body unknown` | `200` · `Via this.schedule.session` |
| `POST /api/training/batches/:batchId/sessions/:id/status` | [`TrainingBatchesController.sessionStatus` · 103](../src/modules/training/controllers/training-batches.controller.ts#L103) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` · `Body body unknown` | `201` · `Via this.schedule.status` |
| `POST /api/training/batches/:batchId/rules` | [`TrainingBatchesController.rule` · 108](../src/modules/training/controllers/training-batches.controller.ts#L108) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Body body unknown` | `201` · `Via this.schedule.rule` |
| `POST /api/training/batches/:batchId/rules/:id` | [`TrainingBatchesController.ruleAction` · 113](../src/modules/training/controllers/training-batches.controller.ts#L113) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` · `Body body unknown` | `201` · `Via this.schedule.ruleAction` |
| `GET /api/training/batches/:batchId/attendance` | [`TrainingOperationsController.attendance` · 22](../src/modules/training/controllers/training-operations.controller.ts#L22) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Query body unknown` | `200` · `Via this.marks.read` |
| `POST /api/training/batches/:batchId/attendance` | [`TrainingOperationsController.mark` · 27](../src/modules/training/controllers/training-operations.controller.ts#L27) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Body body unknown` | `201` · `Via this.marks.mark` |
| `GET /api/training/batches/:batchId/learning` | [`TrainingOperationsController.learningDetail` · 32](../src/modules/training/controllers/training-operations.controller.ts#L32) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Query id string ('placementId')` | `200` · `Via this.learning.read` |
| `POST /api/training/batches/:batchId/topics/:id` | [`TrainingOperationsController.topic` · 37](../src/modules/training/controllers/training-operations.controller.ts#L37) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` · `Body body unknown` | `201` · `Via this.learning.topic` |
| `POST /api/training/batches/:batchId/activities` | [`TrainingOperationsController.activity` · 42](../src/modules/training/controllers/training-operations.controller.ts#L42) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Body body unknown` | `201` · `Via this.learning.activity` |
| `POST /api/training/batches/:batchId/activities/:id/submissions/:placement` | [`TrainingOperationsController.submission` · 47](../src/modules/training/controllers/training-operations.controller.ts#L47) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` · `Param placement string ('placement')` · `Body body unknown` | `201` · `Via this.learning.submission` |
| `POST /api/training/batches/:batchId/assessments` | [`TrainingOperationsController.assessment` · 52](../src/modules/training/controllers/training-operations.controller.ts#L52) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Body body unknown` | `201` · `Via this.learning.assessment` |
| `POST /api/training/batches/:batchId/assessments/:id/evaluations/:placement` | [`TrainingOperationsController.evaluation` · 57](../src/modules/training/controllers/training-operations.controller.ts#L57) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` · `Param placement string ('placement')` · `Body body unknown` | `201` · `Via this.learning.evaluation` |
| `GET /api/training/batches/:batchId/progress` | [`TrainingOperationsController.progressSummary` · 62](../src/modules/training/controllers/training-operations.controller.ts#L62) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Query body unknown` | `200` · `Via this.progress.summary` |
| `POST /api/training/batches/:batchId/enrollments/:id/complete` | [`TrainingOperationsController.finish` · 67](../src/modules/training/controllers/training-operations.controller.ts#L67) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` · `Body body unknown` | `201` · `Via this.progress.finish` |
| `GET /api/training/batches/:batchId/enrollments/:id/stipends` | [`TrainingOperationsController.stipendDetails` · 72](../src/modules/training/controllers/training-operations.controller.ts#L72) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` | `200` · `Via this.stipends.read` |
| `POST /api/training/batches/:batchId/enrollments/:id/stipend-policy` | [`TrainingOperationsController.policy` · 77](../src/modules/training/controllers/training-operations.controller.ts#L77) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` · `Body body unknown` | `201` · `Via this.stipends.policy` |
| `POST /api/training/batches/:batchId/enrollments/:id/stipends` | [`TrainingOperationsController.calculate` · 82](../src/modules/training/controllers/training-operations.controller.ts#L82) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` · `Body body unknown` | `201` · `Via this.stipends.calculate` |
| `POST /api/training/batches/:batchId/enrollments/:id/stipends/:stipendId` | [`TrainingOperationsController.decision` · 87](../src/modules/training/controllers/training-operations.controller.ts#L87) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('id')` · `Param stipendId string ('stipendId')` · `Body body unknown` | `201` · `Via this.stipends.action` |
| `GET /api/training/lookups` | [`TrainingQueriesController.lookups` · 13](../src/modules/training/controllers/training-queries.controller.ts#L13) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.queries.lookups` |
| `GET /api/training/participants` | [`TrainingQueriesController.profiles` · 16](../src/modules/training/controllers/training-queries.controller.ts#L16) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.enrollments.profiles` |
| `GET /api/training/participants/:id` | [`TrainingQueriesController.profile` · 19](../src/modules/training/controllers/training-queries.controller.ts#L19) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.enrollments.history` |
| `GET /api/training/related/:entity/:id` | [`TrainingQueriesController.related` · 22](../src/modules/training/controllers/training-queries.controller.ts#L22) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param entity string ('entity')` · `Param id string ('id')` | `200` · `Via this.queries.related` |
| `GET /api/training/batches/:batchId/documents` | [`TrainingDocumentsController.list` · 23](../src/modules/training/controllers/training-documents.controller.ts#L23) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` | `200` · `Handler response` |
| `POST /api/training/batches/:batchId/documents` | [`TrainingDocumentsController.upload` · 33](../src/modules/training/controllers/training-documents.controller.ts#L33) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param raw string ('batchId')` · `Query input string &#124; undefined ('submissionId')` · `UploadedFile file Upload &#124; undefined` | `201` · `@UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))` · `Via this.txs.write` |
| `GET /api/training/batches/:batchId/documents/:documentId` | [`TrainingDocumentsController.download` · 59](../src/modules/training/controllers/training-documents.controller.ts#L59) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param batchId string ('batchId')` · `Param id string ('documentId')` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('X-Content-Type-Options', 'nosniff')` · `Via this.media.download` |

### CommercialEngagementModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/commercial-documents/:id/links` | [`CommercialEngagementController.list` · 19](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L19) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.links.history` |
| `POST /api/commercial-documents/:id/links` | [`CommercialEngagementController.create` · 21](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L21) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.links.create` |
| `POST /api/commercial-documents/:id/links/:link/revoke` | [`CommercialEngagementController.revoke` · 25](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L25) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param link string ('link')` | `201` · `Via this.links.revoke` |
| `GET /api/commercial-documents/:id/communications` | [`CommercialEngagementController.communications` · 29](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L29) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.communication.history` |
| `POST /api/commercial-documents/:id/communications` | [`CommercialEngagementController.share` · 33](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L33) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.communication.prepare` |
| `POST /api/commercial-documents/:document/customer-selection` | [`CommercialEngagementController.preview` · 37](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L37) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param document string ('document')` · `Body input unknown` | `201` · `Via this.acceptance.preview` |
| `POST /api/commercial-documents/:document/manual-acceptance` | [`CommercialEngagementController.accept` · 41](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L41) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param document string ('document')` · `Body input unknown` | `201` · `Via this.acceptance.accept` |
| `POST /api/commercial-documents/:document/customer-response` | [`CommercialEngagementController.respond` · 45](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L45) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param document string ('document')` · `Body input unknown` | `201` · `Via this.acceptance.respond` |
| `POST /api/commercial-documents/:document/change-order/selection` | [`CommercialEngagementController.changePreview` · 49](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L49) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param document string ('document')` | `201` · `Via this.changes.preview` |
| `POST /api/commercial-documents/:document/change-order/accept` | [`CommercialEngagementController.changeAccept` · 52](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L52) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param document string ('document')` · `Body input unknown` | `201` · `Via this.changes.accept` |
| `POST /api/commercial-documents/:document/change-order/response` | [`CommercialEngagementController.changeResponse` · 57](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L57) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param document string ('document')` · `Body input unknown` | `201` · `Via this.changes.respond` |
| `GET /api/quotations/:quote/customer-responses` | [`CommercialEngagementController.review` · 62](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L62) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param quote string ('quote')` | `200` · `Via this.selection.review` |
| `POST /api/quotations/:quote/customer-responses/:request/decision` | [`CommercialEngagementController.decide` · 66](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L66) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param quote string ('quote')` · `Param request string ('request')` · `Body input unknown` | `201` · `Via this.selection.decide` |
| `GET /api/quotations/:quote/acceptance` | [`CommercialEngagementController.evidence` · 71](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L71) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param quote string ('quote')` | `200` · `Via this.acceptance.history` |
| `GET /api/deals/:deal/accepted-quotation` | [`CommercialEngagementController.deal` · 75](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L75) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param deal string ('deal')` | `200` · `Via this.acceptance.deal` |
| `POST /api/public/documents/view` | [`PublicDocumentsController.view` · 16](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L16) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.links.view` |
| `POST /api/public/documents/pdf` | [`PublicDocumentsController.pdf` · 18](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L18) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.links.download` |
| `POST /api/public/documents/attachment` | [`PublicDocumentsController.attachment` · 21](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L21) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@Header('X-Content-Type-Options', 'nosniff')` · `@HttpCode(200)` · `Via this.links.attachment` |
| `POST /api/public/documents/selection` | [`PublicDocumentsController.selection` · 27](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L27) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.acceptance.preview` |
| `POST /api/public/documents/accept` | [`PublicDocumentsController.accept` · 31](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L31) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.acceptance.accept` |
| `POST /api/public/documents/change-order/selection` | [`PublicDocumentsController.changeSelection` · 37](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L37) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.changes.preview` |
| `POST /api/public/documents/change-order/accept` | [`PublicDocumentsController.changeAccept` · 41](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L41) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.changes.accept` |
| `POST /api/public/documents/change-order/response` | [`PublicDocumentsController.changeResponse` · 45](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L45) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.changes.respond` |
| `POST /api/public/documents/response` | [`PublicDocumentsController.response` · 48](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L48) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.acceptance.respond` |
| `POST /api/commercial-documents/:id/acceptance-evidence` | [`AcceptanceEvidenceController.upload` · 19](../src/modules/commercial-engagement/controllers/acceptance-evidence.controller.ts#L19) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `UploadedFile file Upload &#124; undefined` | `201` · `@UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload, files: 1, fields: 0, parts: 2 } }))` · `Via this.txs.write` |
| `GET /api/commercial-documents/:id/acceptance-evidence/:attachment` | [`AcceptanceEvidenceController.download` · 47](../src/modules/commercial-engagement/controllers/acceptance-evidence.controller.ts#L47) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param attachment string ('attachment')` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('X-Content-Type-Options', 'nosniff')` · `Via this.media.download` |

### ChangeOrdersModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/change-orders` | [`ChangeOrdersController.list` · 15](../src/modules/change-orders/controllers/change-orders.controller.ts#L15) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.orders.list` |
| `GET /api/change-orders/:id` | [`ChangeOrdersController.detail` · 18](../src/modules/change-orders/controllers/change-orders.controller.ts#L18) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.orders.detail` |
| `POST /api/projects/:id/change-orders` | [`ChangeOrdersController.create` · 21](../src/modules/change-orders/controllers/change-orders.controller.ts#L21) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.orders.create` |
| `GET /api/projects/:id/change-orders/choices` | [`ChangeOrdersController.choices` · 26](../src/modules/change-orders/controllers/change-orders.controller.ts#L26) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.orders.choices` |
| `POST /api/projects/:id/change-orders/preview` | [`ChangeOrdersController.preview` · 29](../src/modules/change-orders/controllers/change-orders.controller.ts#L29) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.orders.preview` |
| `PATCH /api/change-orders/:id` | [`ChangeOrdersController.update` · 34](../src/modules/change-orders/controllers/change-orders.controller.ts#L34) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `Via this.orders.update` |
| `POST /api/change-orders/:id/actions` | [`ChangeOrdersController.action` · 39](../src/modules/change-orders/controllers/change-orders.controller.ts#L39) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.orders.act` |
| `GET /api/change-orders/:id/preview-pdf` | [`ChangeOrdersController.draft` · 44](../src/modules/change-orders/controllers/change-orders.controller.ts#L44) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Query template string ('templateId')` | `200` · `@Header('X-Content-Type-Options', 'nosniff')` · `Via this.orders.draftPdf` |
| `POST /api/change-orders/:id/revisions/:revision/render` | [`ChangeOrdersController.render` · 50](../src/modules/change-orders/controllers/change-orders.controller.ts#L50) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param revision string ('revision')` | `201` · `Via this.orders.pdf` |
| `GET /api/change-orders/:id/revisions/:revision/pdf` | [`ChangeOrdersController.pdf` · 55](../src/modules/change-orders/controllers/change-orders.controller.ts#L55) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param revision string ('revision')` | `200` · `@Header('X-Content-Type-Options', 'nosniff')` · `Via this.orders.pdf` |

### BillingModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/billing/related/:kind/:id` | [`BillingController.summary` · 36](../src/modules/billing/controllers/billing.controller.ts#L36) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor Actor` · `Param kind string ('kind')` · `Param id string ('id')` | `200` · `Via this.related.get` |
| `GET /api/billing/lookups` | [`BillingController.lookup` · 41](../src/modules/billing/controllers/billing.controller.ts#L41) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor Actor` · `Query input unknown` | `200` · `Via this.lookups.get` |
| `GET /api/billing/agreements` | [`BillingController.agreements` · 44](../src/modules/billing/controllers/billing.controller.ts#L44) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.reads.agreements` |
| `POST /api/billing/agreements` | [`BillingController.register` · 47](../src/modules/billing/controllers/billing.controller.ts#L47) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.create)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.sources.register` |
| `POST /api/billing/agreements/direct` | [`BillingController.registerDirect` · 50](../src/modules/billing/controllers/billing.controller.ts#L50) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.create)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.direct.create` |
| `GET /api/billing/agreements/:id` | [`BillingController.agreement` · 53](../src/modules/billing/controllers/billing.controller.ts#L53) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.sources.detail` |
| `GET /api/billing/documents` | [`BillingController.list` · 56](../src/modules/billing/controllers/billing.controller.ts#L56) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.reads.documents` |
| `POST /api/billing/documents` | [`BillingController.create` · 59](../src/modules/billing/controllers/billing.controller.ts#L59) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.create)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.drafts.create` |
| `GET /api/billing/documents/:id` | [`BillingController.detail` · 62](../src/modules/billing/controllers/billing.controller.ts#L62) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.reads.detail` |
| `POST /api/billing/documents/:id/actions/:action` | [`BillingController.action` · 65](../src/modules/billing/controllers/billing.controller.ts#L65) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param action string ('action')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.lifecycle.change` |
| `GET /api/billing/documents/:id/preview` | [`BillingController.preview` · 70](../src/modules/billing/controllers/billing.controller.ts#L70) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.download)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Query template string ('template')` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.documents.preview` |
| `POST /api/billing/documents/:id/render` | [`BillingController.render` · 75](../src/modules/billing/controllers/billing.controller.ts#L75) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.download)` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `@HttpCode(200)` · `Via this.documents.render` |
| `GET /api/billing/documents/:id/pdf` | [`BillingController.pdf` · 78](../src/modules/billing/controllers/billing.controller.ts#L78) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.download)` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.documents.file` |
| `POST /api/billing/documents/:id/credits` | [`BillingController.credit` · 81](../src/modules/billing/controllers/billing.controller.ts#L81) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.adjust)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.adjustments.createCredit` |
| `POST /api/billing/documents/:id/debits` | [`BillingController.debit` · 86](../src/modules/billing/controllers/billing.controller.ts#L86) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.adjust)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.debits.create` |
| `POST /api/billing/documents/:id/revisions` | [`BillingController.revising` · 91](../src/modules/billing/controllers/billing.controller.ts#L91) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.edit, p.create)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.revisions.revise` |
| `GET /api/billing/work` | [`BillingController.workList` · 96](../src/modules/billing/controllers/billing.controller.ts#L96) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.work)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.work.list` |
| `POST /api/billing/work/:id` | [`BillingController.classifyWork` · 99](../src/modules/billing/controllers/billing.controller.ts#L99) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.work)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.work.classify` |
| `POST /api/billing/hourly` | [`BillingController.hourly` · 104](../src/modules/billing/controllers/billing.controller.ts#L104) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.create)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.work.draft` |
| `GET /api/billing/schedules` | [`BillingController.scheduleList` · 107](../src/modules/billing/controllers/billing.controller.ts#L107) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.schedule)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.schedules.list` |
| `POST /api/billing/schedules` | [`BillingController.newSchedule` · 110](../src/modules/billing/controllers/billing.controller.ts#L110) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.schedule, p.create)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.schedules.create` |
| `PUT /api/billing/schedules/:id` | [`BillingController.updateSchedule` · 113](../src/modules/billing/controllers/billing.controller.ts#L113) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.schedule)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `Via this.schedules.update` |
| `POST /api/billing/schedules/:id/generate` | [`BillingController.generate` · 118](../src/modules/billing/controllers/billing.controller.ts#L118) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.schedule, p.create)` | `CurrentUser actor Actor` · `Param id string ('id')` | `201` · `Via this.schedules.generate` |
| `GET /api/billing/approvals/policy` | [`BillingController.rules` · 121](../src/modules/billing/controllers/billing.controller.ts#L121) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.rules)` | `CurrentUser actor Actor` | `200` · `Via this.policy.read` |
| `PUT /api/billing/approvals/policy` | [`BillingController.saveRules` · 124](../src/modules/billing/controllers/billing.controller.ts#L124) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.rules)` | `CurrentUser actor Actor` · `Body input unknown` | `200` · `Via this.policy.save` |
| `GET /api/billing/reports/register` | [`BillingController.report` · 127](../src/modules/billing/controllers/billing.controller.ts#L127) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.report)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.reads.register` |
| `GET /api/billing/reports/register.csv` | [`BillingController.csv` · 130](../src/modules/billing/controllers/billing.controller.ts#L130) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.report, p.export)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.exports.csv` |
| `GET /api/billing/reports/register.xlsx` | [`BillingController.excel` · 133](../src/modules/billing/controllers/billing.controller.ts#L133) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.report, p.export)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.exports.spreadsheet` |
| `GET /api/billing/reports/register.pdf` | [`BillingController.printed` · 136](../src/modules/billing/controllers/billing.controller.ts#L136) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.report, p.export)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.exports.print` |
| `GET /api/billing/reports/stipends` | [`BillingController.stipendReport` · 139](../src/modules/billing/controllers/billing.controller.ts#L139) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.report)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.stipends.read` |
| `GET /api/billing/documents/:id/shares` | [`BillingSharingController.history` · 20](../src/modules/billing/controllers/billing-sharing.controller.ts#L20) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.share)` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.sharing.history` |
| `POST /api/billing/documents/:id/shares` | [`BillingSharingController.create` · 23](../src/modules/billing/controllers/billing-sharing.controller.ts#L23) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.share, p.download)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.sharing.create` |
| `DELETE /api/billing/documents/:id/shares/:link` | [`BillingSharingController.revoke` · 26](../src/modules/billing/controllers/billing-sharing.controller.ts#L26) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(p.view, p.share)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param link string ('link')` | `200` · `Via this.sharing.revoke` |
| `POST /api/public/documents/billing/pdf` | [`PublicBillingController.pdf` · 36](../src/modules/billing/controllers/billing-sharing.controller.ts#L36) | — | `Body input unknown` | `200` · `@HttpCode(200)` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `Via this.sharing.publicFile` |

### PaymentsModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/payments` | [`PaymentsController.list` · 31](../src/modules/payments/controllers/payments.controller.ts#L31) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.reads.list` |
| `GET /api/payments/lookups` | [`PaymentsController.lookups` · 37](../src/modules/payments/controllers/payments.controller.ts#L37) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(pp.view, pp.record, pp.allocate, pp.reports)` | `CurrentUser actor Actor` · `Query clientId string ('clientId')` | `200` · `Via this.reads.lookups` |
| `GET /api/payments/related/:kind/:entityId` | [`PaymentsController.related` · 43](../src/modules/payments/controllers/payments.controller.ts#L43) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Param kind string ('kind')` · `Param entityId string ('entityId')` | `200` · `Via this.reads.related` |
| `GET /api/payments/invoices/:invoiceId/summary` | [`PaymentsController.invoiceSummary` · 49](../src/modules/payments/controllers/payments.controller.ts#L49) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Param invoiceId string ('invoiceId')` | `200` · `Via this.reads.invoicePayments` |
| `POST /api/payments` | [`PaymentsController.create` · 55](../src/modules/payments/controllers/payments.controller.ts#L55) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.record)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.draftEdit.create` |
| `GET /api/payments/:id` | [`PaymentsController.detail` · 61](../src/modules/payments/controllers/payments.controller.ts#L61) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.reads.detail` |
| `PATCH /api/payments/:id` | [`PaymentsController.updateDraft` · 67](../src/modules/payments/controllers/payments.controller.ts#L67) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.record)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `Via this.draftEdit.update` |
| `POST /api/payments/:id/evidence` | [`PaymentsController.uploadEvidence` · 73](../src/modules/payments/controllers/payments.controller.ts#L73) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.record)` | `CurrentUser actor Actor` · `Param id string ('id')` · `UploadedFile file Upload` | `201` · `@UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload } }))` · `Via this.lifecycle.attachEvidence` |
| `GET /api/payments/:id/evidence/download` | [`PaymentsController.downloadEvidence` · 80](../src/modules/payments/controllers/payments.controller.ts#L80) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `@Header('Cache-Control', 'no-store, private')` · `Via this.lifecycle.downloadAttachment` |
| `POST /api/payments/:id/actions/:action` | [`PaymentsController.transition` · 87](../src/modules/payments/controllers/payments.controller.ts#L87) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(pp.record, pp.verify, pp.approve, pp.confirm)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param action string ('action')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.lifecycle.transition` |
| `POST /api/payments/:id/allocate` | [`PaymentsController.allocate` · 99](../src/modules/payments/controllers/payments.controller.ts#L99) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.allocate)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.allocations.allocate` |
| `POST /api/payments/:id/auto-allocate-oldest` | [`PaymentsController.autoAllocate` · 106](../src/modules/payments/controllers/payments.controller.ts#L106) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.allocate)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.allocations.autoAllocateOldest` |
| `POST /api/payments/:id/release` | [`PaymentsController.release` · 113](../src/modules/payments/controllers/payments.controller.ts#L113) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.allocate)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.allocations.release` |
| `GET /api/payments-ops/receipts/:id/preview` | [`PaymentsOpsController.previewReceipt` · 51](../src/modules/payments/controllers/payments-ops.controller.ts#L51) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Query template string ('template')` | `200` · `@Header('Cache-Control', 'no-store, private')` · `Via this.receipts.preview` |
| `POST /api/payments-ops/receipts/:id/render` | [`PaymentsOpsController.renderReceipt` · 54](../src/modules/payments/controllers/payments-ops.controller.ts#L54) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Param id string ('id')` | `201` · `Via this.receipts.render` |
| `GET /api/payments-ops/receipts/:id/download` | [`PaymentsOpsController.downloadReceipt` · 57](../src/modules/payments/controllers/payments-ops.controller.ts#L57) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `@Header('Cache-Control', 'no-store, private')` · `Via this.receipts.file` |
| `POST /api/payments-ops/receipts/:id/share` | [`PaymentsOpsController.shareReceipt` · 60](../src/modules/payments/controllers/payments-ops.controller.ts#L60) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.sharing.createShare` |
| `POST /api/payments-ops/receipts/:id/send-email` | [`PaymentsOpsController.sendReceiptEmail` · 63](../src/modules/payments/controllers/payments-ops.controller.ts#L63) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.sharing.sendEmail` |
| `POST /api/payments-ops/receipts/:id/whatsapp` | [`PaymentsOpsController.prepareReceiptWhatsapp` · 66](../src/modules/payments/controllers/payments-ops.controller.ts#L66) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.sharing.prepareWhatsApp` |
| `POST /api/payments-ops/receipt-shares/:shareId/revoke` | [`PaymentsOpsController.revokeShare` · 69](../src/modules/payments/controllers/payments-ops.controller.ts#L69) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Param shareId string ('shareId')` | `201` · `Via this.sharing.revokeShare` |
| `GET /api/payments-ops/refunds` | [`PaymentsOpsController.listRefunds` · 72](../src/modules/payments/controllers/payments-ops.controller.ts#L72) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(pp.view, pp.refund)` | `CurrentUser actor Actor` | `200` · `Via this.reads.listRefunds` |
| `POST /api/payments-ops/payments/:paymentId/refunds` | [`PaymentsOpsController.initiateRefund` · 75](../src/modules/payments/controllers/payments-ops.controller.ts#L75) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.refund)` | `CurrentUser actor Actor` · `Param paymentId string ('paymentId')` · `Body input unknown` | `201` · `Via this.refunds.initiate` |
| `POST /api/payments-ops/refunds/:id/decision/:action` | [`PaymentsOpsController.refundDecision` · 78](../src/modules/payments/controllers/payments-ops.controller.ts#L78) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.approve)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param action string ('action')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.refunds.decision` |
| `POST /api/payments-ops/refunds/:id/disburse` | [`PaymentsOpsController.disburseRefund` · 81](../src/modules/payments/controllers/payments-ops.controller.ts#L81) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.refund)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.refunds.confirmDisbursement` |
| `GET /api/payments-ops/reversals-disputes` | [`PaymentsOpsController.listReversalsAndDisputes` · 84](../src/modules/payments/controllers/payments-ops.controller.ts#L84) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(pp.view, pp.reverse)` | `CurrentUser actor Actor` | `200` · `Via this.reads.listReversalsAndDisputes` |
| `POST /api/payments-ops/payments/:paymentId/reversals` | [`PaymentsOpsController.initiateReversal` · 87](../src/modules/payments/controllers/payments-ops.controller.ts#L87) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reverse)` | `CurrentUser actor Actor` · `Param paymentId string ('paymentId')` · `Body input unknown` | `201` · `Via this.reversals.initiate` |
| `POST /api/payments-ops/reversals/:id/decision/:action` | [`PaymentsOpsController.reversalDecision` · 90](../src/modules/payments/controllers/payments-ops.controller.ts#L90) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.approve)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param action string ('action')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.reversals.decision` |
| `POST /api/payments-ops/reversals/:id/confirm` | [`PaymentsOpsController.confirmReversal` · 93](../src/modules/payments/controllers/payments-ops.controller.ts#L93) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reverse)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.reversals.confirm` |
| `POST /api/payments-ops/payments/:paymentId/disputes` | [`PaymentsOpsController.openDispute` · 96](../src/modules/payments/controllers/payments-ops.controller.ts#L96) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reverse)` | `CurrentUser actor Actor` · `Param paymentId string ('paymentId')` · `Body input unknown` | `201` · `Via this.reversals.openDispute` |
| `PATCH /api/payments-ops/disputes/:id` | [`PaymentsOpsController.updateDispute` · 99](../src/modules/payments/controllers/payments-ops.controller.ts#L99) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reverse)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `200` · `Via this.reversals.updateDispute` |
| `GET /api/payments-ops/periods` | [`PaymentsOpsController.listPeriods` · 102](../src/modules/payments/controllers/payments-ops.controller.ts#L102) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(pp.view, pp.periods)` | `CurrentUser actor Actor` | `200` · `Via this.periods.list` |
| `POST /api/payments-ops/periods/generate-fy` | [`PaymentsOpsController.generateFy` · 105](../src/modules/payments/controllers/payments-ops.controller.ts#L105) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.periods)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.periods.generateFiscalYear` |
| `POST /api/payments-ops/periods` | [`PaymentsOpsController.createPeriod` · 108](../src/modules/payments/controllers/payments-ops.controller.ts#L108) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.periods)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.periods.createCustom` |
| `POST /api/payments-ops/periods/:id/close` | [`PaymentsOpsController.closePeriod` · 111](../src/modules/payments/controllers/payments-ops.controller.ts#L111) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.periods)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.periods.close` |
| `POST /api/payments-ops/periods/:id/reopen` | [`PaymentsOpsController.reopenPeriod` · 114](../src/modules/payments/controllers/payments-ops.controller.ts#L114) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.periods)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.periods.reopen` |
| `GET /api/payments-ops/policy` | [`PaymentsOpsController.getPolicy` · 117](../src/modules/payments/controllers/payments-ops.controller.ts#L117) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(pp.view, pp.configure)` | `CurrentUser actor Actor` | `200` · `Via this.policy.get` |
| `PATCH /api/payments-ops/policy` | [`PaymentsOpsController.updatePolicy` · 120](../src/modules/payments/controllers/payments-ops.controller.ts#L120) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.configure)` | `CurrentUser actor Actor` · `Body input unknown` | `200` · `Via this.policy.update` |
| `GET /api/payments-ops/gateway/contract` | [`PaymentsOpsController.gatewayContract` · 123](../src/modules/payments/controllers/payments-ops.controller.ts#L123) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(pp.view, pp.record, pp.configure)` | `CurrentUser actor Actor` | `200` · `Via this.gateway.contract` |
| `GET /api/payments-ops/gateway/intents` | [`PaymentsOpsController.listGatewayIntents` · 126](../src/modules/payments/controllers/payments-ops.controller.ts#L126) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(pp.view, pp.record)` | `CurrentUser actor Actor` · `Query invoiceId string ('invoiceId')` | `200` · `Via this.gateway.listIntents` |
| `POST /api/payments-ops/gateway/demo-intent` | [`PaymentsOpsController.createDemoIntent` · 129](../src/modules/payments/controllers/payments-ops.controller.ts#L129) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.record)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.gateway.createDemoIntent` |
| `POST /api/payments-ops/gateway/intents/:id/revoke` | [`PaymentsOpsController.revokeDemoIntent` · 132](../src/modules/payments/controllers/payments-ops.controller.ts#L132) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.record)` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `@HttpCode(200)` · `Via this.gateway.revokeDemoIntent` |
| `GET /api/payments-ops/reconciliation/imports` | [`PaymentsOpsController.listReconImports` · 135](../src/modules/payments/controllers/payments-ops.controller.ts#L135) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reconcile)` | `CurrentUser actor Actor` | `200` · `Via this.recon.listImports` |
| `GET /api/payments-ops/reconciliation/lines` | [`PaymentsOpsController.listReconLines` · 138](../src/modules/payments/controllers/payments-ops.controller.ts#L138) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reconcile)` | `CurrentUser actor Actor` · `Query importId string ('importId')` | `200` · `Via this.recon.listLines` |
| `GET /api/payments-ops/reconciliation/suggestions` | [`PaymentsOpsController.reconSuggestions` · 141](../src/modules/payments/controllers/payments-ops.controller.ts#L141) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reconcile)` | `CurrentUser actor Actor` · `Query importId string ('importId')` | `200` · `Via this.recon.suggestMatches` |
| `POST /api/payments-ops/reconciliation/preview` | [`PaymentsOpsController.previewStatement` · 144](../src/modules/payments/controllers/payments-ops.controller.ts#L144) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reconcile)` | `CurrentUser actor Actor` · `Body bankAccountId string ('bankAccountId')` · `UploadedFile file Upload` | `201` · `@UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload } }))` · `Via this.recon.previewUpload` |
| `POST /api/payments-ops/reconciliation/import` | [`PaymentsOpsController.importStatement` · 150](../src/modules/payments/controllers/payments-ops.controller.ts#L150) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reconcile)` | `CurrentUser actor Actor` · `Body input unknown` · `UploadedFile file Upload` | `201` · `@UseInterceptors(FileInterceptor('file', { limits: { fileSize: maxCommercialUpload } }))` · `Via this.recon.importStatement` |
| `POST /api/payments-ops/reconciliation/match` | [`PaymentsOpsController.confirmMatches` · 156](../src/modules/payments/controllers/payments-ops.controller.ts#L156) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reconcile)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.recon.confirmMatches` |
| `POST /api/payments-ops/reconciliation/matches/:id/unmatch` | [`PaymentsOpsController.unmatch` · 159](../src/modules/payments/controllers/payments-ops.controller.ts#L159) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reconcile)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body input unknown` | `201` · `Via this.recon.unmatch` |
| `GET /api/payments-ops/stipends/eligible` | [`PaymentsOpsController.eligibleStipends` · 162](../src/modules/payments/controllers/payments-ops.controller.ts#L162) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.disburseStipend)` | `CurrentUser actor Actor` | `200` · `Via this.stipends.eligibleStipends` |
| `GET /api/payments-ops/stipends/disbursements` | [`PaymentsOpsController.listStipends` · 165](../src/modules/payments/controllers/payments-ops.controller.ts#L165) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.disburseStipend)` | `CurrentUser actor Actor` · `Query enrollmentId string ('enrollmentId')` | `200` · `Via this.stipends.list` |
| `POST /api/payments-ops/stipends/disbursements` | [`PaymentsOpsController.createStipendDisbursement` · 168](../src/modules/payments/controllers/payments-ops.controller.ts#L168) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.disburseStipend)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.stipends.create` |
| `POST /api/payments-ops/stipends/disbursements/:id/:action` | [`PaymentsOpsController.stipendAction` · 171](../src/modules/payments/controllers/payments-ops.controller.ts#L171) | `JwtAuthGuard, PermissionsGuard` · `@RequireAnyPermissions(pp.disburseStipend, pp.approve)` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param action string ('action')` · `Body input unknown` | `200` · `@HttpCode(200)` · `Via this.stipends.transition` |
| `GET /api/payments-ops/reports/outstanding` | [`PaymentsOpsController.outstanding` · 174](../src/modules/payments/controllers/payments-ops.controller.ts#L174) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reports)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.reports.outstandingAndAging` |
| `GET /api/payments-ops/reports/collections` | [`PaymentsOpsController.collections` · 177](../src/modules/payments/controllers/payments-ops.controller.ts#L177) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reports)` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.reports.collections` |
| `GET /api/payments-ops/reports/statement/:clientId` | [`PaymentsOpsController.statement` · 180](../src/modules/payments/controllers/payments-ops.controller.ts#L180) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.reports)` | `CurrentUser actor Actor` · `Param clientId string ('clientId')` · `Query query unknown` | `200` · `Via this.statements.clientStatement` |
| `GET /api/payments-ops/exports/:kind` | [`PaymentsOpsController.exportReport` · 183](../src/modules/payments/controllers/payments-ops.controller.ts#L183) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.export)` | `CurrentUser actor Actor` · `Param kind string ('kind')` · `Query format string ('format')` · `Query query unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `Via this.exportsSvc.exportReport` |
| `GET /api/payments-ops/reminders` | [`PaymentsOpsController.listReminders` · 186](../src/modules/payments/controllers/payments-ops.controller.ts#L186) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.view)` | `CurrentUser actor Actor` · `Query invoiceId string ('invoiceId')` | `200` · `Via this.reminders.list` |
| `POST /api/payments-ops/reminders` | [`PaymentsOpsController.prepareReminder` · 189](../src/modules/payments/controllers/payments-ops.controller.ts#L189) | `JwtAuthGuard, PermissionsGuard` · `@RequirePermissions(pp.remind)` | `CurrentUser actor Actor` · `Body input unknown` | `201` · `Via this.reminders.prepare` |
| `POST /api/public/documents/billing/receipt/view` | [`PublicPaymentsController.viewReceipt` · 20](../src/modules/payments/controllers/public-payments.controller.ts#L20) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.sharing.publicView` |
| `POST /api/public/documents/billing/receipt/pdf` | [`PublicPaymentsController.downloadReceipt` · 29](../src/modules/payments/controllers/public-payments.controller.ts#L29) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.sharing.publicDownload` |
| `POST /api/public/documents/billing/checkout/view` | [`PublicPaymentsController.viewCheckout` · 38](../src/modules/payments/controllers/public-payments.controller.ts#L38) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.gateway.publicView` |
| `POST /api/public/documents/billing/checkout/simulate` | [`PublicPaymentsController.simulateAttempt` · 47](../src/modules/payments/controllers/public-payments.controller.ts#L47) | — | `Body input unknown` | `200` · `@Header('Cache-Control', 'no-store, private')` · `@Header('Referrer-Policy', 'no-referrer')` · `@Header('X-Robots-Tag', 'noindex, nofollow, noarchive')` · `@HttpCode(200)` · `Via this.gateway.publicSimulateAttempt` |

### SupportModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/support/tickets` | [`SupportController.list` · 32](../src/modules/support/controllers/support.controller.ts#L32) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query q unknown` | `200` · `Via this.reads.list` |
| `POST /api/support/tickets` | [`SupportController.create` · 35](../src/modules/support/controllers/support.controller.ts#L35) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body CreateSupportTicketDto` · `Swagger application/json CreateSupportTicketDto` | `201` · `Via this.tickets.create` |
| `GET /api/support/settings` | [`SupportController.configuration` · 38](../src/modules/support/controllers/support.controller.ts#L38) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query mode string ('mode')` | `200` · `Via this.settings.catalogue` |
| `PATCH /api/support/settings/policy` | [`SupportController.policy` · 41](../src/modules/support/controllers/support.controller.ts#L41) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `200` · `Via this.settings.changePolicy` |
| `PATCH /api/support/settings/:kind/:key` | [`SupportController.master` · 44](../src/modules/support/controllers/support.controller.ts#L44) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param kind string ('kind')` · `Param key string ('key')` · `Body body unknown` | `200` · `Via this.settings.save` |
| `GET /api/support/destinations` | [`SupportController.destinations` · 49](../src/modules/support/controllers/support.controller.ts#L49) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query department string ('departmentId')` | `200` · `Via this.reads.destinations` |
| `GET /api/support/clients` | [`SupportController.clients` · 54](../src/modules/support/controllers/support.controller.ts#L54) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query id string ('clientId')` · `Query search string ('search')` | `200` · `Via this.reads.clientsForSupport` |
| `GET /api/support/dashboard` | [`SupportController.dashboard` · 59](../src/modules/support/controllers/support.controller.ts#L59) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query q unknown` | `200` · `Via this.reads.dashboard` |
| `GET /api/support/reports` | [`SupportController.reports` · 62](../src/modules/support/controllers/support.controller.ts#L62) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query q unknown` | `200` · `Via this.reads.list` |
| `GET /api/support/reports/export` | [`SupportController.export` · 65](../src/modules/support/controllers/support.controller.ts#L65) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query q unknown` | `200` · `Via this.reads.export` |
| `POST /api/support/submission-links` | [`SupportController.issueSubmission` · 68](../src/modules/support/controllers/support.controller.ts#L68) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `201` · `Via this.links.issue` |
| `PATCH /api/support/links/:id/revoke` | [`SupportController.revoke` · 71](../src/modules/support/controllers/support.controller.ts#L71) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.links.revoke` |
| `GET /api/support/tickets/:id` | [`SupportController.detail` · 74](../src/modules/support/controllers/support.controller.ts#L74) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.reads.detail` |
| `PATCH /api/support/tickets/:id/assignment` | [`SupportController.assign` · 77](../src/modules/support/controllers/support.controller.ts#L77) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body SupportAssignDto` · `Swagger application/json SupportAssignDto` | `200` · `Via this.tickets.assign` |
| `PATCH /api/support/tickets/:id/status` | [`SupportController.transition` · 82](../src/modules/support/controllers/support.controller.ts#L82) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body SupportTransitionDto` · `Swagger application/json SupportTransitionDto` | `200` · `Via this.tickets.changeStatus` |
| `GET /api/support/tickets/:id/history` | [`SupportController.history` · 87](../src/modules/support/controllers/support.controller.ts#L87) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Query page string ('page')` | `200` · `Via this.reads.events` |
| `GET /api/support/tickets/:id/messages` | [`SupportController.messages` · 92](../src/modules/support/controllers/support.controller.ts#L92) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Query page string ('page')` | `200` · `Via this.conversation.history` |
| `POST /api/support/tickets/:id/replies` | [`SupportController.reply` · 97](../src/modules/support/controllers/support.controller.ts#L97) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body SupportReplyDto` · `Swagger application/json SupportReplyDto` | `201` · `Via this.conversation.write` |
| `POST /api/support/tickets/:id/notes` | [`SupportController.note` · 102](../src/modules/support/controllers/support.controller.ts#L102) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body SupportReplyDto` · `Swagger application/json SupportReplyDto` | `201` · `Via this.conversation.write` |
| `POST /api/support/tickets/:id/messages/:messageId/attachments` | [`SupportController.upload` · 107](../src/modules/support/controllers/support.controller.ts#L107) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param ticketId string ('id')` · `Param messageId string ('messageId')` · `UploadedFile file Upload` | `201` · `@UseInterceptors(FileInterceptor('file', fileOptions))` · `Via this.files.upload` |
| `GET /api/support/tickets/:id/attachments/:attachmentId` | [`SupportController.download` · 113](../src/modules/support/controllers/support.controller.ts#L113) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param ticketId string ('id')` · `Param id string ('attachmentId')` | `200` · `Via this.files.download` |
| `GET /api/support/tickets/:id/links` | [`SupportController.trackingLinks` · 118](../src/modules/support/controllers/support.controller.ts#L118) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.links.list` |
| `POST /api/support/tickets/:id/links` | [`SupportController.issueTracking` · 121](../src/modules/support/controllers/support.controller.ts#L121) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `201` · `Via this.links.issue` |
| `GET /api/support/tickets/:id/references` | [`SupportController.listReferences` · 126](../src/modules/support/controllers/support.controller.ts#L126) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.references.list` |
| `POST /api/support/tickets/:id/references` | [`SupportController.addReference` · 129](../src/modules/support/controllers/support.controller.ts#L129) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `201` · `Via this.references.add` |
| `GET /api/support/tickets/:id/work` | [`SupportController.linkedWork` · 134](../src/modules/support/controllers/support.controller.ts#L134) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.work.list` |
| `POST /api/support/tickets/:id/tasks/link` | [`SupportController.linkTask` · 137](../src/modules/support/controllers/support.controller.ts#L137) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body taskId string ('taskId')` | `201` · `Via this.work.link` |
| `POST /api/support/tickets/:id/tasks` | [`SupportController.createTask` · 142](../src/modules/support/controllers/support.controller.ts#L142) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `201` · `Via this.work.create` |
| `GET /api/public/support/submission` | [`PublicSupportController.submission` · 155](../src/modules/support/controllers/support.controller.ts#L155) | — | `Headers header string ('authorization')` | `200` · `Via this.links.submissionOptions` |
| `POST /api/public/support/submission` | [`PublicSupportController.submit` · 158](../src/modules/support/controllers/support.controller.ts#L158) | — | `Headers header string &#124; undefined ('authorization')` · `Body body SupportSubmissionDto` · `Swagger application/json SupportSubmissionDto` | `201` · `Via this.links.submit` |
| `GET /api/public/support/tracking` | [`PublicSupportController.track` · 164](../src/modules/support/controllers/support.controller.ts#L164) | — | `Headers header string &#124; undefined ('authorization')` · `Query page string ('page')` | `200` · `Via this.links.track` |
| `POST /api/public/support/tracking/replies` | [`PublicSupportController.reply` · 169](../src/modules/support/controllers/support.controller.ts#L169) | — | `Headers header string &#124; undefined ('authorization')` · `Body body SupportReplyDto` · `Swagger application/json SupportReplyDto` | `201` · `Via this.links.reply` |
| `POST /api/public/support/tracking/status` | [`PublicSupportController.status` · 174](../src/modules/support/controllers/support.controller.ts#L174) | — | `Headers header string &#124; undefined ('authorization')` · `Body body SupportTransitionDto` · `Swagger application/json SupportTransitionDto` | `200` · `@HttpCode(200)` · `Via this.links.transition` |
| `POST /api/public/support/tracking/messages/:id/attachments` | [`PublicSupportController.upload` · 179](../src/modules/support/controllers/support.controller.ts#L179) | — | `Headers authorization string &#124; undefined ('authorization')` · `Param id string ('id')` · `UploadedFile file Upload` | `201` · `@UseInterceptors(FileInterceptor('file', fileOptions))` · `Via this.files.upload` |
| `GET /api/public/support/tracking/attachments/:id` | [`PublicSupportController.download` · 185](../src/modules/support/controllers/support.controller.ts#L185) | — | `Headers authorization string &#124; undefined ('authorization')` · `Param id string ('id')` | `200` · `Via this.files.download` |

### NotificationsModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/notifications` | [`NotificationsController.list` · 17](../src/modules/notifications/controllers/notifications.controller.ts#L17) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.inbox.list` |
| `GET /api/notifications/count` | [`NotificationsController.count` · 20](../src/modules/notifications/controllers/notifications.controller.ts#L20) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.inbox.count` |
| `PATCH /api/notifications/read-all` | [`NotificationsController.readAll` · 23](../src/modules/notifications/controllers/notifications.controller.ts#L23) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.inbox.readAll` |
| `GET /api/notifications/preferences` | [`NotificationsController.preferences` · 26](../src/modules/notifications/controllers/notifications.controller.ts#L26) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.config.preferences` |
| `PATCH /api/notifications/preferences` | [`NotificationsController.preference` · 29](../src/modules/notifications/controllers/notifications.controller.ts#L29) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `200` · `Via this.config.savePreference` |
| `GET /api/notifications/:id/open` | [`NotificationsController.open` · 32](../src/modules/notifications/controllers/notifications.controller.ts#L32) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` | `200` · `Via this.inbox.change` |
| `PATCH /api/notifications/:id/:action` | [`NotificationsController.state` · 35](../src/modules/notifications/controllers/notifications.controller.ts#L35) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Param action string ('action')` | `200` · `Via this.inbox.change` |
| `GET /api/notification-admin/overview` | [`NotificationAdminController.overview` · 48](../src/modules/notifications/controllers/notifications.controller.ts#L48) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.config.overview` |
| `GET /api/notification-admin/metadata` | [`NotificationAdminController.metadata` · 51](../src/modules/notifications/controllers/notifications.controller.ts#L51) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.config.metadata` |
| `GET /api/notification-admin/rules` | [`NotificationAdminController.rules` · 54](../src/modules/notifications/controllers/notifications.controller.ts#L54) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.config.rules` |
| `PATCH /api/notification-admin/rules/:id` | [`NotificationAdminController.rule` · 57](../src/modules/notifications/controllers/notifications.controller.ts#L57) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `200` · `Via this.config.saveRule` |
| `GET /api/notification-admin/templates` | [`NotificationAdminController.templates` · 60](../src/modules/notifications/controllers/notifications.controller.ts#L60) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.config.templates` |
| `PATCH /api/notification-admin/templates/:id` | [`NotificationAdminController.template` · 63](../src/modules/notifications/controllers/notifications.controller.ts#L63) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `200` · `Via this.config.saveTemplate` |
| `POST /api/notification-admin/templates/preview` | [`NotificationAdminController.preview` · 66](../src/modules/notifications/controllers/notifications.controller.ts#L66) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `201` · `Via this.config.preview` |
| `GET /api/notification-admin/reminders` | [`NotificationAdminController.reminders` · 69](../src/modules/notifications/controllers/notifications.controller.ts#L69) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.config.reminderRules` |
| `PATCH /api/notification-admin/reminders/:id` | [`NotificationAdminController.reminder` · 72](../src/modules/notifications/controllers/notifications.controller.ts#L72) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `200` · `Via this.config.saveReminder` |
| `GET /api/notification-admin/channels` | [`NotificationAdminController.channels` · 75](../src/modules/notifications/controllers/notifications.controller.ts#L75) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.config.policies` |
| `PATCH /api/notification-admin/channels` | [`NotificationAdminController.channel` · 78](../src/modules/notifications/controllers/notifications.controller.ts#L78) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `200` · `Via this.config.changePolicy` |
| `GET /api/notification-admin/retention` | [`NotificationAdminController.retentionPolicy` · 81](../src/modules/notifications/controllers/notifications.controller.ts#L81) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.config.policies` |
| `PATCH /api/notification-admin/retention` | [`NotificationAdminController.retentionSettings` · 84](../src/modules/notifications/controllers/notifications.controller.ts#L84) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `200` · `Via this.config.changePolicy` |
| `GET /api/notification-admin/retention/preview` | [`NotificationAdminController.previewCleanup` · 87](../src/modules/notifications/controllers/notifications.controller.ts#L87) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `Via this.retention.preview` |
| `GET /api/notification-admin/history` | [`NotificationAdminController.history` · 90](../src/modules/notifications/controllers/notifications.controller.ts#L90) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Query query unknown` | `200` · `Via this.delivery.list` |
| `POST /api/notification-admin/history/:id/retry` | [`NotificationAdminController.retry` · 93](../src/modules/notifications/controllers/notifications.controller.ts#L93) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param id string ('id')` · `Body body unknown` | `201` · `Via this.delivery.retry` |

### InsightsModule

| Operation | Declaring handler | Declared guard and permission metadata | Input bindings | Response and transport |
|---|---|---|---|---|
| `GET /api/insights` | [`InsightsController.overview` · 18](../src/modules/insights/controllers/insights.controller.ts#L18) | `JwtAuthGuard` | `CurrentUser actor Actor` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.layouts.overview` |
| `GET /api/insights/dashboard/:section` | [`InsightsController.section` · 22](../src/modules/insights/controllers/insights.controller.ts#L22) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param section string ('section')` · `Query input unknown` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.dashboard.section` |
| `GET /api/insights/dashboard/:section/filters` | [`InsightsController.dashboardOptions` · 28](../src/modules/insights/controllers/insights.controller.ts#L28) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param section string ('section')` · `Query input unknown` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.dashboard.lookups` |
| `PUT /api/insights/preferences` | [`InsightsController.preferences` · 34](../src/modules/insights/controllers/insights.controller.ts#L34) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.layouts.preferences` |
| `POST /api/insights/preferences/reset` | [`InsightsController.resetPreferences` · 38](../src/modules/insights/controllers/insights.controller.ts#L38) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Body body unknown` | `201` · `@Header('Cache-Control', 'private, no-store')` · `Via this.layouts.preferences` |
| `GET /api/insights/layouts/targets/:type` | [`InsightsController.targets` · 42](../src/modules/insights/controllers/insights.controller.ts#L42) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param type TargetType ('type')` · `Query query unknown` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.layouts.targets` |
| `GET /api/insights/layouts/:type/:id` | [`InsightsController.configuration` · 48](../src/modules/insights/controllers/insights.controller.ts#L48) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param type TargetType ('type')` · `Param id string ('id')` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.layouts.configuration` |
| `PUT /api/insights/layouts/:type/:id` | [`InsightsController.save` · 54](../src/modules/insights/controllers/insights.controller.ts#L54) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param type TargetType ('type')` · `Param id string ('id')` · `Body body unknown` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.layouts.save` |
| `POST /api/insights/layouts/:type/:id/reset` | [`InsightsController.reset` · 60](../src/modules/insights/controllers/insights.controller.ts#L60) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param type TargetType ('type')` · `Param id string ('id')` · `Body body unknown` | `201` · `@Header('Cache-Control', 'private, no-store')` · `Via this.layouts.save` |
| `POST /api/insights/layouts/preview/:employee` | [`InsightsController.preview` · 66](../src/modules/insights/controllers/insights.controller.ts#L66) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param employee string ('employee')` · `Body body unknown` | `201` · `@Header('Cache-Control', 'private, no-store')` · `Via this.layouts.preview` |
| `GET /api/insights/reports/:key` | [`InsightsController.read` · 72](../src/modules/insights/controllers/insights.controller.ts#L72) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param key string ('key')` · `Query input unknown` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.reports.read` |
| `GET /api/insights/reports/:key/filters/:filter` | [`InsightsController.reportOptions` · 78](../src/modules/insights/controllers/insights.controller.ts#L78) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param key string ('key')` · `Param filter string ('filter')` · `Query query unknown` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.reports.options` |
| `GET /api/insights/reports/:key/export/:format` | [`InsightsController.export` · 84](../src/modules/insights/controllers/insights.controller.ts#L84) | `JwtAuthGuard` | `CurrentUser actor Actor` · `Param key string ('key')` · `Param format ExportFormat ('format')` · `Query input unknown` | `200` · `@Header('Cache-Control', 'private, no-store')` · `Via this.reports.read` |

### Transport paths and compatibility notes

- `/api/docs` and `/api/docs-json` are Swagger integration paths configured by bootstrap. Swagger also supplies YAML and UI assets according to the installed adapter behavior.
- Release QA must compare actual HTTP statuses and error envelopes, explicitly exercise route-order and wildcard intersections, and assert existing response fields for clients that consume inferred shapes. Preserve signed, negotiated and streamed responses with their content types and headers.

## Appendix E — Controller return type inventory

The compiler-derived return values below complement Appendix D. The transport interceptor can wrap these values, add the standard message and replace an undefined payload with null. Existing envelopes are passed through. Binary, opaque capability and manually handled responses use their handler contracts. Inferred types describe the implementation surface; they should be checked against actual HTTP fixtures before a provider or DTO move. The top-level field summary is used when a fully expanded type exceeds 320 characters.

| Handler | Compiler return type or top-level fields |
|---|---|
| [`AppController.getHello`](../src/app.controller.ts#L8) | `string` |
| [`HealthController.checkHealth`](../src/health/health.controller.ts#L5) | `{ success: boolean; message: string; timestamp: string; }` |
| [`AuthController.bootstrapSuperAdmin`](../src/modules/auth/controllers/auth.controller.ts#L34) | `{ success: boolean; message: string; data: { userCode: string; email: string; }; }` |
| [`AuthController.sendOtp`](../src/modules/auth/controllers/auth.controller.ts#L68) | `{ success: boolean; message: string; }` |
| [`AuthController.verifyOtp`](../src/modules/auth/controllers/auth.controller.ts#L96) | `{ success: boolean; message: string; data: AuthResponseData; }` |
| [`AuthController.refresh`](../src/modules/auth/controllers/auth.controller.ts#L125) | `{ success: boolean; message: string; data: { accessToken: string; refreshToken: string; }; }` |
| [`AuthController.logout`](../src/modules/auth/controllers/auth.controller.ts#L153) | `{ success: boolean; message: string; }` |
| [`AuthController.logoutAll`](../src/modules/auth/controllers/auth.controller.ts#L182) | `{ success: boolean; message: string; }` |
| [`AuthController.getMe`](../src/modules/auth/controllers/auth.controller.ts#L206) | `{ success: boolean; message: string; data: { id: string; userCode: string; name: string; email… }` |
| [`PermissionsController.create`](../src/modules/permissions/controllers/permissions.controller.ts#L37) | `{ success: boolean; message: string; data: { id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; code: string; description: string &#124; null; module: string; action: string; }; }` |
| [`PermissionsController.findAll`](../src/modules/permissions/controllers/permissions.controller.ts#L58) | `{ success: boolean; message: string; data: { items: { id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; code: string; description: string &#124; null; module: string; action: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }; }` |
| [`PermissionsController.findGroupedByModule`](../src/modules/permissions/controllers/permissions.controller.ts#L74) | `{ success: boolean; message: string; data: Record<string, { id: string; code: string; name: string; action: string; }[]>; }` |
| [`PermissionsController.findOne`](../src/modules/permissions/controllers/permissions.controller.ts#L93) | `{ success: boolean; message: string; data: { roles: ({ role: { id: string; name: string; code:… }` |
| [`PermissionsController.update`](../src/modules/permissions/controllers/permissions.controller.ts#L107) | `{ success: boolean; message: string; data: { id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; code: string; description: string &#124; null; module: string; action: string; }; }` |
| [`PermissionsController.remove`](../src/modules/permissions/controllers/permissions.controller.ts#L125) | `{ success: boolean; message: string; }` |
| [`RolesController.create`](../src/modules/roles/controllers/roles.controller.ts#L40) | `{ success: boolean; message: string; data: { _count: { users: number; }; permissions: ({ permi… }` |
| [`RolesController.findAll`](../src/modules/roles/controllers/roles.controller.ts#L62) | `{ success: boolean; message: string; data: { items: ({ _count: { users: number; permissions: n… }` |
| [`RolesController.findOne`](../src/modules/roles/controllers/roles.controller.ts#L78) | `{ success: boolean; message: string; data: { _count: { users: number; }; permissions: ({ permi… }` |
| [`RolesController.update`](../src/modules/roles/controllers/roles.controller.ts#L92) | `{ success: boolean; message: string; data: { id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; isSystem: boolean; }; }` |
| [`RolesController.remove`](../src/modules/roles/controllers/roles.controller.ts#L111) | `{ success: boolean; message: string; }` |
| [`RolesController.restore`](../src/modules/roles/controllers/roles.controller.ts#L130) | `{ success: boolean; message: string; data: { id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; isSystem: boolean; }; }` |
| [`RolesController.getPermissions`](../src/modules/roles/controllers/roles.controller.ts#L152) | `{ success: boolean; message: string; data: { permissionId: string; code: string; name: string; module: string; action: string; dataScope: DataScope; assignedAt: Date; }[]; }` |
| [`RolesController.replacePermissions`](../src/modules/roles/controllers/roles.controller.ts#L165) | `{ success: boolean; message: string; data: { _count: { users: number; }; permissions: ({ permi… }` |
| [`RolesController.addPermission`](../src/modules/roles/controllers/roles.controller.ts#L191) | `{ success: boolean; message: string; data: { permissionId: string; code: string; name: string; module: string; action: string; dataScope: DataScope; assignedAt: Date; }[]; }` |
| [`RolesController.removePermission`](../src/modules/roles/controllers/roles.controller.ts#L215) | `{ success: boolean; message: string; }` |
| [`UserAccountsRoutes.create`](../src/modules/users/users-routes-accounts.ts#L12) | `{ success: boolean; message: string; data: { id: string; userCode: string; name: string; email… }` |
| [`UserAccountsRoutes.findAll`](../src/modules/users/users-routes-accounts.ts#L55) | `{ success: boolean; message: string; data: { items: { id: string; userCode: string; name: stri… }` |
| [`UserAccountsRoutes.getMe`](../src/modules/users/users-routes-accounts.ts#L91) | `{ success: boolean; message: string; data: { id: string; userCode: string; name: string; email… }` |
| [`UserAccountsRoutes.updateMe`](../src/modules/users/users-routes-accounts.ts#L115) | `{ success: boolean; message: string; data: { id: string; userCode: string; name: string; email… }` |
| [`UserAccountsRoutes.findOne`](../src/modules/users/users-routes-accounts.ts#L143) | `{ success: boolean; message: string; data: { id: string; userCode: string; name: string; email… }` |
| [`UserAccountsRoutes.update`](../src/modules/users/users-routes-accounts.ts#L180) | `{ success: boolean; message: string; data: { id: string; userCode: string; name: string; email… }` |
| [`UserAccountsRoutes.updateStatus`](../src/modules/users/users-routes-accounts.ts#L230) | `{ success: boolean; message: string; data: { id: string; userCode: string; name: string; email… }` |
| [`UserLifecycleRoutes.remove`](../src/modules/users/users-routes-lifecycle.ts#L10) | `{ success: boolean; message: string; }` |
| [`UserLifecycleRoutes.restoreByIdentifier`](../src/modules/users/users-routes-lifecycle.ts#L51) | `{ success: boolean; message: string; data: { id: string; userCode: string; name: string; email… }` |
| [`UserLifecycleRoutes.restore`](../src/modules/users/users-routes-lifecycle.ts#L95) | `{ success: boolean; message: string; data: { id: string; userCode: string; name: string; email… }` |
| [`UserLifecycleRoutes.replaceRoles`](../src/modules/users/users-routes-lifecycle.ts#L155) | `{ success: boolean; message: string; data: { userId: string; roles: { id: string; code: string; name: string; }[]; }; }` |
| [`UserLifecycleRoutes.addRoles`](../src/modules/users/users-routes-lifecycle.ts#L199) | `{ success: boolean; message: string; data: { userId: string; roles: { id: string; name: string; code: string; }[]; }; }` |
| [`UserLifecycleRoutes.removeRole`](../src/modules/users/users-routes-lifecycle.ts#L244) | `{ success: boolean; message: string; }` |
| [`UserAssignmentsRoutes.replaceDepartments`](../src/modules/users/users-routes-assignments.ts#L10) | `{ success: boolean; message: string; data: { userId: string; departments: { id: string; code: string; name: string; isPrimary: boolean; }[]; }; }` |
| [`UserAssignmentsRoutes.replacePermissions`](../src/modules/users/users-routes-assignments.ts#L55) | `{ success: boolean; message: string; data: { userId: string; permissions: { permissionId: string; code: string; effect: PermissionEffect; dataScope: DataScope &#124; null; reason: string &#124; null; }[]; }; }` |
| [`UserAssignmentsRoutes.getEffectivePermissions`](../src/modules/users/users-routes-assignments.ts#L99) | `{ success: boolean; message: string; data: { userId: string; userCode: string; roles: string[]… }` |
| [`AttendanceShiftsController.createShift`](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L47) | `{ breakPolicy: BreakPolicyDto; id: string; name: string; createdAt: Date; updatedAt: Date; code: string; startTime: string; endTime: string; isOvernight: boolean; gracePeriodMinutes: number; halfDayThresholdMinutes: number; fullDayThresholdMinutes: number; overtimeThresholdMinutes: number; allowMultipleSessions: boolean; autoCloseGraceMinutes: number; breakPolicySnapshot: string }` |
| [`AttendanceShiftsController.listShifts`](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L64) | `{ items: any[]; total: number; page: number; limit: number; totalPages: number; }` |
| [`AttendanceShiftsController.getMyAssignments`](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L75) | `any[]` |
| [`AttendanceShiftsController.getEffectiveShift`](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L90) | `any` |
| [`AttendanceShiftsController.getEmployeeAssignments`](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L119) | `any[]` |
| [`AttendanceShiftsController.assignShift`](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L140) | `any` |
| [`AttendanceShiftsController.updateAssignment`](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L161) | `any` |
| [`AttendanceShiftsController.deleteAssignment`](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L184) | `{ success: boolean; message: string; }` |
| [`AttendanceShiftsController.getShiftById`](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L206) | `any` |
| [`AttendanceShiftsController.updateShift`](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L219) | `{ breakPolicy: BreakPolicyDto &#124; null; id: string; name: string; createdAt: Date; updatedAt: Date; code: string; startTime: string; endTime: string; isOvernight: boolean; gracePeriodMinutes: number; halfDayThresholdMinutes: number; fullDayThresholdMinutes: number; overtimeThresholdMinutes: number; allowMultipleSessions: boolean; autoCloseGraceMinutes: number; breakPolicySnapshot: string }` |
| [`AttendanceShiftsController.deleteShift`](../src/modules/attendance/controllers/attendance-shifts.controller.ts#L236) | `{ success: boolean; message: string; }` |
| [`AttendanceController.checkIn`](../src/modules/attendance/controllers/attendance.controller.ts#L36) | `{ session: { id: string; status: AttendanceSessionStatus; crea…; record: { id: string; attendanceDate: string; status: Atten… }` |
| [`AttendanceController.checkOut`](../src/modules/attendance/controllers/attendance.controller.ts#L50) | `{ session: { id: string; status: AttendanceSessionStatus; crea…; record: { id: string; grossWorkingDurationSeconds: number; … }` |
| [`AttendanceController.startBreak`](../src/modules/attendance/controllers/attendance.controller.ts#L64) | `{ id: string; createdAt: Date; updatedAt: Date; userId: string; attendanceRecordId: string; isSystemClosed: boolean; systemClosureReason: string &#124; null; breakTypeId: string; startedAt: Date; endedAt: Date &#124; null; paidDurationSeconds: number; unpaidDurationSeconds: number; rawEndedAt: Date &#124; null; activeBreakUserId: string &#124; null }` |
| [`AttendanceController.endBreak`](../src/modules/attendance/controllers/attendance.controller.ts#L78) | `{ break: { paidDurationSeconds: number; unpaidDurationSecond…; record: { id: string; paidBreakDurationSeconds: number; unp… }` |
| [`AttendanceController.getToday`](../src/modules/attendance/controllers/attendance.controller.ts#L92) | `{ date: string; dateFormatted: string; dateDisplay: string; hasActiveSession: boolean; activeSession: { checkInTimeFormatted: string &#124; null; id: string; …; hasActiveBreak: boolean; activeBreak: { startTimeFormatted: string &#124; null; id: string; cr…; record: { id: any; attendanceDate: string; date: string; wo…; effectiveShift: { id: any; code: any; name: any; startTime: any; en… }` |
| [`AttendanceController.getHistory`](../src/modules/attendance/controllers/attendance.controller.ts#L104) | `{ items: { id: any; userId: any; employeeId: any; employeeNa…; total: number; page: number; limit: number; totalPages: number }` |
| [`AttendanceController.recalculate`](../src/modules/attendance/controllers/attendance.controller.ts#L124) | `{ updated: boolean; record: AttendanceRecord; result: CalculationResult; }` |
| [`AttendanceOvertimeController.createRequest`](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L38) | `any` |
| [`AttendanceOvertimeController.getMyRequests`](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L60) | `{ items: any[]; total: number; page: number; limit: number; totalPages: number; }` |
| [`AttendanceOvertimeController.getScopedRequests`](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L75) | `{ items: any[]; total: number; page: number; limit: number; totalPages: number; }` |
| [`AttendanceOvertimeController.approveRequest`](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L95) | `any` |
| [`AttendanceOvertimeController.rejectRequest`](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L121) | `any` |
| [`AttendanceOvertimeController.cancelRequest`](../src/modules/attendance/controllers/attendance-overtime.controller.ts#L147) | `any` |
| [`AttendanceWfhController.createRequest`](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L35) | `any` |
| [`AttendanceWfhController.getMyRequests`](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L52) | `{ items: any[]; total: number; page: number; limit: number; totalPages: number; }` |
| [`AttendanceWfhController.getScopedRequests`](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L67) | `{ items: any[]; total: number; page: number; limit: number; totalPages: number; }` |
| [`AttendanceWfhController.approveRequest`](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L87) | `any` |
| [`AttendanceWfhController.rejectRequest`](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L104) | `any` |
| [`AttendanceWfhController.cancelRequest`](../src/modules/attendance/controllers/attendance-wfh.controller.ts#L125) | `any` |
| [`AttendanceCorrectionController.createRequest`](../src/modules/attendance/controllers/attendance-correction.controller.ts#L39) | `any` |
| [`AttendanceCorrectionController.getMyRequests`](../src/modules/attendance/controllers/attendance-correction.controller.ts#L56) | `{ items: any[]; total: number; page: number; limit: number; totalPages: number; }` |
| [`AttendanceCorrectionController.getScopedRequests`](../src/modules/attendance/controllers/attendance-correction.controller.ts#L71) | `{ items: any[]; total: number; page: number; limit: number; totalPages: number; }` |
| [`AttendanceCorrectionController.getRequestById`](../src/modules/attendance/controllers/attendance-correction.controller.ts#L91) | `any` |
| [`AttendanceCorrectionController.cancelRequest`](../src/modules/attendance/controllers/attendance-correction.controller.ts#L111) | `any` |
| [`AttendanceCorrectionController.approveRequest`](../src/modules/attendance/controllers/attendance-correction.controller.ts#L129) | `any` |
| [`AttendanceCorrectionController.rejectRequest`](../src/modules/attendance/controllers/attendance-correction.controller.ts#L155) | `any` |
| [`AttendanceReconciliationController.triggerReconciliation`](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L38) | `{ id: string; status: ReconciliationRunStatus; notes: string &#124; null; departmentId: string &#124; null; startedAt: Date; targetDate: Date; totalRecordsProcessed: number; totalReconciled: number; totalQuarantined: number; totalErrors: number; triggeredByUserId: string &#124; null; completedAt: Date &#124; null; errorDetails: JsonValue }` |
| [`AttendanceReconciliationController.listRuns`](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L69) | `{ items: ({ triggeredBy: { id: string; userCode: string; nam…; total: number; page: number; limit: number; totalPages: number }` |
| [`AttendanceReconciliationController.getRunDetails`](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L89) | `{ anomalies: ({ resolvedBy: { id: string; userCode: string; name…; triggeredBy: { id: string; userCode: string; name: string; email…; records: { user: { id: string; userCode: string; name: strin…; id: string; status: ReconciliationRunStatus; notes: string &#124; null; departmentId: string &#124; null; startedAt: Date; targetDate: Date; totalRecordsProcessed: number; totalReconciled: number; totalQuarantined: number; totalErrors: number; triggeredByUserId: string &#124; null; completedAt: Date &#124; null; errorDetails: JsonValue }` |
| [`AttendanceReconciliationController.getReconciliationStatus`](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L110) | `{ userId: string; date: string; isReconciled: boolean; status: null; record: null; recordId?: undefined; reconciledAt?: undefined; hasIntegrityAnomaly?: undefined; anomalyType?: undefined; anomalyDetails?: undefined; anomalyDetectedAt?: undefined; anomalyResolvedAt?: undefined; anomalyResolvedBy?: undefined; reconciliationRunId?: undefined; anomalies?: undefined } &#124; { userId: string; date: string; recordId: string; isReconciled: boolean; reconciledAt: Date &#124; null; status: AttendanceStatus; hasIntegrityAnomaly: boolean; anomalyType: string &#124; null; anomalyDetails: string &#124; null; anomalyDetectedAt: Date &#124; null; anomalyResolvedAt: Date &#124; null; anomalyResolvedBy: { id: string; userCode: string; name: string; email…; reconciliationRunId: string &#124; null; anomalies: ({ resolvedBy: { id: string; userCode: string; name…; record?: undefined }` |
| [`AttendanceReconciliationController.listAnomalies`](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L131) | `{ items: ({ user: { id: string; userCode: string; name: stri…; total: number; page: number; limit: number; totalPages: number }` |
| [`AttendanceReconciliationController.getAnomalyDetails`](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L151) | `{ user: { id: string; userCode: string; name: string; email…; sessions: { id: string; status: AttendanceSessionStatus; crea…; shiftDefinition: { id: string; name: string; createdAt: Date; update…; reconciliationRun: { id: string; status: ReconciliationRunStatus; note…; anomalyResolvedBy: { id: string; userCode: string; name: string; email…; breaks: { id: string; createdAt: Date; updatedAt: Date; use…; corrections: { id: string; status: AttendanceCorrectionStatus; c…; anomalies: ({ resolvedBy: { id: string; userCode: string; name…; id: string; status: AttendanceStatus; createdAt: Date; updatedAt: Date; userId: string; breakPolicySnapshot: string; shiftDefinitionId: string; shiftAssignmentId: string &#124; null; attendanceDate: Date; shiftStartTimeSnapshot: Date ; 22 more fields }` |
| [`AttendanceReconciliationController.resolveAnomaly`](../src/modules/attendance/controllers/attendance-reconciliation.controller.ts#L175) | `{ anomalyResolvedBy: { id: string; userCode: string; name: string; email…; anomalies: ({ resolvedBy: { id: string; userCode: string; name…; id: string; status: AttendanceStatus; createdAt: Date; updatedAt: Date; userId: string; breakPolicySnapshot: string; shiftDefinitionId: string; shiftAssignmentId: string &#124; null; attendanceDate: Date; shiftStartTimeSnapshot: Date; shiftEndTimeSnapshot: Date; isOvernightSnapshot: boolean; halfDayThresholdSecondsSnapshot: number; fullDayThresholdSecondsSnapshot: number; overtimeThresholdSecondsSnapshot: number; allowMultipleSessionsSnapshot: boolean ; 16 more fields }` |
| [`TasksController.createTask`](../src/modules/tasks/tasks.controller.ts#L79) | `{ department: { id: string; name: string; code: string; }; createdByUser: { id: string; userCode: string; name: string; email…; assignee: { id: string; userCode: string; name: string; email…; assignedByUser: { id: string; userCode: string; name: string; email…; tagMappings: ({ tag: { id: string; name: string; createdAt: Date…; id: string; status: TaskStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string; assignedAt: Date &#124; null; departmentId: string; startTime: string &#124; null; endTime: string &#124; null; startDate: Date; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null ; 18 more fields }` |
| [`TasksController.findTasks`](../src/modules/tasks/tasks.controller.ts#L96) | `{ success: boolean; message: string; data: ({ department: { id: string; name: string; code: st…; meta: { total: number; page: number; limit: number; total… }` |
| [`TasksController.findMyTasks`](../src/modules/tasks/tasks.controller.ts#L112) | `{ success: boolean; message: string; data: ({ department: { id: string; name: string; code: st…; meta: { total: number; page: number; limit: number; total… }` |
| [`TasksController.listTags`](../src/modules/tasks/tasks.controller.ts#L127) | `({ _count: { tasks: number; }; } & { id: string; name: string; createdAt: Date; color: string &#124; null; })[]` |
| [`TasksController.createTag`](../src/modules/tasks/tasks.controller.ts#L138) | `{ id: string; name: string; createdAt: Date; color: string &#124; null; }` |
| [`TasksController.deleteTag`](../src/modules/tasks/tasks.controller.ts#L151) | `{ success: boolean; message: string; }` |
| [`TasksController.getActiveTimer`](../src/modules/tasks/tasks.controller.ts#L165) | `{ hasActiveTimer: boolean; isRunning: boolean; isPaused: boolean; entry: { id: string; taskId: string; workDate: string; sta…; task: { id: string; status: TaskStatus; department: { id:…; activePause: null } &#124; { hasActiveTimer: boolean; isRunning: boolean; isPaused: boolean; entry: { workDate: string; id: string; durationSeconds: nu…; task: { id: string; status: TaskStatus; department: { id:…; activePause: { id: string; taskId: string; pausedAt: Date; reaso… } &#124; { hasActiveTimer: boolean; isRunning: boolean; isPaused: boolean; entry: null; task: null; activePause: null; }` |
| [`TasksController.getMyTimeSummary`](../src/modules/tasks/tasks.controller.ts#L177) | `{ userId: string; totalWorkingSeconds: number; totalWorkingMinutes: number; totalWorkingHours: number; totalPausedSeconds: number; totalPausedMinutes: number; dailyBreakdown: { date: string; workingSeconds: number; workingMinu…; taskBreakdown: { workingMinutes: number; workingHours: number; pau…; activeTimer: { hasActiveTimer: boolean; isRunning: boolean; isPa… }` |
| [`TasksController.getEmployeeDashboard`](../src/modules/tasks/tasks.controller.ts#L196) | `{ success: boolean; message: string; data: { totalTasks: number; assignedTasks: number; ownUna… }` |
| [`TasksController.getTeamDashboard`](../src/modules/tasks/tasks.controller.ts#L212) | `{ success: boolean; message: string; data: { totalTasks: number; assignedTasks: number; unassi… }` |
| [`TasksController.getOrganizationDashboard`](../src/modules/tasks/tasks.controller.ts#L228) | `{ success: boolean; message: string; data: { totalTasks: number; statusCounts: Record<TaskStat… }` |
| [`TasksController.getTaskSummaryReport`](../src/modules/tasks/tasks.controller.ts#L244) | `{ success: boolean; message: string; data: { totalTasks: number; completedTasks: number; pendingTasks: number; overdueTasks: number; completionPercentage: number; statusCounts: Record<TaskStatus, number>; priorityCounts: Record<TaskPriority, number>; }; }` |
| [`TasksController.getWorkingHoursReport`](../src/modules/tasks/tasks.controller.ts#L259) | `{ success: boolean; message: string; data: { employee: { id: string; userCode: string; name: s…; pagination: { page: number; limit: number; totalItems: number; … }` |
| [`TasksController.getEmployeePerformanceReport`](../src/modules/tasks/tasks.controller.ts#L275) | `{ success: boolean; message: string; data: { employee: { id: string; userCode: string; name: s…; pagination: { page: number; limit: number; totalItems: number; … }` |
| [`TasksController.getOverdueTasksReport`](../src/modules/tasks/tasks.controller.ts#L291) | `{ success: boolean; message: string; data: { id: string; taskCode: string; title: string; prio…; pagination: { page: number; limit: number; totalItems: number; … }` |
| [`TasksController.getReviewSummaryReport`](../src/modules/tasks/tasks.controller.ts#L306) | `{ success: boolean; message: string; data: { totalReviews: number; awaitingReviewCount: number… }` |
| [`TasksController.findTaskById`](../src/modules/tasks/tasks.controller.ts#L322) | `{ department: { id: string; name: string; code: string; }; createdByUser: { id: string; userCode: string; name: string; email…; assignee: { id: string; userCode: string; name: string; email…; assignedByUser: { id: string; userCode: string; name: string; email…; assignmentHistory: ({ assignedByUser: { id: string; userCode: string; …; statusHistory: ({ changedByUser: { id: string; userCode: string; n…; tagMappings: ({ tag: { id: string; name: string; createdAt: Date…; id: string; status: TaskStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string; assignedAt: Date &#124; null; departmentId: string; startTime: string &#124; null; endTime: string &#124; null; startDate: Date ; 20 more fields }` |
| [`TasksController.playTimer`](../src/modules/tasks/tasks.controller.ts#L339) | `{ message: string; isTaskSwitch: boolean; entry: { id: string; taskId: string; userId: string; workDate: string; startedAt: Date; status: TaskTimerStatus; elapsedSeconds: number; }; }` |
| [`TasksController.pauseTimer`](../src/modules/tasks/tasks.controller.ts#L361) | `{ message: string; pause: { id: string; taskId: string; userId: string; precedingTimeEntryId: string; pausedAt: Date; reason: TaskPauseReason; customDescription: string &#124; null; }; completedEntry: { id: string; durationSeconds: number; }; }` |
| [`TasksController.resumeTimer`](../src/modules/tasks/tasks.controller.ts#L381) | `{ message: string; isTaskSwitch: boolean; entry: { id: string; taskId: string; userId: string; workDate: string; startedAt: Date; status: TaskTimerStatus; elapsedSeconds: number; }; }` |
| [`TasksController.stopTimer`](../src/modules/tasks/tasks.controller.ts#L401) | `{ message: string; stoppedEntryId: string &#124; null; durationSeconds: number; }` |
| [`TasksController.getTimeEntries`](../src/modules/tasks/tasks.controller.ts#L421) | `{ data: { id: string; taskId: string; userId: string; user:…; meta: { total: number; page: number; limit: number; total… }` |
| [`TasksController.getTimeSummary`](../src/modules/tasks/tasks.controller.ts#L439) | `{ taskId: string; taskCode: string; title: string; status: TaskStatus; totalWorkingSeconds: number; totalWorkingMinutes: number; totalWorkingHours: number; totalPausedSeconds: number; totalPausedMinutes: number; dailyBreakdown: { date: string; workingSeconds: number; workingMinu… }` |
| [`TasksController.updateTask`](../src/modules/tasks/tasks.controller.ts#L457) | `{ department: { id: string; name: string; code: string; }; createdByUser: { id: string; userCode: string; name: string; email…; assignee: { id: string; userCode: string; name: string; email…; tagMappings: ({ tag: { id: string; name: string; createdAt: Date…; id: string; status: TaskStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string; assignedAt: Date &#124; null; departmentId: string; startTime: string &#124; null; endTime: string &#124; null; startDate: Date; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null; batchId: string &#124; null ; 17 more fields }` |
| [`TasksController.reassignTask`](../src/modules/tasks/tasks.controller.ts#L476) | `{ department: { id: string; name: string; code: string; }; createdByUser: { id: string; userCode: string; name: string; email…; assignee: { id: string; userCode: string; name: string; email…; assignedByUser: { id: string; userCode: string; name: string; email…; tagMappings: ({ tag: { id: string; name: string; createdAt: Date…; id: string; status: TaskStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string; assignedAt: Date &#124; null; departmentId: string; startTime: string &#124; null; endTime: string &#124; null; startDate: Date; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null ; 18 more fields }` |
| [`TasksController.deleteTask`](../src/modules/tasks/tasks.controller.ts#L496) | `{ success: boolean; message: string; }` |
| [`TasksController.getTaskHistory`](../src/modules/tasks/tasks.controller.ts#L515) | `{ taskId: string; assignmentHistory: ({ assignedByUser: { id: string; userCode: string; …; statusHistory: ({ changedByUser: { id: string; userCode: string; n…; activityLogs: ({ actor: { id: string; userCode: string; name: str… }` |
| [`TasksController.submitTask`](../src/modules/tasks/tasks.controller.ts#L536) | `{ success: boolean; message: string; data: { taskId: string; status: "IN_REVIEW"; reviewId: string; roundNumber: number; }; }` |
| [`TasksController.approveTask`](../src/modules/tasks/tasks.controller.ts#L557) | `{ success: boolean; message: string; data: { taskId: string; status: "COMPLETED"; review: { id… }` |
| [`TasksController.approveTaskReview`](../src/modules/tasks/tasks.controller.ts#L578) | `{ success: boolean; message: string; data: { taskId: string; status: "COMPLETED"; review: { id… }` |
| [`TasksController.requestChanges`](../src/modules/tasks/tasks.controller.ts#L599) | `{ success: boolean; message: string; data: { taskId: string; status: "REOPENED"; review: { id:… }` |
| [`TasksController.requestChangesOnReview`](../src/modules/tasks/tasks.controller.ts#L620) | `{ success: boolean; message: string; data: { taskId: string; status: "REOPENED"; review: { id:… }` |
| [`TasksController.rejectTask`](../src/modules/tasks/tasks.controller.ts#L637) | `{ success: boolean; message: string; data: { taskId: string; status: TaskStatus; review: { id:… }` |
| [`TasksController.rejectTaskReview`](../src/modules/tasks/tasks.controller.ts#L656) | `{ success: boolean; message: string; data: { taskId: string; status: TaskStatus; review: { id:… }` |
| [`TasksController.listReviews`](../src/modules/tasks/tasks.controller.ts#L673) | `{ success: boolean; message: string; data: ({ reviewer: { id: string; userCode: string; name: … }` |
| [`TasksController.cancelTask`](../src/modules/tasks/tasks.controller.ts#L690) | `{ success: boolean; message: string; data: { taskId: string; status: "CANCELLED"; }; }` |
| [`TasksController.reopenTask`](../src/modules/tasks/tasks.controller.ts#L709) | `{ success: boolean; message: string; data: { taskId: string; status: "REOPENED"; }; }` |
| [`TasksController.addComment`](../src/modules/tasks/tasks.controller.ts#L733) | `{ success: boolean; message: string; data: { user: { id: string; userCode: string; name: strin… }` |
| [`TasksController.listComments`](../src/modules/tasks/tasks.controller.ts#L751) | `{ success: boolean; message: string; data: ({ user: { id: string; userCode: string; name: stri…; meta: { total: number; page: number; limit: number; total… }` |
| [`TasksController.updateComment`](../src/modules/tasks/tasks.controller.ts#L768) | `{ success: boolean; message: string; data: { user: { id: string; userCode: string; name: strin… }` |
| [`TasksController.deleteComment`](../src/modules/tasks/tasks.controller.ts#L788) | `{ success: boolean; message: string; }` |
| [`TasksController.addAttachment`](../src/modules/tasks/tasks.controller.ts#L812) | `{ success: boolean; message: string; data: { id: string; mediaId: string; originalName: string; mimeType: string; fileSizeBytes: number; fileUrl: string &#124; null; scanStatus: MediaScanStatus; collection: string; createdAt: Date; }; } &#124; { success: boolean; message: string; data: BinaryAttachmentResult; }` |
| [`TasksController.listAttachments`](../src/modules/tasks/tasks.controller.ts#L837) | `{ success: boolean; message: string; data: { id: string; mediaId: string; originalName: string; mimeType: string; fileSizeBytes: number; fileUrl: string &#124; null; scanStatus: MediaScanStatus; isReady: boolean; collection: string; createdAt: Date; uploadedBy: { id: string; userCode: string; name: string; } &#124; null; }[]; }` |
| [`TasksController.downloadAttachment`](../src/modules/tasks/tasks.controller.ts#L854) | `void` |
| [`TasksController.previewAttachment`](../src/modules/tasks/tasks.controller.ts#L892) | `void` |
| [`TasksController.rescanAttachment`](../src/modules/tasks/tasks.controller.ts#L932) | `{ success: boolean; message: string; scanStatus: MediaScanStatus; data?: { mediaId: string; attachmentId: string; scanStatus: MediaScanStatus; }; }` |
| [`TasksController.deleteAttachment`](../src/modules/tasks/tasks.controller.ts#L954) | `{ success: boolean; message: string; }` |
| [`ClientController.list`](../src/modules/clients/controllers/client.controller.ts#L18) | `{ items: { id: string; code: string; type: BusinessClientType; displayName: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`ClientController.archived`](../src/modules/clients/controllers/client.controller.ts#L23) | `{ items: { id: string; code: string; type: BusinessClientType; displayName: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`ClientController.lookup`](../src/modules/clients/controllers/client.controller.ts#L28) | `{ items: { id: string; code: string; type: BusinessClientType; displayName: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`ClientController.departments`](../src/modules/clients/controllers/client.controller.ts#L33) | `{ items: { id: string; name: string; code: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`ClientController.detail`](../src/modules/clients/controllers/client.controller.ts#L38) | `{ department: { id: string; name: string; code: string; } &#124; null; id: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; notes: string &#124; null; website: string &#124; null; departmentId: string; createdById: string; type: BusinessClientType; updatedById: string &#124; null; deletedById: string &#124; null; source: string &#124; null; displayName: string ; 6 more fields }` |
| [`ClientController.create`](../src/modules/clients/controllers/client.controller.ts#L44) | `{ duplicates: never[] &#124; { id: string; code: string; displayName: …; id: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; notes: string &#124; null; website: string &#124; null; departmentId: string; createdById: string; type: BusinessClientType; updatedById: string &#124; null; deletedById: string &#124; null; source: string &#124; null; displayName: string ; 6 more fields }` |
| [`ClientController.update`](../src/modules/clients/controllers/client.controller.ts#L49) | `{ duplicates: never[] &#124; { id: string; code: string; displayName: …; id: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; notes: string &#124; null; website: string &#124; null; departmentId: string; createdById: string; type: BusinessClientType; updatedById: string &#124; null; deletedById: string &#124; null; source: string &#124; null; displayName: string ; 6 more fields }` |
| [`ClientController.status`](../src/modules/clients/controllers/client.controller.ts#L54) | `{ id: string; status: RecordStatus; deletedAt: Date &#124; null; }` |
| [`ClientController.archive`](../src/modules/clients/controllers/client.controller.ts#L59) | `{ id: string; status: RecordStatus; deletedAt: Date &#124; null; }` |
| [`ClientController.restore`](../src/modules/clients/controllers/client.controller.ts#L64) | `{ id: string; status: RecordStatus; deletedAt: Date &#124; null; }` |
| [`ClientController.move`](../src/modules/clients/controllers/client.controller.ts#L70) | `{ id: string; departmentId: string; }` |
| [`ClientController.activities`](../src/modules/clients/controllers/client.controller.ts#L75) | `{ items: { id: string; createdAt: Date; description: string; action: string; actor: { id: string; userCode: string; name: string; } &#124; null; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`ClientController.addActivity`](../src/modules/clients/controllers/client.controller.ts#L80) | `{ id: string; createdAt: Date; description: string; action: string; }` |
| [`ClientController.employees`](../src/modules/clients/controllers/client.controller.ts#L85) | `{ items: { id: string; userCode: string; name: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`ClientChildrenController.createContact`](../src/modules/clients/controllers/client-children.controller.ts#L20) | `{ id: string; name: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; designation: string &#124; null; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; city: string; state: string &#124; null; postalCode: string &#124; null; country: string; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null; label: string; line1: string; line2: string &#124; null ; 6 more fields } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; isManager: boolean; employeeId: string; employeeSlot: number &#124; null; managerSlot: number &#124; null }` |
| [`ClientChildrenController.updateContact`](../src/modules/clients/controllers/client-children.controller.ts#L25) | `{ id: string; name: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; designation: string &#124; null; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; city: string; state: string &#124; null; postalCode: string &#124; null; country: string; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null; label: string; line1: string; line2: string &#124; null ; 6 more fields } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; isManager: boolean; employeeId: string; employeeSlot: number &#124; null; managerSlot: number &#124; null }` |
| [`ClientChildrenController.createAddress`](../src/modules/clients/controllers/client-children.controller.ts#L31) | `{ id: string; name: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; designation: string &#124; null; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; city: string; state: string &#124; null; postalCode: string &#124; null; country: string; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null; label: string; line1: string; line2: string &#124; null ; 6 more fields } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; isManager: boolean; employeeId: string; employeeSlot: number &#124; null; managerSlot: number &#124; null }` |
| [`ClientChildrenController.updateAddress`](../src/modules/clients/controllers/client-children.controller.ts#L36) | `{ id: string; name: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; designation: string &#124; null; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; city: string; state: string &#124; null; postalCode: string &#124; null; country: string; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null; label: string; line1: string; line2: string &#124; null ; 6 more fields } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; isManager: boolean; employeeId: string; employeeSlot: number &#124; null; managerSlot: number &#124; null }` |
| [`ClientChildrenController.createAssignment`](../src/modules/clients/controllers/client-children.controller.ts#L42) | `{ id: string; name: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; designation: string &#124; null; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; city: string; state: string &#124; null; postalCode: string &#124; null; country: string; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null; label: string; line1: string; line2: string &#124; null ; 6 more fields } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; isManager: boolean; employeeId: string; employeeSlot: number &#124; null; managerSlot: number &#124; null }` |
| [`ClientChildrenController.updateAssignment`](../src/modules/clients/controllers/client-children.controller.ts#L47) | `{ id: string; name: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; designation: string &#124; null; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; city: string; state: string &#124; null; postalCode: string &#124; null; country: string; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null; label: string; line1: string; line2: string &#124; null ; 6 more fields } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; isManager: boolean; employeeId: string; employeeSlot: number &#124; null; managerSlot: number &#124; null }` |
| [`ClientChildrenController.list`](../src/modules/clients/controllers/client-children.controller.ts#L53) | `{ items: { id: string; name: string; email: string &#124; null; p…; pagination: { page: number; limit: number; total: number; total… } &#124; { items: { id: string; status: RecordStatus; createdAt: Date…; pagination: { page: number; limit: number; total: number; total… } &#124; { items: { eligible: boolean; employee: { id: string; userCo…; pagination: { page: number; limit: number; total: number; total… }` |
| [`ClientChildrenController.archive`](../src/modules/clients/controllers/client-children.controller.ts#L59) | `{ id: string; name: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; designation: string &#124; null; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; city: string; state: string &#124; null; postalCode: string &#124; null; country: string; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null; label: string; line1: string; line2: string &#124; null ; 6 more fields } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; isManager: boolean; employeeId: string; employeeSlot: number &#124; null; managerSlot: number &#124; null }` |
| [`ClientChildrenController.restore`](../src/modules/clients/controllers/client-children.controller.ts#L65) | `{ id: string; name: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; designation: string &#124; null; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; city: string; state: string &#124; null; postalCode: string &#124; null; country: string; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null; label: string; line1: string; line2: string &#124; null ; 6 more fields } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; isManager: boolean; employeeId: string; employeeSlot: number &#124; null; managerSlot: number &#124; null }` |
| [`ClientChildrenController.status`](../src/modules/clients/controllers/client-children.controller.ts#L72) | `{ id: string; name: string; email: string &#124; null; phone: string &#124; null; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; designation: string &#124; null; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; city: string; state: string &#124; null; postalCode: string &#124; null; country: string; isPrimary: boolean; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; primarySlot: number &#124; null; label: string; line1: string; line2: string &#124; null ; 6 more fields } &#124; { id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; clientId: string; isManager: boolean; employeeId: string; employeeSlot: number &#124; null; managerSlot: number &#124; null }` |
| [`LeadsCatalogController.categories`](../src/modules/leads/controllers/leads-catalog.controller.ts#L16) | `{ items: { id: string; name: string; code: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`LeadsCatalogController.offerings`](../src/modules/leads/controllers/leads-catalog.controller.ts#L21) | `{ items: { id: string; code: string; title: string; type: Of…; pagination: { page: number; limit: number; total: number; total… }` |
| [`LeadsPublicController.submitInquiry`](../src/modules/leads/controllers/leads-public.controller.ts#L22) | `{ success: boolean; message: string; data: { inquiryReceived: boolean; }; }` |
| [`LeadsActivityController.createActivity`](../src/modules/leads/controllers/leads-activity.controller.ts#L32) | `{ success: boolean; message: string; data: { actor: { id: string; userCode: string; name: string; email: string; } &#124; null; } & { id: string; createdAt: Date; description: string &#124; null; title: string; type: LeadActivityType; actorId: string &#124; null; metadata: JsonValue &#124; null; leadId: string; }; }` |
| [`LeadsActivityController.getTimeline`](../src/modules/leads/controllers/leads-activity.controller.ts#L52) | `{ success: boolean; message: string; data: { lead: { id: string; leadCode: string; leadName: s… }` |
| [`LeadsActivityController.createFollowUp`](../src/modules/leads/controllers/leads-activity.controller.ts#L63) | `{ success: boolean; message: string; data: { createdBy: { id: string; userCode: string; name: … }` |
| [`LeadsActivityController.getMyFollowUps`](../src/modules/leads/controllers/leads-activity.controller.ts#L83) | `{ success: boolean; message: string; data: ({ createdBy: { id: string; userCode: string; name:… }` |
| [`LeadsActivityController.updateFollowUp`](../src/modules/leads/controllers/leads-activity.controller.ts#L103) | `{ success: boolean; message: string; data: { lead: { id: string; leadCode: string; leadName: s… }` |
| [`LeadsImportExportController.importLeads`](../src/modules/leads/controllers/leads-import-export.controller.ts#L26) | `{ success: boolean; message: string; data: { dryRun: boolean; totalRows: number; validCount: n… }` |
| [`LeadsImportExportController.exportLeads`](../src/modules/leads/controllers/leads-import-export.controller.ts#L37) | `Response<any, Record<string, any>>` |
| [`LeadsPipelineController.getStages`](../src/modules/leads/controllers/leads-pipeline.controller.ts#L12) | `{ success: boolean; message: string; data: ({ _count: { leads: number; }; } & { id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; code: string; color: string &#124; null; order: number; isDefault: boolean; })[]; }` |
| [`LeadsPipelineController.getSummaryMetrics`](../src/modules/leads/controllers/leads-pipeline.controller.ts#L23) | `{ success: boolean; message: string; data: { totalActive: number; statusCounts: { new: number; contacted: number; qualified: number; unqualified: number; converted: number; lost: number; }; unassignedCount: number; totalPipelineValue: number &#124; Decimal; conversionRate: number; }; }` |
| [`LeadsPipelineController.getPipelineMetrics`](../src/modules/leads/controllers/leads-pipeline.controller.ts#L34) | `{ success: boolean; message: string; data: { stageId: string; stageCode: string; stageName: string; color: string &#124; null; leadCount: number; totalValue: number &#124; Decimal; }[]; }` |
| [`LeadsController.create`](../src/modules/leads/controllers/leads.controller.ts#L39) | `{ success: boolean; message: string; data: { createdBy: { id: string; userCode: string; name: … }` |
| [`LeadsController.findAll`](../src/modules/leads/controllers/leads.controller.ts#L60) | `{ success: boolean; message: string; data: { items: ({ createdBy: { id: string; userCode: stri… }` |
| [`LeadsController.findOne`](../src/modules/leads/controllers/leads.controller.ts#L75) | `{ success: boolean; message: string; data: { hasBusinessDeal: boolean; offeringPlan: { pricing… }` |
| [`LeadsController.update`](../src/modules/leads/controllers/leads.controller.ts#L90) | `{ success: boolean; message: string; data: { createdBy: { id: string; userCode: string; name: … }` |
| [`LeadsController.remove`](../src/modules/leads/controllers/leads.controller.ts#L114) | `{ success: boolean; message: string; }` |
| [`LeadsController.restore`](../src/modules/leads/controllers/leads.controller.ts#L131) | `{ success: boolean; message: string; data: { id: string; email: string &#124; null; phone: string; … }` |
| [`LeadsController.assign`](../src/modules/leads/controllers/leads.controller.ts#L153) | `{ success: boolean; message: string; data: { department: { id: string; name: string; code: str… }` |
| [`LeadsController.qualify`](../src/modules/leads/controllers/leads.controller.ts#L178) | `{ success: boolean; message: string; data: { id: string; email: string &#124; null; phone: string; … }` |
| [`LeadsController.changeStatus`](../src/modules/leads/controllers/leads.controller.ts#L199) | `{ success: boolean; message: string; data: { id: string; email: string &#124; null; phone: string; … }` |
| [`DealsController.list`](../src/modules/deals/controllers/deals.controller.ts#L23) | `{ items: { id: string; status: DealStatus; createdAt: Date; …; pagination: { page: number; limit: number; total: number; total… }` |
| [`DealsController.archived`](../src/modules/deals/controllers/deals.controller.ts#L26) | `{ items: { id: string; status: DealStatus; createdAt: Date; …; pagination: { page: number; limit: number; total: number; total… }` |
| [`DealsController.departments`](../src/modules/deals/controllers/deals.controller.ts#L29) | `{ items: { id: string; name: string; code: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`DealsController.employees`](../src/modules/deals/controllers/deals.controller.ts#L34) | `{ items: { id: string; userCode: string; name: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`DealsController.create`](../src/modules/deals/controllers/deals.controller.ts#L39) | `{ id: string; status: DealStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; completedAt: Date &#124; null; title: string; estimatedHours: Decimal &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; currency: string; registrationFee: Decimal; discountType: DiscountType &#124; null; discountValue: Decimal &#124; null ; 30 more fields }` |
| [`DealsController.preview`](../src/modules/deals/controllers/deals.controller.ts#L42) | `{ serviceCategoryId: string; serviceOfferingId: string; offeringPlanId: string &#124; null; catalogSnapshot: { offering: { code: string; title: string; }; plan:…; pricingKind: "COURSE" &#124; "FREE" &#124; "FEE_BASED" &#124; "STIPEND_BASED" &#124;…; currency: string; baseAmount: string; hourlyRate: string &#124; null; estimatedHours: string &#124; null &#124; undefined; registrationFee: string; discountType: DiscountType &#124; null; discountValue: string &#124; null; discountAmount: string; taxTreatment: TaxTreatment; taxRate: string &#124; null; taxAmount: string; customerPayable: string; stipendAmount: string &#124; null ; 1 more fields }` |
| [`DealsController.detail`](../src/modules/deals/controllers/deals.controller.ts#L45) | `{ sourceLeadId: string &#124; null; sourceLead: { id: string; leadCode: string; } &#124; null; department: { id: string; name: string; code: string; }; client: { id: string; deletedAt: Date &#124; null; code: string;…; serviceOffering: { id: string; deletedAt: Date &#124; null; code: string;…; assignedTo: { id: string; userCode: string; name: string; } &#124; null; id: string; status: DealStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; completedAt: Date &#124; null; title: string; estimatedHours: Decimal &#124; null; createdById: string ; 35 more fields }` |
| [`DealsController.update`](../src/modules/deals/controllers/deals.controller.ts#L50) | `{ id: string; status: DealStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; completedAt: Date &#124; null; title: string; estimatedHours: Decimal &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; currency: string; registrationFee: Decimal; discountType: DiscountType &#124; null; discountValue: Decimal &#124; null ; 30 more fields }` |
| [`DealsController.assign`](../src/modules/deals/controllers/deals.controller.ts#L53) | `{ id: string; status: DealStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; completedAt: Date &#124; null; title: string; estimatedHours: Decimal &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; currency: string; registrationFee: Decimal; discountType: DiscountType &#124; null; discountValue: Decimal &#124; null ; 30 more fields }` |
| [`DealsController.price`](../src/modules/deals/controllers/deals.controller.ts#L56) | `{ id: string; status: DealStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; completedAt: Date &#124; null; title: string; estimatedHours: Decimal &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; currency: string; registrationFee: Decimal; discountType: DiscountType &#124; null; discountValue: Decimal &#124; null ; 30 more fields }` |
| [`DealsController.confirm`](../src/modules/deals/controllers/deals.controller.ts#L59) | `{ id: string; status: DealStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; completedAt: Date &#124; null; title: string; estimatedHours: Decimal &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; currency: string; registrationFee: Decimal; discountType: DiscountType &#124; null; discountValue: Decimal &#124; null ; 30 more fields }` |
| [`DealsController.complete`](../src/modules/deals/controllers/deals.controller.ts#L62) | `{ id: string; status: DealStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; completedAt: Date &#124; null; title: string; estimatedHours: Decimal &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; currency: string; registrationFee: Decimal; discountType: DiscountType &#124; null; discountValue: Decimal &#124; null ; 30 more fields }` |
| [`DealsController.cancel`](../src/modules/deals/controllers/deals.controller.ts#L65) | `{ id: string; status: DealStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; completedAt: Date &#124; null; title: string; estimatedHours: Decimal &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; currency: string; registrationFee: Decimal; discountType: DiscountType &#124; null; discountValue: Decimal &#124; null ; 30 more fields }` |
| [`DealsController.archive`](../src/modules/deals/controllers/deals.controller.ts#L70) | `{ id: string; status: DealStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; completedAt: Date &#124; null; title: string; estimatedHours: Decimal &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; currency: string; registrationFee: Decimal; discountType: DiscountType &#124; null; discountValue: Decimal &#124; null ; 30 more fields }` |
| [`DealsController.restore`](../src/modules/deals/controllers/deals.controller.ts#L73) | `{ id: string; status: DealStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; completedAt: Date &#124; null; title: string; estimatedHours: Decimal &#124; null; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; currency: string; registrationFee: Decimal; discountType: DiscountType &#124; null; discountValue: Decimal &#124; null ; 30 more fields }` |
| [`DealsController.activity`](../src/modules/deals/controllers/deals.controller.ts#L76) | `{ items: { id: string; createdAt: Date; action: AuditAction;…; pagination: { page: number; limit: number; total: number; total… } &#124; { items: { id: string; createdAt: Date; description: string;…; pagination: { page: number; limit: number; total: number; total… }` |
| [`DealsController.audit`](../src/modules/deals/controllers/deals.controller.ts#L82) | `{ items: { id: string; createdAt: Date; action: AuditAction;…; pagination: { page: number; limit: number; total: number; total… } &#124; { items: { id: string; createdAt: Date; description: string;…; pagination: { page: number; limit: number; total: number; total… }` |
| [`LeadBusinessConversionController.convert`](../src/modules/deals/controllers/lead-business-conversion.controller.ts#L19) | `{ id: string; status: LeadStatus; convertedAt: Date &#124; null; convertedById: string &#124; null; dealId: string; clientId: string; }` |
| [`LeadBusinessConversionController.reconcile`](../src/modules/deals/controllers/lead-business-conversion.controller.ts#L24) | `{ id: string; status: LeadStatus; convertedAt: Date &#124; null; convertedById: string &#124; null; dealId: string; clientId: string; }` |
| [`LeadBusinessConversionController.clients`](../src/modules/deals/controllers/lead-business-conversion.controller.ts#L29) | `{ items: { id: string; code: string; type: BusinessClientType; displayName: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`AdminDashboardController.getEmployeeActivity`](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L31) | `{ success: boolean; message: string; data: { items: { employeeId: string; employeeName: string… }` |
| [`AdminDashboardController.getEmployeeSessions`](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L48) | `{ success: boolean; message: string; data: { employee: { id: string; name: string; email: stri… }` |
| [`AdminDashboardController.getEmployeeTasks`](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L73) | `{ success: boolean; message: string; data: { employee: { id: string; name: string; email: stri… }` |
| [`AdminDashboardController.getTasksSummary`](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L94) | `{ success: boolean; message: string; data: { summary: { employeeId: string; employeeName: stri… }` |
| [`AdminDashboardController.getLeadsSummary`](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L114) | `{ success: boolean; message: string; data: { newLeads: number; convertedLeads: number; lostLea… }` |
| [`AdminDashboardController.getLeadsByEmployee`](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L130) | `{ success: boolean; message: string; data: { items: { employeeId: string; employeeName: string; employeeCode: string &#124; null; email: string &#124; null; leadsAssigned: number; leadsConverted: number; conversionRatePercentage: number; }[]; totalEmployees: number; dateRange: { from: string; to: string; }; }; }` |
| [`AdminDashboardController.getLeadsTrend`](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L146) | `{ success: boolean; message: string; data: { interval: "day" &#124; "week" &#124; "month"; trend: { period: string; newLeads: number; convertedLeads: number; }[]; dateRange: { from: string; to: string; }; }; }` |
| [`AdminDashboardController.getLeadsBySource`](../src/modules/admin-dashboard/controllers/admin-dashboard.controller.ts#L162) | `{ success: boolean; message: string; data: { items: { source: LeadSource; count: number; convertedCount: number; conversionRatePercentage: number; }[]; dateRange: { from: string; to: string; }; }; }` |
| [`LeaveController.createLeaveType`](../src/modules/leave/leave.controller.ts#L59) | `{ success: boolean; message: string; data: { leaveType: { id: string; name: string; status: Re… }` |
| [`LeaveController.getLeaveTypes`](../src/modules/leave/leave.controller.ts#L75) | `{ success: boolean; message: string; data: { currentPolicy: { id: string; status: RecordStatus… }` |
| [`LeaveController.getLeaveTypeById`](../src/modules/leave/leave.controller.ts#L87) | `{ success: boolean; message: string; data: { policies: ({ department: { id: string; name: stri… }` |
| [`LeaveController.updateLeaveType`](../src/modules/leave/leave.controller.ts#L99) | `{ success: boolean; message: string; data: { id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; code: string; description: string &#124; null; category: LeaveCategory; isPaid: boolean; }; }` |
| [`LeaveController.createPolicyVersion`](../src/modules/leave/leave.controller.ts#L116) | `{ success: boolean; message: string; data: { id: string; status: RecordStatus; createdAt: Date… }` |
| [`LeaveController.createHoliday`](../src/modules/leave/leave.controller.ts#L137) | `{ success: boolean; message: string; data: { id: string; name: string; status: RecordStatus; c… }` |
| [`LeaveController.getHolidays`](../src/modules/leave/leave.controller.ts#L153) | `{ success: boolean; message: string; data: { dateFormatted: string; googleCalendarUrl: string;… }` |
| [`LeaveController.getHolidaysIcsFeed`](../src/modules/leave/leave.controller.ts#L165) | `void` |
| [`LeaveController.syncGoogleCalendarHolidays`](../src/modules/leave/leave.controller.ts#L179) | `{ success: boolean; message: string; data: { year: number; totalPresets: number; createdCount: number; updatedCount: number; skippedCount: number; message: string; }; }` |
| [`LeaveController.updateHoliday`](../src/modules/leave/leave.controller.ts#L195) | `{ success: boolean; message: string; data: { department: { id: string; name: string; status: R… }` |
| [`LeaveController.deleteHoliday`](../src/modules/leave/leave.controller.ts#L213) | `{ success: boolean; message: string; data: null; }` |
| [`LeaveController.createWeeklyOffPolicy`](../src/modules/leave/leave.controller.ts#L229) | `{ success: boolean; message: string; data: { id: string; name: string; status: RecordStatus; c… }` |
| [`LeaveController.getWeeklyOffPolicies`](../src/modules/leave/leave.controller.ts#L245) | `{ success: boolean; message: string; data: ({ user: { id: string; userCode: string; name: stri… }` |
| [`LeaveController.applyLeaveRequest`](../src/modules/leave/leave.controller.ts#L261) | `{ success: boolean; message: string; data: { id: string; status: LeaveRequestStatus; createdAt… }` |
| [`LeaveController.getMyLeaveRequests`](../src/modules/leave/leave.controller.ts#L277) | `{ success: boolean; message: string; data: { items: ({ user: { id: string; userCode: string; n… }` |
| [`LeaveController.getLeaveRequests`](../src/modules/leave/leave.controller.ts#L293) | `{ success: boolean; message: string; data: { items: ({ user: { id: string; userCode: string; n… }` |
| [`LeaveController.getLeaveRequestById`](../src/modules/leave/leave.controller.ts#L306) | `{ success: boolean; message: string; data: { user: { id: string; userCode: string; name: strin… }` |
| [`LeaveController.reviewLeaveRequest`](../src/modules/leave/leave.controller.ts#L318) | `{ success: boolean; message: string; data: { id: string; status: LeaveRequestStatus; createdAt… }` |
| [`LeaveController.cancelLeaveRequest`](../src/modules/leave/leave.controller.ts#L335) | `{ success: boolean; message: string; data: { message: string; request: { id: string; status: L… }` |
| [`LeaveController.reviewCancellationRequest`](../src/modules/leave/leave.controller.ts#L351) | `{ success: boolean; message: string; data: { id: string; status: LeaveCancellationStatus; createdAt: Date; updatedAt: Date; reason: string; reviewedByUserId: string &#124; null; reviewedAt: Date &#124; null; leaveRequestId: string; requestedByUserId: string; reviewerNotes: string &#124; null; }; }` |
| [`LeaveController.getMyBalances`](../src/modules/leave/leave.controller.ts#L372) | `{ success: boolean; message: string; data: { availableDays: number; leaveType: { id: string; n… }` |
| [`LeaveController.getEmployeeBalances`](../src/modules/leave/leave.controller.ts#L388) | `{ success: boolean; message: string; data: { userId: string; userName: string; userCode: strin… } &#124; { success: boolean; message: string; data: { availableDays: number; leaveType: { id: string; n… }` |
| [`LeaveController.adjustLeaveBalance`](../src/modules/leave/leave.controller.ts#L409) | `{ success: boolean; message: string; data: { id: string; createdAt: Date; updatedAt: Date; userId: string; version: number; leaveTypeId: string; year: number; allocatedDays: Decimal; carriedForward: Decimal; adjustedDays: Decimal; usedDays: Decimal; pendingDays: Decimal; }; }` |
| [`LeaveController.getTransactions`](../src/modules/leave/leave.controller.ts#L425) | `{ success: boolean; message: string; data: { items: ({ user: { id: string; userCode: string; n… }` |
| [`LeaveController.getLeaveCalendar`](../src/modules/leave/leave.controller.ts#L442) | `{ success: boolean; message: string; data: ({ user: { id: string; userCode: string; name: stri… }` |
| [`LeaveController.getLeaveReportSummary`](../src/modules/leave/leave.controller.ts#L454) | `{ success: boolean; message: string; data: { userId: string; userName: string; userCode: strin… }` |
| [`DepartmentsController.getDepartments`](../src/modules/departments/controllers/departments.controller.ts#L37) | `{ success: boolean; data: { id: any; code: any; name: any; description: any; …; pagination: { total: number; page: number; limit: number; total… }` |
| [`DepartmentsController.getDepartmentById`](../src/modules/departments/controllers/departments.controller.ts#L60) | `{ success: boolean; data: { activeEmployees: any; statistics: { totalEmployee… }` |
| [`DepartmentsController.createDepartment`](../src/modules/departments/controllers/departments.controller.ts#L76) | `{ success: boolean; message: string; data: { id: any; code: any; name: any; description: any; status: any; parentId: any; parent: { id: any; code: any; name: any; } &#124; null; children: any; userCount: any; subDepartmentCount: any; createdAt: any; updatedAt: any; }; }` |
| [`DepartmentsController.updateDepartment`](../src/modules/departments/controllers/departments.controller.ts#L98) | `{ success: boolean; message: string; data: { id: any; code: any; name: any; description: any; status: any; parentId: any; parent: { id: any; code: any; name: any; } &#124; null; children: any; userCount: any; subDepartmentCount: any; createdAt: any; updatedAt: any; }; }` |
| [`DepartmentsController.deleteDepartment`](../src/modules/departments/controllers/departments.controller.ts#L120) | `{ success: boolean; message: string; }` |
| [`CatalogAssignmentsController.list`](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L56) | `{ items: { employee: { id: string; code: string; name: strin…; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogAssignmentsController.history`](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L68) | `{ items: { employee: { id: string; code: string; name: strin…; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogAssignmentsController.eligible`](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L80) | `{ items: { id: string; code: string; name: string; department: { id: string; code: string; name: string; }; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`CatalogAssignmentsController.create`](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L93) | `{ id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; isPrimary: boolean; startDate: Date &#124; null; endDate: Date &#124; null; offeringId: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; employeeId: string; primarySlot: string &#124; null; responsibility: OfferingAssignmentResponsibility; currentSlot: number &#124; null }` |
| [`CatalogAssignmentsController.update`](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L112) | `{ id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; isPrimary: boolean; startDate: Date &#124; null; endDate: Date &#124; null; offeringId: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; employeeId: string; primarySlot: string &#124; null; responsibility: OfferingAssignmentResponsibility; currentSlot: number &#124; null }` |
| [`CatalogAssignmentsController.status`](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L133) | `{ id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; isPrimary: boolean; startDate: Date &#124; null; endDate: Date &#124; null; offeringId: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; employeeId: string; primarySlot: string &#124; null; responsibility: OfferingAssignmentResponsibility; currentSlot: number &#124; null }` |
| [`CatalogAssignmentsController.primary`](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L154) | `{ id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; isPrimary: boolean; startDate: Date &#124; null; endDate: Date &#124; null; offeringId: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; employeeId: string; primarySlot: string &#124; null; responsibility: OfferingAssignmentResponsibility; currentSlot: number &#124; null }` |
| [`CatalogAssignmentsController.archive`](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L173) | `{ id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; isPrimary: boolean; startDate: Date &#124; null; endDate: Date &#124; null; offeringId: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; employeeId: string; primarySlot: string &#124; null; responsibility: OfferingAssignmentResponsibility; currentSlot: number &#124; null }` |
| [`CatalogAssignmentsController.restore`](../src/modules/catalog/controllers/catalog-assignments.controller.ts#L194) | `{ id: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; isPrimary: boolean; startDate: Date &#124; null; endDate: Date &#124; null; offeringId: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; employeeId: string; primarySlot: string &#124; null; responsibility: OfferingAssignmentResponsibility; currentSlot: number &#124; null }` |
| [`CatalogMediaController.list`](../src/modules/catalog/controllers/catalog-media.controller.ts#L49) | `{ items: { id: string; purpose: CatalogMediaPurpose; replace…; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogMediaController.detail`](../src/modules/catalog/controllers/catalog-media.controller.ts#L56) | `{ id: string; purpose: CatalogMediaPurpose; replacesId: string &#124; null; displayOrder: number; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; originalName: string; mimeType: string; fileSizeBytes: number; scanStatus: MediaScanStatus; isCurrent: boolean; ready: boolean; }` |
| [`CatalogMediaController.content`](../src/modules/catalog/controllers/catalog-media.controller.ts#L64) | `StreamableFile` |
| [`CatalogMediaController.upload`](../src/modules/catalog/controllers/catalog-media.controller.ts#L76) | `{ id: string; purpose: CatalogMediaPurpose; replacesId: string &#124; null; displayOrder: number; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; originalName: string; mimeType: string; fileSizeBytes: number; scanStatus: MediaScanStatus; isCurrent: boolean; ready: boolean; }` |
| [`CatalogMediaController.rescan`](../src/modules/catalog/controllers/catalog-media.controller.ts#L87) | `{ id: string; purpose: CatalogMediaPurpose; replacesId: string &#124; null; displayOrder: number; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; originalName: string; mimeType: string; fileSizeBytes: number; scanStatus: MediaScanStatus; isCurrent: boolean; ready: boolean; }` |
| [`CatalogMediaController.archive`](../src/modules/catalog/controllers/catalog-media.controller.ts#L96) | `{ id: string; purpose: CatalogMediaPurpose; replacesId: string &#124; null; displayOrder: number; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; originalName: string; mimeType: string; fileSizeBytes: number; scanStatus: MediaScanStatus; isCurrent: boolean; ready: boolean; }` |
| [`CatalogMediaController.restore`](../src/modules/catalog/controllers/catalog-media.controller.ts#L103) | `{ id: string; purpose: CatalogMediaPurpose; replacesId: string &#124; null; displayOrder: number; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; originalName: string; mimeType: string; fileSizeBytes: number; scanStatus: MediaScanStatus; isCurrent: boolean; ready: boolean; }` |
| [`CatalogInternshipsController.listInternships`](../src/modules/catalog/controllers/catalog-internships.controller.ts#L41) | `{ items: ({ department: { id: string; name: string; status: …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogInternshipsController.listArchivedInternships`](../src/modules/catalog/controllers/catalog-internships.controller.ts#L50) | `{ items: ({ department: { id: string; name: string; status: …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogInternshipsController.getArchivedInternship`](../src/modules/catalog/controllers/catalog-internships.controller.ts#L59) | `ProgramRecord<"internship">` |
| [`CatalogInternshipsController.getInternship`](../src/modules/catalog/controllers/catalog-internships.controller.ts#L68) | `ProgramRecord<"internship">` |
| [`CatalogInternshipsController.createInternship`](../src/modules/catalog/controllers/catalog-internships.controller.ts#L74) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogInternshipsController.updateInternship`](../src/modules/catalog/controllers/catalog-internships.controller.ts#L83) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogInternshipsController.changeInternshipStatus`](../src/modules/catalog/controllers/catalog-internships.controller.ts#L93) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogInternshipsController.replaceInternshipTechnologies`](../src/modules/catalog/controllers/catalog-internships.controller.ts#L108) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogInternshipsController.archiveInternship`](../src/modules/catalog/controllers/catalog-internships.controller.ts#L123) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogInternshipsController.restoreInternship`](../src/modules/catalog/controllers/catalog-internships.controller.ts#L129) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogInternshipPlansController.listInternshipPlans`](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L36) | `{ items: { financialType?: InternshipFinancialType &#124; null &#124; …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogInternshipPlansController.listArchivedInternshipPlans`](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L46) | `{ items: { financialType?: InternshipFinancialType &#124; null &#124; …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogInternshipPlansController.getArchivedInternshipPlan`](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L56) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogInternshipPlansController.getInternshipPlan`](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L66) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogInternshipPlansController.createInternshipPlan`](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L76) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogInternshipPlansController.updateInternshipPlan`](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L86) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogInternshipPlansController.changeInternshipPlanStatus`](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L97) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogInternshipPlansController.archiveInternshipPlan`](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L114) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogInternshipPlansController.restoreInternshipPlan`](../src/modules/catalog/controllers/catalog-internship-plans.controller.ts#L124) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogLookupsController.categories`](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L37) | `{ items: { id: string; code: string; name: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`CatalogLookupsController.technologies`](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L46) | `{ items: { id: string; code: string; name: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`CatalogLookupsController.development`](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L55) | `{ items: { id: string; code: string; departmentId: string; title: string; type: OfferingType; categoryId: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`CatalogLookupsController.departments`](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L64) | `{ items: { id: string; name: string; code: string; }[]; pagination: { page: number; limit: number; total: number; totalPages: number; }; }` |
| [`CatalogLookupsController.selectCourses`](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L72) | `{ items: { [x: string]: { id: string; status: CatalogStatus;…; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogLookupsController.selectCoursePlans`](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L81) | `{ items: { financialType?: InternshipFinancialType &#124; null &#124; …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogLookupsController.internshipLookup`](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L90) | `{ items: { [x: string]: { id: string; status: CatalogStatus;…; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogLookupsController.internshipPlanLookup`](../src/modules/catalog/controllers/catalog-lookups.controller.ts#L96) | `{ items: { financialType?: InternshipFinancialType &#124; null &#124; …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogOfferingsController.list`](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L39) | `{ items: ({ department: { id: string; name: string; status: …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogOfferingsController.archived`](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L46) | `{ items: ({ department: { id: string; name: string; status: …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogOfferingsController.archivedDetail`](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L56) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogOfferingsController.detail`](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L63) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogOfferingsController.create`](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L70) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogOfferingsController.update`](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L80) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogOfferingsController.status`](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L91) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogOfferingsController.mapTechnologies`](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L102) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogOfferingsController.archive`](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L115) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogOfferingsController.restore`](../src/modules/catalog/controllers/catalog-offerings.controller.ts#L122) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogCoursesController.listCourses`](../src/modules/catalog/controllers/catalog-courses.controller.ts#L41) | `{ items: ({ department: { id: string; name: string; status: …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogCoursesController.listArchivedCourses`](../src/modules/catalog/controllers/catalog-courses.controller.ts#L50) | `{ items: ({ department: { id: string; name: string; status: …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogCoursesController.getArchivedCourse`](../src/modules/catalog/controllers/catalog-courses.controller.ts#L59) | `ProgramRecord<"course">` |
| [`CatalogCoursesController.getCourse`](../src/modules/catalog/controllers/catalog-courses.controller.ts#L68) | `ProgramRecord<"course">` |
| [`CatalogCoursesController.createCourse`](../src/modules/catalog/controllers/catalog-courses.controller.ts#L74) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogCoursesController.updateCourse`](../src/modules/catalog/controllers/catalog-courses.controller.ts#L83) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogCoursesController.changeCourseStatus`](../src/modules/catalog/controllers/catalog-courses.controller.ts#L93) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogCoursesController.replaceCourseTechnologies`](../src/modules/catalog/controllers/catalog-courses.controller.ts#L108) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogCoursesController.archiveCourse`](../src/modules/catalog/controllers/catalog-courses.controller.ts#L123) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogCoursesController.restoreCourse`](../src/modules/catalog/controllers/catalog-courses.controller.ts#L129) | `{ department: { id: string; name: string; status: RecordStatus; c…; category: { id: string; name: string; status: RecordStatus; c…; technologies: { technology: { id: string; name: string; status: R…; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; departmentId: string; title: string; createdById: string; certificateAvailable: boolean; type: OfferingType; categoryId: string; shortDescription: string &#124; null; pricingModel: PricingModel &#124; null ; 8 more fields }` |
| [`CatalogCoursePlansController.listCoursePlans`](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L36) | `{ items: { financialType?: InternshipFinancialType &#124; null &#124; …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogCoursePlansController.listArchivedCoursePlans`](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L46) | `{ items: { financialType?: InternshipFinancialType &#124; null &#124; …; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogCoursePlansController.getArchivedCoursePlan`](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L56) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogCoursePlansController.getCoursePlan`](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L66) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogCoursePlansController.createCoursePlan`](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L76) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogCoursePlansController.updateCoursePlan`](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L86) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogCoursePlansController.changeCoursePlanStatus`](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L97) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogCoursePlansController.archiveCoursePlan`](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L114) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogCoursePlansController.restoreCoursePlan`](../src/modules/catalog/controllers/catalog-course-plans.controller.ts#L124) | `{ fee: string; registrationFee: string; discountValue: string &#124; null; taxRate: string &#124; null; certificateEffective: boolean; pricing: { baseCourseFee: string; discountAmount: string; di…; financialType?: InternshipFinancialType &#124; null &#124; undefined; stipendAmount?: string &#124; null &#124; undefined; stipendFrequency?: StipendFrequency &#124; null &#124; undefined; id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null ; 15 more fields }` |
| [`CatalogCourseSyllabusController.getEffectivePlanSyllabus`](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L50) | `{ source: string; modules: ({ topics: { id: string; createdAt: Date; updatedAt… }` |
| [`CatalogCourseSyllabusController.changePlanSyllabusOverride`](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L60) | `{ id: string; status: CatalogStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; startDate: Date &#124; null; endDate: Date &#124; null; offeringId: string; title: string; createdById: string; capacity: number &#124; null; durationValue: number; durationUnit: DurationUnit; certificateAvailable: boolean &#124; null; mode: DeliveryMode; displayOrder: number ; 13 more fields }` |
| [`CatalogCourseSyllabusController.listArchivedSyllabus`](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L71) | `{ items: { id: string; createdAt: Date; updatedAt: Date; del…; pagination: { page: number; limit: number; total: number; total… } &#124; { items: { id: string; createdAt: Date; updatedAt: Date; del…; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogCourseSyllabusController.listSyllabus`](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L81) | `{ items: { id: string; createdAt: Date; updatedAt: Date; del…; pagination: { page: number; limit: number; total: number; total… } &#124; { items: { id: string; createdAt: Date; updatedAt: Date; del…; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogCourseSyllabusController.archivedDetail`](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L91) | `{ id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; position: number; activePosition: number &#124; null; moduleId: string } &#124; { id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; planId: string &#124; null; updatedById: string &#124; null; deletedById: string &#124; null; position: number; planSlot: string &#124; null; courseId: string; activePosition: number &#124; null }` |
| [`CatalogCourseSyllabusController.detail`](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L102) | `{ id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; position: number; activePosition: number &#124; null; moduleId: string } &#124; { id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; planId: string &#124; null; updatedById: string &#124; null; deletedById: string &#124; null; position: number; planSlot: string &#124; null; courseId: string; activePosition: number &#124; null }` |
| [`CatalogCourseSyllabusController.createSyllabusItem`](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L113) | `{ id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; position: number; activePosition: number &#124; null; moduleId: string } &#124; { id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; planId: string &#124; null; updatedById: string &#124; null; deletedById: string &#124; null; position: number; planSlot: string &#124; null; courseId: string; activePosition: number &#124; null }` |
| [`CatalogCourseSyllabusController.reorderSyllabus`](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L123) | `{ ids: string[]; }` |
| [`CatalogCourseSyllabusController.updateSyllabusItem`](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L133) | `{ id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; position: number; activePosition: number &#124; null; moduleId: string } &#124; { id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; planId: string &#124; null; updatedById: string &#124; null; deletedById: string &#124; null; position: number; planSlot: string &#124; null; courseId: string; activePosition: number &#124; null }` |
| [`CatalogCourseSyllabusController.archiveSyllabusItem`](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L144) | `{ id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; position: number; activePosition: number &#124; null; moduleId: string } &#124; { id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; planId: string &#124; null; updatedById: string &#124; null; deletedById: string &#124; null; position: number; planSlot: string &#124; null; courseId: string; activePosition: number &#124; null }` |
| [`CatalogCourseSyllabusController.restoreSyllabusItem`](../src/modules/catalog/controllers/catalog-course-syllabus.controller.ts#L154) | `{ id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; updatedById: string &#124; null; deletedById: string &#124; null; position: number; activePosition: number &#124; null; moduleId: string } &#124; { id: string; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; description: string &#124; null; title: string; createdById: string; planId: string &#124; null; updatedById: string &#124; null; deletedById: string &#124; null; position: number; planSlot: string &#124; null; courseId: string; activePosition: number &#124; null }` |
| [`CatalogMastersController.list`](../src/modules/catalog/controllers/catalog-masters.controller.ts#L51) | `{ items: { id: string; name: string; status: RecordStatus; c…; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogMastersController.archived`](../src/modules/catalog/controllers/catalog-masters.controller.ts#L62) | `{ items: { id: string; name: string; status: RecordStatus; c…; pagination: { page: number; limit: number; total: number; total… }` |
| [`CatalogMastersController.archivedDetail`](../src/modules/catalog/controllers/catalog-masters.controller.ts#L73) | `{ id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; createdById: string; displayOrder: number; updatedById: string &#124; null; deletedById: string &#124; null; }` |
| [`CatalogMastersController.detail`](../src/modules/catalog/controllers/catalog-masters.controller.ts#L84) | `{ id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; createdById: string; displayOrder: number; updatedById: string &#124; null; deletedById: string &#124; null; }` |
| [`CatalogMastersController.create`](../src/modules/catalog/controllers/catalog-masters.controller.ts#L95) | `{ id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; createdById: string; displayOrder: number; updatedById: string &#124; null; deletedById: string &#124; null; }` |
| [`CatalogMastersController.update`](../src/modules/catalog/controllers/catalog-masters.controller.ts#L106) | `{ id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; createdById: string; displayOrder: number; updatedById: string &#124; null; deletedById: string &#124; null; }` |
| [`CatalogMastersController.status`](../src/modules/catalog/controllers/catalog-masters.controller.ts#L118) | `{ id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; createdById: string; displayOrder: number; updatedById: string &#124; null; deletedById: string &#124; null; }` |
| [`CatalogMastersController.archive`](../src/modules/catalog/controllers/catalog-masters.controller.ts#L130) | `{ id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; createdById: string; displayOrder: number; updatedById: string &#124; null; deletedById: string &#124; null; }` |
| [`CatalogMastersController.restore`](../src/modules/catalog/controllers/catalog-masters.controller.ts#L142) | `{ id: string; name: string; status: RecordStatus; createdAt: Date; updatedAt: Date; deletedAt: Date &#124; null; code: string; description: string &#124; null; createdById: string; displayOrder: number; updatedById: string &#124; null; deletedById: string &#124; null; }` |
| [`SettingsController.experience`](../src/modules/settings/controllers/settings.controller.ts#L20) | `{ timezone: string; locale: string; dateFormat: string; timeFormat: string; displayName: string &#124; null; logoAvailable: boolean; }` |
| [`SettingsController.profile`](../src/modules/settings/controllers/settings.controller.ts#L23) | `{ version: number; configured: boolean; displayName: string &#124; null; legalName: string &#124; null; website: string &#124; null; gstin: string &#124; null; panConfigured: boolean; supplierState: string &#124; null; registrationType: string &#124; null; registrationNumber: string &#124; null; authorizedContact: string &#124; null; authorizedRole: string &#124; null; addresses: { city: string; postalCode: string &#124; null; country:…; contacts: { isPrimary: boolean; channel: string; purpose: str…; logoAvailable: boolean }` |
| [`SettingsController.updateProfile`](../src/modules/settings/controllers/settings.controller.ts#L26) | `{ version: number; configured: boolean; displayName: string &#124; null; legalName: string &#124; null; website: string &#124; null; gstin: string &#124; null; panConfigured: boolean; supplierState: string &#124; null; registrationType: string &#124; null; registrationNumber: string &#124; null; authorizedContact: string &#124; null; authorizedRole: string &#124; null; addresses: { city: string; postalCode: string &#124; null; country:…; contacts: { isPrimary: boolean; channel: string; purpose: str…; logoAvailable: boolean }` |
| [`SettingsController.general`](../src/modules/settings/controllers/settings.controller.ts#L29) | `{ version: number; timezone: string; profileId: number; locale: string; dateFormat: string; timeFormat: string; contactPreference: string &#124; null; officeStart: string &#124; null; officeEnd: string &#124; null } &#124; { version: number; timezone: string; locale: string; dateFormat: string; timeFormat: string; contactPreference: null; officeStart: null; officeEnd: null; }` |
| [`SettingsController.updateGeneral`](../src/modules/settings/controllers/settings.controller.ts#L32) | `{ version: number; timezone: string; profileId: number; locale: string; dateFormat: string; timeFormat: string; contactPreference: string &#124; null; officeStart: string &#124; null; officeEnd: string &#124; null; }` |
| [`SettingsController.finance`](../src/modules/settings/controllers/settings.controller.ts#L35) | `{ version: number; currency: string; fiscalMonth: number; fiscalDay: number; defaultBankId: string &#124; null; defaultTermsId: string &#124; null; advanceMode: string; advanceValue: string &#124; null; moneyScale: number; rounding: string; rateScale: number; }` |
| [`SettingsController.financeUpdate`](../src/modules/settings/controllers/settings.controller.ts#L38) | `{ version: number; currency: string; fiscalMonth: number; fiscalDay: number; defaultBankId: string &#124; null; defaultTermsId: string &#124; null; advanceMode: string; advanceValue: string &#124; null; moneyScale: number; rounding: string; rateScale: number; }` |
| [`SettingsController.banks`](../src/modules/settings/controllers/settings.controller.ts#L41) | `{ items: { id: string; version: number; holder: string; bank: string; branch: string; ifsc: string; accountMask: string; upiConfigured: boolean; status: RecordStatus; }[]; total: number; page: number; limit: number; }` |
| [`SettingsController.bank`](../src/modules/settings/controllers/settings.controller.ts#L46) | `{ id: string; version: number; holder: string; bank: string; branch: string; ifsc: string; accountMask: string; upiConfigured: boolean; status: RecordStatus; }` |
| [`SettingsController.createBank`](../src/modules/settings/controllers/settings.controller.ts#L49) | `{ id: string; version: number; holder: string; bank: string; branch: string; ifsc: string; accountMask: string; upiConfigured: boolean; status: RecordStatus; }` |
| [`SettingsController.updateBank`](../src/modules/settings/controllers/settings.controller.ts#L52) | `{ id: string; version: number; holder: string; bank: string; branch: string; ifsc: string; accountMask: string; upiConfigured: boolean; status: RecordStatus; }` |
| [`SettingsController.methods`](../src/modules/settings/controllers/settings.controller.ts#L57) | `{ items: { id: string; name: string; status: RecordStatus; code: string; description: string &#124; null; version: number; dueDays: number; }[] &#124; { id: string; name: string; status: RecordStatus; code: string; version: number; kind: string; }[]; total: number; page: number; limit: number; }` |
| [`SettingsController.terms`](../src/modules/settings/controllers/settings.controller.ts#L62) | `{ items: { id: string; name: string; status: RecordStatus; code: string; description: string &#124; null; version: number; dueDays: number; }[] &#124; { id: string; name: string; status: RecordStatus; code: string; version: number; kind: string; }[]; total: number; page: number; limit: number; }` |
| [`SettingsController.createMethod`](../src/modules/settings/controllers/settings.controller.ts#L67) | `{ id: string; name: string; status: RecordStatus; code: string; description: string &#124; null; version: number; dueDays: number; } &#124; { id: string; name: string; status: RecordStatus; code: string; version: number; kind: string; }` |
| [`SettingsController.updateMethod`](../src/modules/settings/controllers/settings.controller.ts#L72) | `{ id: string; name: string; status: RecordStatus; code: string; description: string &#124; null; version: number; dueDays: number; } &#124; { id: string; name: string; status: RecordStatus; code: string; version: number; kind: string; }` |
| [`SettingsController.createTerms`](../src/modules/settings/controllers/settings.controller.ts#L77) | `{ id: string; name: string; status: RecordStatus; code: string; description: string &#124; null; version: number; dueDays: number; } &#124; { id: string; name: string; status: RecordStatus; code: string; version: number; kind: string; }` |
| [`SettingsController.updateTerms`](../src/modules/settings/controllers/settings.controller.ts#L82) | `{ id: string; name: string; status: RecordStatus; code: string; description: string &#124; null; version: number; dueDays: number; } &#124; { id: string; name: string; status: RecordStatus; code: string; version: number; kind: string; }` |
| [`SettingsController.codes`](../src/modules/settings/controllers/settings.controller.ts#L87) | `{ items: { id: string; name: string; code: string; classification: string; }[]; total: number; page: number; limit: number; }` |
| [`SettingsController.createCode`](../src/modules/settings/controllers/settings.controller.ts#L92) | `{ id: string; name: string; code: string; classification: string; }` |
| [`SettingsController.versions`](../src/modules/settings/controllers/settings.controller.ts#L95) | `{ items: { effectiveFrom: string; effectiveTo: string &#124; null; cgst: string; sgst: string; igst: string; id: string; status: string; version: number; taxCodeId: string; reference: string; }[]; total: number; page: number; limit: number; }` |
| [`SettingsController.createVersion`](../src/modules/settings/controllers/settings.controller.ts#L101) | `{ effectiveFrom: string; effectiveTo: string &#124; null; cgst: string; sgst: string; igst: string; id: string; status: string; version: number; taxCodeId: string; reference: string; }` |
| [`SettingsController.updateVersion`](../src/modules/settings/controllers/settings.controller.ts#L106) | `{ effectiveFrom: string; effectiveTo: string &#124; null; cgst: string; sgst: string; igst: string; id: string; status: string; version: number; taxCodeId: string; reference: string; }` |
| [`SettingsController.publish`](../src/modules/settings/controllers/settings.controller.ts#L111) | `{ effectiveFrom: string; effectiveTo: string &#124; null; cgst: string; sgst: string; igst: string; id: string; status: string; version: number; taxCodeId: string; reference: string; }` |
| [`SettingsController.retire`](../src/modules/settings/controllers/settings.controller.ts#L117) | `{ effectiveFrom: string; effectiveTo: string &#124; null; cgst: string; sgst: string; igst: string; id: string; status: string; version: number; taxCodeId: string; reference: string; }` |
| [`SettingsController.preview`](../src/modules/settings/controllers/settings.controller.ts#L123) | `{ taxVersionId: string; taxCodeId: string; classification: string; supplyKind: "DOMESTIC" &#124; "EXPORT" &#124; "SEZ"; supplierState: string; placeState: string &#124; null; priceTreatment: unknown; effectiveDate: string; totalRate: string; components: { kind: "CGST" &#124; "SGST" &#124; "IGST"; rate: string; amo…; baseCourseFee: string; discountAmount: string; discountedCourseFee: string; registrationFee: string; taxableAmount: string; taxAmount: string; finalPayableAmount: string; currency: string }` |
| [`SettingsController.audit`](../src/modules/settings/controllers/settings.controller.ts#L127) | `{ items: { id: string; createdAt: Date; action: AuditAction; actorUserId: string &#124; null; newValues: JsonValue; entityType: string; entityId: string &#124; null; }[]; total: number; page: number; limit: number; }` |
| [`SettingsBrandController.list`](../src/modules/settings/controllers/settings-brand.controller.ts#L27) | `{ items: { current: boolean; id: string; originalName: string; scanStatus: MediaScanStatus; }[]; total: number; page: number; limit: number; profileVersion: number; scannerEnabled: boolean; }` |
| [`SettingsBrandController.logo`](../src/modules/settings/controllers/settings-brand.controller.ts#L32) | `StreamableFile` |
| [`SettingsBrandController.shellLogo`](../src/modules/settings/controllers/settings-brand.controller.ts#L40) | `StreamableFile` |
| [`SettingsBrandController.upload`](../src/modules/settings/controllers/settings-brand.controller.ts#L48) | `{ id: string; originalName: string; scanStatus: MediaScanStatus; }` |
| [`SettingsBrandController.promote`](../src/modules/settings/controllers/settings-brand.controller.ts#L53) | `{ id: string; version: number; }` |
| [`SettingsBrandController.rescan`](../src/modules/settings/controllers/settings-brand.controller.ts#L59) | `{ id: string; originalName: string; scanStatus: MediaScanStatus; }` |
| [`DocumentSettingsController.list`](../src/modules/settings/documents/controllers/document-settings.controller.ts#L40) | `{ documentType: NumberedDocumentType; prefix: string; separator: string; padding: number; yearFormat: DocumentYearFormat; resetPolicy: DocumentResetPolicy; fiscalMonth: number &#124; null; fiscalDay: number &#124; null; version: number; configured: boolean; }[]` |
| [`DocumentSettingsController.saveNumbering`](../src/modules/settings/documents/controllers/document-settings.controller.ts#L43) | `{ documentType: NumberedDocumentType; prefix: string; separator: string; padding: number; yearFormat: DocumentYearFormat; resetPolicy: DocumentResetPolicy; fiscalMonth: number &#124; null; fiscalDay: number &#124; null; version: number; configured: boolean; }` |
| [`DocumentSettingsController.preference`](../src/modules/settings/documents/controllers/document-settings.controller.ts#L48) | `{ kind: DocumentPreferenceKind; version: number; paymentTermsId: string &#124; null; terms: string &#124; null; footer: string &#124; null; showBranding: boolean; signatory: string &#124; null; validityDays: number &#124; null; advanceMode: DocumentAdvanceMode &#124; null; advanceValue: string &#124; null; bankAccountId: string &#124; null; taxDisplay: DocumentTaxDisplay &#124; null }` |
| [`DocumentSettingsController.savePreference`](../src/modules/settings/documents/controllers/document-settings.controller.ts#L53) | `{ kind: DocumentPreferenceKind; version: number; paymentTermsId: string &#124; null; terms: string &#124; null; footer: string &#124; null; showBranding: boolean; signatory: string &#124; null; validityDays: number &#124; null; advanceMode: DocumentAdvanceMode &#124; null; advanceValue: string &#124; null; bankAccountId: string &#124; null; taxDisplay: DocumentTaxDisplay &#124; null }` |
| [`DocumentSettingsController.options`](../src/modules/settings/documents/controllers/document-settings.controller.ts#L58) | `{ terms: { id: string; name: string; code: string; description: string &#124; null; dueDays: number; }[]; banks: { id: string; bank: string; accountMask: string; }[]; }` |
| [`DocumentSettingsController.preview`](../src/modules/settings/documents/controllers/document-settings.controller.ts#L61) | `{ profile: { website: string &#124; null; displayName: string &#124; nul…; preferences: { currency: string; paymentTerms: { id: string; nam…; number: string; configured: boolean; businessDate: string; documentType: "QUOTATION" &#124; "PROPOSAL" &#124; "PROJECT" &#124; "INVOICE" &#124; … }` |
| [`QuotationsController.list`](../src/modules/quotations/quotation.controller.ts#L31) | `{ items: { id: string; draftReference: string; number: strin…; total: number; page: number; limit: number; summary: Record<string, { count: number; total: string; }>; statusCounts?: undefined } &#124; { items: { id: string; draftReference: string; number: strin…; total: number; page: number; limit: number; summary: { [k: string]: { count: number; total: string; }; }; statusCounts: Partial<Record<QuotationStatus, number>> }` |
| [`QuotationsController.pending`](../src/modules/quotations/quotation.controller.ts#L34) | `{ items: { id: string; draftReference: string; number: strin…; total: number; page: number; limit: number; summary: Record<string, { count: number; total: string; }>; statusCounts?: undefined } &#124; { items: { id: string; draftReference: string; number: strin…; total: number; page: number; limit: number; summary: { [k: string]: { count: number; total: string; }; }; statusCounts: Partial<Record<QuotationStatus, number>> }` |
| [`QuotationsController.lookup`](../src/modules/quotations/quotation.controller.ts#L37) | `{ id: string; name: string; code: string; }[] &#124; { id: string; userCode: string; name: string; }[] &#124; { id: string; name: string; isPrimary: boolean; }[] &#124; 3 additional variants` |
| [`QuotationsController.create`](../src/modules/quotations/quotation.controller.ts#L40) | `{ terms: { validityDays: number; advance: Advance; finalPaym…; totals: { rounding: { readonly scale: 2; readonly rateScale…; items: ItemInput[]; dealTerms: InputJsonValue &#124; null; id?: undefined; draftReference?: undefined; revision?: undefined; version?: undefined } &#124; { id: string; draftReference: string; revision: number; version: number; terms?: undefined; totals?: undefined; items?: undefined; dealTerms?: undefined; }` |
| [`QuotationsController.preview`](../src/modules/quotations/quotation.controller.ts#L43) | `{ terms: { validityDays: number; advance: Advance; finalPaym…; totals: { rounding: { readonly scale: 2; readonly rateScale…; items: ItemInput[]; dealTerms: InputJsonValue &#124; null; id?: undefined; draftReference?: undefined; revision?: undefined; version?: undefined } &#124; { id: string; draftReference: string; revision: number; version: number; terms?: undefined; totals?: undefined; items?: undefined; dealTerms?: undefined; }` |
| [`QuotationsController.detail`](../src/modules/quotations/quotation.controller.ts#L46) | `{ quotation: { department: { name: string; code: string; }; clie…; customerState: string; revision: { status: QuotationStatus; quotationDate: string; v…; history: { status: QuotationStatus; revision: number; versio…; approvalHistory: never[] &#124; { createdAt: Date; action: string; reason…; activity: never[] &#124; { createdAt: Date; action: string; reason…; issuedRevision: { revision: number; validUntil: Date; } &#124; null; approval: { rule: { id: string; name: string; version: number…; actions: { approve: boolean; reject: boolean; edit: boolean;… }` |
| [`QuotationsController.update`](../src/modules/quotations/quotation.controller.ts#L51) | `{ terms: { validityDays: number; advance: Advance; finalPaym…; totals: { rounding: { readonly scale: 2; readonly rateScale…; items: ItemInput[]; id?: undefined; revision?: undefined; version?: undefined } &#124; { id: string; revision: number; version: number; terms?: undefined; totals?: undefined; items?: undefined; }` |
| [`QuotationsController.previewUpdate`](../src/modules/quotations/quotation.controller.ts#L56) | `{ terms: { validityDays: number; advance: Advance; finalPaym…; totals: { rounding: { readonly scale: 2; readonly rateScale…; items: ItemInput[]; id?: undefined; revision?: undefined; version?: undefined } &#124; { id: string; revision: number; version: number; terms?: undefined; totals?: undefined; items?: undefined; }` |
| [`QuotationsController.transition`](../src/modules/quotations/quotation.controller.ts#L61) | `{ id: string; number: string &#124; null; revision: number; revisionLabel: string; version: number; status: QuotationStatus; issuedAt: Date &#124; null; } &#124; { document: { id: string; state: string; provenance: string; at…; idempotent: boolean; documentId: string &#124; undefined; id: string; number: string &#124; null; revision: number; revisionLabel: string; version: number; status: QuotationStatus; issuedAt: Date &#124; null }` |
| [`QuotationsController.costs`](../src/modules/quotations/quotation.controller.ts#L66) | `{ editable: boolean; version: number; profitability?: { netRevenue: string; estimatedCost: string; estimatedGrossProfit: string; marginPercent: string &#124; null; } &#124; undefined; entries?: { id: string; itemKey: string &#124; null; category: string; description: string; quantity: string; unitCost: string; }[] &#124; undefined; }` |
| [`QuotationsController.saveCosts`](../src/modules/quotations/quotation.controller.ts#L71) | `{ version: number; }` |
| [`QuotationRulesController.list`](../src/modules/quotations/controllers/quotation-rules.controller.ts#L20) | `{ id: string; name: string; updatedAt: Date; description: string &#124; null; version: number; priority: number; updatedById: string; currency: string &#124; null; amount: Decimal &#124; null; discount: Decimal &#124; null; active: boolean; matchMode: string; departmentIds: JsonValue; businessTypes: JsonValue; roleIds: JsonValue; }[]` |
| [`QuotationRulesController.lookups`](../src/modules/quotations/controllers/quotation-rules.controller.ts#L22) | `{ roles: { id: string; name: string; }[]; departments: { id: string; name: string; }[]; }` |
| [`QuotationRulesController.create`](../src/modules/quotations/controllers/quotation-rules.controller.ts#L24) | `{ id: string; name: string; updatedAt: Date; description: string &#124; null; version: number; priority: number; updatedById: string; currency: string &#124; null; amount: Decimal &#124; null; discount: Decimal &#124; null; active: boolean; matchMode: string; departmentIds: JsonValue; businessTypes: JsonValue; roleIds: JsonValue; }` |
| [`QuotationRulesController.update`](../src/modules/quotations/controllers/quotation-rules.controller.ts#L26) | `{ id: string; name: string; updatedAt: Date; description: string &#124; null; version: number; priority: number; updatedById: string; currency: string &#124; null; amount: Decimal &#124; null; discount: Decimal &#124; null; active: boolean; matchMode: string; departmentIds: JsonValue; businessTypes: JsonValue; roleIds: JsonValue; }` |
| [`QuotationRulesController.preview`](../src/modules/quotations/controllers/quotation-rules.controller.ts#L30) | `{ rule: { id: string; name: string; version: number; priority: number; amount: string &#124; null; currency: string &#124; null; discount: string &#124; null; mode: string; departmentIds: string[]; businessTypes: string[]; roleIds: string[]; } &#124; null; amountBasis: string; }` |
| [`QuotationDocumentsController.status`](../src/modules/quotations/controllers/quotation-documents.controller.ts#L43) | `{ id: string; state: string; provenance: string; attempts: number; renderedAt: Date &#124; null; sha256: string &#124; null; templateVersion: { version: number; templateId: string; }; } &#124; null` |
| [`QuotationDocumentsController.download`](../src/modules/quotations/controllers/quotation-documents.controller.ts#L49) | `StreamableFile` |
| [`QuotationDocumentsController.preview`](../src/modules/quotations/controllers/quotation-documents.controller.ts#L57) | `StreamableFile` |
| [`QuotationDocumentsController.render`](../src/modules/quotations/controllers/quotation-documents.controller.ts#L70) | `{ id: string; state: string; provenance: string; attempts: number; renderedAt: Date &#124; null; sha256: string &#124; null; templateVersion: { version: number; templateId: string; }; }` |
| [`DocumentTemplatesController.list`](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L19) | `{ templates: ({ versions: { id: string; version: number; templat…; system: { id: string; name: string; documentType: "QUOTATIO…; defaultId: string }` |
| [`DocumentTemplatesController.choices`](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L22) | `{ items: { id: string; name: string; }[]; defaultId: string; }` |
| [`DocumentTemplatesController.create`](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L25) | `{ id: string; name: string; createdAt: Date; updatedAt: Date; description: string &#124; null; archivedAt: Date &#124; null; version: number; documentType: DocumentType; active: boolean; }` |
| [`DocumentTemplatesController.systemDefault`](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L28) | `{ defaultId: string; }` |
| [`DocumentTemplatesController.preview`](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L31) | `StreamableFile` |
| [`DocumentTemplatesController.change`](../src/modules/commercial-documents/controllers/document-templates.controller.ts#L43) | `{ id: string; name: string; createdAt: Date; updatedAt: Date; description: string &#124; null; archivedAt: Date &#124; null; version: number; documentType: DocumentType; active: boolean; }` |
| [`ProposalsController.list`](../src/modules/proposals/controllers/proposals.controller.ts#L22) | `{ items: { id: string; subject: string; revision: number; re…; page: number; limit: number; total: number }` |
| [`ProposalsController.lookup`](../src/modules/proposals/controllers/proposals.controller.ts#L24) | `{ id: string; name: string; }[]` |
| [`ProposalsController.outlines`](../src/modules/proposals/controllers/proposals.controller.ts#L26) | `{ software: readonly ["Introduction", "Project objectives", "Sc…; website: readonly ["Introduction", "Objectives", "Site struc…; mobile: readonly ["Introduction", "Objectives", "Supported …; erp: readonly ["Introduction", "Business objectives", "M…; maintenance: readonly ["Introduction", "Supported systems", "Mai…; training: readonly ["Introduction", "Learning objectives", "A… }` |
| [`ProposalsController.detail`](../src/modules/proposals/controllers/proposals.controller.ts#L28) | `{ currentRevision: { id: string; revision: number; revisionLabel: stri…; history: { id: string; status: string; revision: number; ver…; document: { id: string; state: string; provenance: string; at…; attachments: { id: string; media: { originalName: string; scanSt…; number: string &#124; null; id: string; createdAt: Date; updatedAt: Date; departmentId: string; createdById: string; draftReference: string; clientId: string; dealId: string &#124; null; assignedToId: string &#124; null; quotationRevisionId: string &#124; null }` |
| [`ProposalsController.create`](../src/modules/proposals/controllers/proposals.controller.ts#L32) | `{ id: string; draftReference: string; currentRevision: { id: string; revision: number; revisionLabel: string; version: number; status: string; issuedAt: Date &#124; null; }; }` |
| [`ProposalsController.save`](../src/modules/proposals/controllers/proposals.controller.ts#L34) | `{ id: string; revision: number; revisionLabel: string; version: number; status: string; issuedAt: Date &#124; null; }` |
| [`ProposalsController.action`](../src/modules/proposals/controllers/proposals.controller.ts#L38) | `{ doc: { id: string; state: string; provenance: string; at…; number: string &#124; null; id: string; revision: number; revisionLabel: string; version: number; status: string; issuedAt: Date &#124; null }` |
| [`ProposalsController.download`](../src/modules/proposals/controllers/proposals.controller.ts#L41) | `StreamableFile &#124; { id: string; state: string; provenance: string; attempts: number; renderedAt: Date &#124; null; sha256: string &#124; null; templateVersion: { version: number; templateId: string; }; }` |
| [`ProposalsController.render`](../src/modules/proposals/controllers/proposals.controller.ts#L46) | `StreamableFile &#124; { id: string; state: string; provenance: string; attempts: number; renderedAt: Date &#124; null; sha256: string &#124; null; templateVersion: { version: number; templateId: string; }; }` |
| [`ProposalAttachmentsController.upload`](../src/modules/proposals/controllers/proposal-attachments.controller.ts#L25) | `{ id: string; media: { originalName: string; scanStatus: MediaScanStatus; }; }` |
| [`ProposalAttachmentsController.download`](../src/modules/proposals/controllers/proposal-attachments.controller.ts#L55) | `StreamableFile` |
| [`ProjectsController.list`](../src/modules/projects/controllers/projects.controller.ts#L26) | `{ items: { workType: string; number: string &#124; null; id: stri…; page: number; limit: number; total: number }` |
| [`ProjectsController.create`](../src/modules/projects/controllers/projects.controller.ts#L29) | `{ workType: string; number: string &#124; null; id: string; name: string; status: ProjectStatus; createdAt: Date; updatedAt: Date; description: string &#124; null; notes: string &#124; null; departmentId: string; version: number; priority: TaskPriority; category: string &#124; null; estimatedHours: Decimal &#124; null; createdById: string; plannedStart: Date &#124; null; plannedEnd: Date &#124; null; actualStart: Date &#124; null ; 12 more fields }` |
| [`ProjectsController.summary`](../src/modules/projects/controllers/projects.controller.ts#L32) | `{ counts: { total: number; states: { [k: string]: number; }; …; milestones: never[] &#124; { id: string; name: string; project: { id…; pendingReviews: number &#124; null; timers: number &#124; null; pendingApprovals: number &#124; null; awaitingCustomer: number &#124; null; activity: never[] &#124; { id: string; name: string; status: Proje…; training: (PickEnumerable<TrainingBatchGroupByOutputType, ("s… }` |
| [`ProjectsController.presets`](../src/modules/projects/controllers/projects.controller.ts#L35) | `string[]` |
| [`ProjectsController.lookup`](../src/modules/projects/controllers/projects.controller.ts#L38) | `{ id: string; name: string; code: string; }[] &#124; { id: string; userCode: string; name: string; }[] &#124; { id: string; code: string; displayName: string; }[] &#124; 2 additional variants` |
| [`ProjectsController.history`](../src/modules/projects/controllers/projects.controller.ts#L44) | `{ items: { id: string; createdAt: Date; action: AuditAction; actorUserId: string &#124; null; newValues: JsonValue; entityType: string; }[]; total: number; page: number; limit: number; }` |
| [`ProjectsController.detail`](../src/modules/projects/controllers/projects.controller.ts#L49) | `{ progress: number; members: ({ department: { id: string; name: string; code: st…; milestones: ({ dependencies: { requiresId: string; }[]; } & { i…; deliverables: ({ revisions: { id: string; status: ExecutionReview…; dependencies: { number: string &#124; null; id: string; name: string; …; client: { id: string; displayName: string; }; department: { id: string; name: string; code: string; }; manager: { id: string; userCode: string; name: string; }; responsible: { id: string; userCode: string; name: string; } &#124; null; workType: string; number: string &#124; null; id: string; name: string; status: ProjectStatus; createdAt: Date; updatedAt: Date; description: string &#124; null; notes: string &#124; null ; 21 more fields }` |
| [`ProjectsController.update`](../src/modules/projects/controllers/projects.controller.ts#L52) | `{ workType: string; number: string &#124; null; id: string; name: string; status: ProjectStatus; createdAt: Date; updatedAt: Date; description: string &#124; null; notes: string &#124; null; departmentId: string; version: number; priority: TaskPriority; category: string &#124; null; estimatedHours: Decimal &#124; null; createdById: string; plannedStart: Date &#124; null; plannedEnd: Date &#124; null; actualStart: Date &#124; null ; 12 more fields }` |
| [`ProjectsController.commercial`](../src/modules/projects/controllers/projects.controller.ts#L57) | `{ source: ProjectSourceType; currency: string; agreement: JsonValue; allocations: { id: string; createdAt: Date; projectId: string; c…; agreementAllocation: { total: string; allocated: string; unallocated: st…; acceptedChanges: { snapshot: JsonValue; confirmedAt: Date; orderId: …; netProjectRevenue: string }` |
| [`ProjectsController.costs`](../src/modules/projects/controllers/projects.controller.ts#L60) | `{ estimate: { projectLineEstimate: string &#124; null; sharedAgreeme…; expenses: ({ documents: { id: string; media: { originalName: …; currency: string; revenue: string &#124; undefined; plannedCost: string &#124; null; approvedHours: string; knownLabor: string; unknownCosts: number; knownCosts: string; profit: string &#124; null; marginPercent: string &#124; null }` |
| [`ProjectsController.estimate`](../src/modules/projects/controllers/projects.controller.ts#L63) | `{ version: number; plannedCost: Decimal &#124; null; }` |
| [`ProjectsController.expense`](../src/modules/projects/controllers/projects.controller.ts#L68) | `{ id: string; description: string; projectId: string; milestoneId: string &#124; null; category: string; createdById: string; currency: string; amount: Decimal; reference: string &#124; null; spentOn: Date; }` |
| [`ProjectsController.transition`](../src/modules/projects/controllers/projects.controller.ts#L73) | `{ id: string; status: "COMPLETED" &#124; "CANCELLED" &#124; "IN_PROGRESS" &#124; "ON_HOLD" &#124; "IN_REVIEW" &#124; "DRAFT" &#124; "PLANNED" &#124; "CLOSED"; number: string &#124; null; version: number; }` |
| [`ProjectsController.progress`](../src/modules/projects/controllers/projects.controller.ts#L78) | `{ id: string; progress: number; version: number; }` |
| [`ProjectsController.addMember`](../src/modules/projects/controllers/projects.controller.ts#L83) | `{ id: string; createdAt: Date; role: string; departmentId: string; endedAt: Date &#124; null; projectId: string; estimatedHours: Decimal &#124; null; activeSlot: number &#124; null; employeeId: string; startOn: Date; endOn: Date &#124; null; }` |
| [`ProjectsController.endMember`](../src/modules/projects/controllers/projects.controller.ts#L88) | `{ id: string; createdAt: Date; role: string; departmentId: string; endedAt: Date &#124; null; projectId: string; estimatedHours: Decimal &#124; null; activeSlot: number &#124; null; employeeId: string; startOn: Date; endOn: Date &#124; null; }` |
| [`ProjectsController.addMilestone`](../src/modules/projects/controllers/projects.controller.ts#L93) | `{ id: string; name: string; status: string; description: string &#124; null; version: number; projectId: string; progress: number; estimatedHours: Decimal &#124; null; plannedStart: Date &#124; null; plannedEnd: Date &#124; null; actualStart: Date &#124; null; actualEnd: Date &#124; null; displayOrder: number; responsibleId: string &#124; null; required: boolean; criteria: string &#124; null; weight: Decimal }` |
| [`ProjectsController.editMilestone`](../src/modules/projects/controllers/projects.controller.ts#L98) | `{ id: string; name: string; status: string; description: string &#124; null; version: number; projectId: string; progress: number; estimatedHours: Decimal &#124; null; plannedStart: Date &#124; null; plannedEnd: Date &#124; null; actualStart: Date &#124; null; actualEnd: Date &#124; null; displayOrder: number; responsibleId: string &#124; null; required: boolean; criteria: string &#124; null; weight: Decimal }` |
| [`ProjectsController.importPresets`](../src/modules/projects/controllers/projects.controller.ts#L103) | `{ id: string; name: string; status: string; description: string &#124; null; version: number; projectId: string; progress: number; estimatedHours: Decimal &#124; null; plannedStart: Date &#124; null; plannedEnd: Date &#124; null; actualStart: Date &#124; null; actualEnd: Date &#124; null; displayOrder: number; responsibleId: string &#124; null; required: boolean; criteria: string &#124; null; weight: Decimal }[]` |
| [`ProjectsController.dependency`](../src/modules/projects/controllers/projects.controller.ts#L108) | `{ projectId: string; milestoneId: string &#124; undefined; requiresId: string; action: "ADD" &#124; "REMOVE"; }` |
| [`ProjectsController.milestoneDependency`](../src/modules/projects/controllers/projects.controller.ts#L113) | `{ projectId: string; milestoneId: string &#124; undefined; requiresId: string; action: "ADD" &#124; "REMOVE"; }` |
| [`ProjectsController.addDeliverable`](../src/modules/projects/controllers/projects.controller.ts#L118) | `{ id: string; status: ExecutionReviewStatus; description: string &#124; null; version: number; projectId: string; milestoneId: string &#124; null; title: string; responsibleId: string &#124; null; required: boolean; plannedOn: Date &#124; null; }` |
| [`ProjectsController.editDeliverable`](../src/modules/projects/controllers/projects.controller.ts#L123) | `{ id: string; status: ExecutionReviewStatus; description: string &#124; null; version: number; projectId: string; milestoneId: string &#124; null; title: string; responsibleId: string &#124; null; required: boolean; plannedOn: Date &#124; null; }` |
| [`ProjectsController.submit`](../src/modules/projects/controllers/projects.controller.ts#L128) | `{ id: string; status: ExecutionReviewStatus; revision: number; notes: string &#124; null; reviewedAt: Date &#124; null; submittedAt: Date; reviewedById: string &#124; null; deliverableId: string; evidence: string; submittedById: string; }` |
| [`ProjectsController.review`](../src/modules/projects/controllers/projects.controller.ts#L133) | `{ id: string; status: ExecutionReviewStatus; revision: number; notes: string &#124; null; reviewedAt: Date &#124; null; submittedAt: Date; reviewedById: string &#124; null; deliverableId: string; evidence: string; submittedById: string; }` |
| [`WorkLogsController.list`](../src/modules/projects/controllers/work-logs.controller.ts#L18) | `{ items: { employee: { id: string; userCode: string; name: s…; total: number; page: number; limit: number; summary: (PickEnumerable<WorkLogGroupByOutputType, "status"[… }` |
| [`WorkLogsController.pending`](../src/modules/projects/controllers/work-logs.controller.ts#L21) | `{ items: { employee: { id: string; userCode: string; name: s…; total: number; page: number; limit: number; summary: (PickEnumerable<WorkLogGroupByOutputType, "status"[… }` |
| [`WorkLogsController.active`](../src/modules/projects/controllers/work-logs.controller.ts#L24) | `{ runningSince: Date; id: string; status: ExecutionReviewStatus; createdAt: Date; updatedAt: Date; description: string; departmentId: string; version: number; reviewedAt: Date &#124; null; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null; batchId: string &#124; null; sessionId: string &#124; null; topicId: string &#124; null; placementId: string &#124; null; activityId: string &#124; null; workType: ExecutionWorkType; projectId: string &#124; null ; 9 more fields }[]` |
| [`WorkLogsController.start`](../src/modules/projects/controllers/work-logs.controller.ts#L27) | `{ id: string; status: ExecutionReviewStatus; createdAt: Date; updatedAt: Date; description: string; departmentId: string; version: number; reviewedAt: Date &#124; null; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null; batchId: string &#124; null; sessionId: string &#124; null; topicId: string &#124; null; placementId: string &#124; null; activityId: string &#124; null; workType: ExecutionWorkType; projectId: string &#124; null; milestoneId: string &#124; null ; 8 more fields }` |
| [`WorkLogsController.rate`](../src/modules/projects/controllers/work-logs.controller.ts#L30) | `{ id: string; createdAt: Date; currency: string; employeeId: string; amount: Decimal; effectiveOn: Date; }` |
| [`WorkLogsController.rates`](../src/modules/projects/controllers/work-logs.controller.ts#L33) | `{ id: string; createdAt: Date; currency: string; employeeId: string; amount: Decimal; effectiveOn: Date; }[]` |
| [`WorkLogsController.create`](../src/modules/projects/controllers/work-logs.controller.ts#L38) | `{ id: string; status: ExecutionReviewStatus; createdAt: Date; updatedAt: Date; description: string; departmentId: string; version: number; reviewedAt: Date &#124; null; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null; batchId: string &#124; null; sessionId: string &#124; null; topicId: string &#124; null; placementId: string &#124; null; activityId: string &#124; null; workType: ExecutionWorkType; projectId: string &#124; null; milestoneId: string &#124; null ; 8 more fields }` |
| [`WorkLogsController.edit`](../src/modules/projects/controllers/work-logs.controller.ts#L41) | `{ id: string; status: ExecutionReviewStatus; createdAt: Date; updatedAt: Date; description: string; departmentId: string; version: number; reviewedAt: Date &#124; null; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null; batchId: string &#124; null; sessionId: string &#124; null; topicId: string &#124; null; placementId: string &#124; null; activityId: string &#124; null; workType: ExecutionWorkType; projectId: string &#124; null; milestoneId: string &#124; null ; 8 more fields }` |
| [`WorkLogsController.submit`](../src/modules/projects/controllers/work-logs.controller.ts#L46) | `{ id: string; status: ExecutionReviewStatus; createdAt: Date; updatedAt: Date; description: string; departmentId: string; version: number; reviewedAt: Date &#124; null; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null; batchId: string &#124; null; sessionId: string &#124; null; topicId: string &#124; null; placementId: string &#124; null; activityId: string &#124; null; workType: ExecutionWorkType; projectId: string &#124; null; milestoneId: string &#124; null ; 8 more fields }` |
| [`WorkLogsController.review`](../src/modules/projects/controllers/work-logs.controller.ts#L51) | `{ id: string; status: ExecutionReviewStatus; createdAt: Date; updatedAt: Date; description: string; departmentId: string; version: number; reviewedAt: Date &#124; null; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null; batchId: string &#124; null; sessionId: string &#124; null; topicId: string &#124; null; placementId: string &#124; null; activityId: string &#124; null; workType: ExecutionWorkType; projectId: string &#124; null; milestoneId: string &#124; null ; 8 more fields }` |
| [`WorkLogsController.correct`](../src/modules/projects/controllers/work-logs.controller.ts#L56) | `{ id: string; status: ExecutionReviewStatus; createdAt: Date; updatedAt: Date; description: string; departmentId: string; version: number; reviewedAt: Date &#124; null; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null; batchId: string &#124; null; sessionId: string &#124; null; topicId: string &#124; null; placementId: string &#124; null; activityId: string &#124; null; workType: ExecutionWorkType; projectId: string &#124; null; milestoneId: string &#124; null ; 8 more fields }` |
| [`WorkLogsController.reconcile`](../src/modules/projects/controllers/work-logs.controller.ts#L61) | `{ id: string; status: ExecutionReviewStatus; createdAt: Date; updatedAt: Date; description: string; departmentId: string; version: number; reviewedAt: Date &#124; null; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null; batchId: string &#124; null; sessionId: string &#124; null; topicId: string &#124; null; placementId: string &#124; null; activityId: string &#124; null; workType: ExecutionWorkType; projectId: string &#124; null; milestoneId: string &#124; null ; 8 more fields }` |
| [`WorkLogsController.timer`](../src/modules/projects/controllers/work-logs.controller.ts#L66) | `{ id: string; status: ExecutionReviewStatus; createdAt: Date; updatedAt: Date; description: string; departmentId: string; version: number; reviewedAt: Date &#124; null; trainingKind: TrainingKind &#124; null; offeringId: string &#124; null; batchId: string &#124; null; sessionId: string &#124; null; topicId: string &#124; null; placementId: string &#124; null; activityId: string &#124; null; workType: ExecutionWorkType; projectId: string &#124; null; milestoneId: string &#124; null ; 8 more fields }` |
| [`ProjectDocumentsController.list`](../src/modules/projects/controllers/project-documents.controller.ts#L24) | `({ media: { createdAt: Date; originalName: string; checksumSha256: string &#124; null; scanStatus: MediaScanStatus; }; } & { id: string; projectId: string; mediaId: string; deliverableId: string &#124; null; expenseId: string &#124; null; })[]` |
| [`ProjectDocumentsController.upload`](../src/modules/projects/controllers/project-documents.controller.ts#L33) | `{ media: { createdAt: Date; originalName: string; checksumSha256: string &#124; null; scanStatus: MediaScanStatus; }; } & { id: string; projectId: string; mediaId: string; deliverableId: string &#124; null; expenseId: string &#124; null; }` |
| [`ProjectDocumentsController.uploadDeliverable`](../src/modules/projects/controllers/project-documents.controller.ts#L40) | `{ media: { createdAt: Date; originalName: string; checksumSha256: string &#124; null; scanStatus: MediaScanStatus; }; } & { id: string; projectId: string; mediaId: string; deliverableId: string &#124; null; expenseId: string &#124; null; }` |
| [`ProjectDocumentsController.uploadExpense`](../src/modules/projects/controllers/project-documents.controller.ts#L48) | `{ media: { createdAt: Date; originalName: string; checksumSha256: string &#124; null; scanStatus: MediaScanStatus; }; } & { id: string; projectId: string; mediaId: string; deliverableId: string &#124; null; expenseId: string &#124; null; }` |
| [`ProjectDocumentsController.download`](../src/modules/projects/controllers/project-documents.controller.ts#L56) | `StreamableFile` |
| [`TrainingBatchesController.list`](../src/modules/training/controllers/training-batches.controller.ts#L23) | `{ items: { enrolled: number; available: number; coordinator:…; total: number; overview: (PickEnumerable<TrainingBatchGroupByOutputType, "st…; page: number; limit: number }` |
| [`TrainingBatchesController.create`](../src/modules/training/controllers/training-batches.controller.ts#L28) | `{ id: string; name: string; status: TrainingBatchStatus; createdAt: Date; updatedAt: Date; code: string; departmentId: string; version: number; offeringId: string; createdById: string; kind: TrainingKind; planId: string &#124; null; coordinatorId: string; individual: boolean; capacity: number; deliveryMode: DeliveryMode; location: string &#124; null; timezone: string ; 13 more fields }` |
| [`TrainingBatchesController.detail`](../src/modules/training/controllers/training-batches.controller.ts#L33) | `{ trainers: ({ employee: { id: string; userCode: string; name: …; coordinator: { id: string; userCode: string; name: string; } &#124; null; enrolled: number; available: number; capabilities: { [k: string]: boolean; }; id: string; name: string; status: TrainingBatchStatus; createdAt: Date; updatedAt: Date; code: string; departmentId: string; version: number; offeringId: string; createdById: string; kind: TrainingKind; planId: string &#124; null; coordinatorId: string ; 18 more fields }` |
| [`TrainingBatchesController.update`](../src/modules/training/controllers/training-batches.controller.ts#L38) | `{ id: string; name: string; status: TrainingBatchStatus; createdAt: Date; updatedAt: Date; code: string; departmentId: string; version: number; offeringId: string; createdById: string; kind: TrainingKind; planId: string &#124; null; coordinatorId: string; individual: boolean; capacity: number; deliveryMode: DeliveryMode; location: string &#124; null; timezone: string ; 13 more fields }` |
| [`TrainingBatchesController.lifecycle`](../src/modules/training/controllers/training-batches.controller.ts#L43) | `{ id: string; name: string; status: TrainingBatchStatus; createdAt: Date; updatedAt: Date; code: string; departmentId: string; version: number; offeringId: string; createdById: string; kind: TrainingKind; planId: string &#124; null; coordinatorId: string; individual: boolean; capacity: number; deliveryMode: DeliveryMode; location: string &#124; null; timezone: string ; 13 more fields }` |
| [`TrainingBatchesController.trainers`](../src/modules/training/controllers/training-batches.controller.ts#L48) | `{ trainerIds: string[]; }` |
| [`TrainingBatchesController.history`](../src/modules/training/controllers/training-batches.controller.ts#L53) | `{ items: { id: string; createdAt: Date; actorUserId: string &#124; null; newValues: JsonValue; }[]; total: number; page: number; limit: number; }` |
| [`TrainingBatchesController.enrollments`](../src/modules/training/controllers/training-batches.controller.ts#L58) | `{ items: { effectiveEnd: Date; enrollment: { result: Trainin…; total: number; page: number; limit: number }` |
| [`TrainingBatchesController.createEnrollment`](../src/modules/training/controllers/training-batches.controller.ts#L63) | `{ id: string; replayed: boolean; placementId?: undefined; } &#124; { id: string; placementId: string; replayed?: undefined; }` |
| [`TrainingBatchesController.participant`](../src/modules/training/controllers/training-batches.controller.ts#L68) | `{ id: string; name: string; email: string &#124; null; phone: string &#124; null; createdAt: Date; updatedAt: Date; notes: string &#124; null; createdById: string; }` |
| [`TrainingBatchesController.editProfile`](../src/modules/training/controllers/training-batches.controller.ts#L73) | `{ id: string; name: string; email: string &#124; null; phone: string &#124; null; createdAt: Date; updatedAt: Date; notes: string &#124; null; createdById: string; }` |
| [`TrainingBatchesController.commercial`](../src/modules/training/controllers/training-batches.controller.ts#L78) | `{ source: ProjectSourceType; clientId: string; dealId: string &#124; null; acceptanceId: string &#124; null; financialType: InternshipFinancialType &#124; null; currency: string; net: Decimal; tax: Decimal; total: Decimal; agreement: unknown; proposedAdditionalTerms: { id: string; kind: TrainingChangeKind; effectiveOn… }` |
| [`TrainingBatchesController.change`](../src/modules/training/controllers/training-batches.controller.ts#L83) | `{ id: string; }` |
| [`TrainingBatchesController.sessions`](../src/modules/training/controllers/training-batches.controller.ts#L88) | `{ items: ({ trainers: ({ employee: { id: string; userCode: s…; rules: { id: string; createdAt: Date; startTime: string; e…; total: number; page: number; limit: number; timezone: string }` |
| [`TrainingBatchesController.session`](../src/modules/training/controllers/training-batches.controller.ts#L93) | `{ trainers: ({ employee: { id: string; userCode: string; name: …; topic: { id: string; title: string; } &#124; null; id: string; status: TrainingSessionStatus; createdAt: Date; version: number; batchId: string; topicId: string &#124; null; title: string; location: string &#124; null; ruleId: string &#124; null; occurrenceOn: Date &#124; null; startsAt: Date; endsAt: Date; localDay: Date }` |
| [`TrainingBatchesController.editSession`](../src/modules/training/controllers/training-batches.controller.ts#L98) | `{ trainers: ({ employee: { id: string; userCode: string; name: …; topic: { id: string; title: string; } &#124; null; id: string; status: TrainingSessionStatus; createdAt: Date; version: number; batchId: string; topicId: string &#124; null; title: string; location: string &#124; null; ruleId: string &#124; null; occurrenceOn: Date &#124; null; startsAt: Date; endsAt: Date; localDay: Date }` |
| [`TrainingBatchesController.sessionStatus`](../src/modules/training/controllers/training-batches.controller.ts#L103) | `{ trainers: ({ employee: { id: string; userCode: string; name: …; topic: { id: string; title: string; } &#124; null; id: string; status: TrainingSessionStatus; createdAt: Date; version: number; batchId: string; topicId: string &#124; null; title: string; location: string &#124; null; ruleId: string &#124; null; occurrenceOn: Date &#124; null; startsAt: Date; endsAt: Date; localDay: Date }` |
| [`TrainingBatchesController.rule`](../src/modules/training/controllers/training-batches.controller.ts#L108) | `{ rule: { id: string; createdAt: Date; startTime: string; endTime: string; batchId: string; topicId: string &#124; null; title: string; location: string &#124; null; timezone: string; startsOn: Date; endsOn: Date; active: boolean; trainerIds: JsonValue; weekdays: JsonValue; }; generated: number; }` |
| [`TrainingBatchesController.ruleAction`](../src/modules/training/controllers/training-batches.controller.ts#L113) | `{ generated: number; }` |
| [`TrainingOperationsController.attendance`](../src/modules/training/controllers/training-operations.controller.ts#L22) | `{ marks: { id: string; status: TrainingAttendanceStatus; upd…; total: number; page: number; limit: number; summaries: { percent: number &#124; null; expected: number; unmarke…; basis: TrainingAttendanceBasis; aggregate: { percent: number &#124; null; PRESENT: number; ABSENT: … }` |
| [`TrainingOperationsController.mark`](../src/modules/training/controllers/training-operations.controller.ts#L27) | `{ count: number; }` |
| [`TrainingOperationsController.learningDetail`](../src/modules/training/controllers/training-operations.controller.ts#L32) | `{ topics: { id: string; description: string &#124; null; batchId: …; activities: { id: string; createdAt: Date; batchId: string; top…; assessments: { id: string; createdAt: Date; batchId: string; tit…; submissions: never[] &#124; { id: string; status: TrainingSubmissionS…; evaluations: never[] &#124; { id: string; updatedAt: Date; batchId: s… }` |
| [`TrainingOperationsController.topic`](../src/modules/training/controllers/training-operations.controller.ts#L37) | `{ id: string; description: string &#124; null; batchId: string; title: string; moduleTitle: string; position: number; coveredAt: Date &#124; null; coveredById: string &#124; null; }` |
| [`TrainingOperationsController.activity`](../src/modules/training/controllers/training-operations.controller.ts#L42) | `{ id: string; createdAt: Date; batchId: string; topicId: string &#124; null; title: string; kind: TrainingActivityKind; instructions: string; required: boolean; dueOn: Date &#124; null; supervisionTaskId: string &#124; null; }` |
| [`TrainingOperationsController.submission`](../src/modules/training/controllers/training-operations.controller.ts#L47) | `{ id: string; status: TrainingSubmissionStatus; updatedAt: Date; batchId: string; placementId: string; activityId: string; feedback: string &#124; null; reviewedById: string &#124; null; evidence: string &#124; null; }` |
| [`TrainingOperationsController.assessment`](../src/modules/training/controllers/training-operations.controller.ts#L52) | `{ id: string; createdAt: Date; batchId: string; title: string; required: boolean; maximum: Decimal; }` |
| [`TrainingOperationsController.evaluation`](../src/modules/training/controllers/training-operations.controller.ts#L57) | `{ id: string; updatedAt: Date; batchId: string; placementId: string; feedback: string &#124; null; marks: Decimal; assessmentId: string; grade: string &#124; null; evaluatedOn: Date; evaluatorId: string; }` |
| [`TrainingOperationsController.progressSummary`](../src/modules/training/controllers/training-operations.controller.ts#L62) | `{ items: { attendance: { percent: number &#124; null; expected: n…; total: number; page: number; limit: number; batch: { completed: number; passed: number; } }` |
| [`TrainingOperationsController.finish`](../src/modules/training/controllers/training-operations.controller.ts#L67) | `{ id: string; completedOn: Date; result: "FAILED" &#124; "PASSED"; certificateEligible: boolean; }` |
| [`TrainingOperationsController.stipendDetails`](../src/modules/training/controllers/training-operations.controller.ts#L72) | `{ amount: Decimal &#124; null; currency: string; frequency: StipendFrequency &#124; null; conditions: string &#124; null; startsOn: Date; endsOn: Date; items: { payable: string; adjustments: { id: string; creat…; policies: { id: string; createdAt: Date; reason: string; mini… }` |
| [`TrainingOperationsController.policy`](../src/modules/training/controllers/training-operations.controller.ts#L77) | `{ id: string; createdAt: Date; reason: string; minimumAttendance: number; enrollmentId: string; startsOn: Date; eligible: boolean; approvedById: string; conditions: string; }` |
| [`TrainingOperationsController.calculate`](../src/modules/training/controllers/training-operations.controller.ts#L82) | `{ id: string; status: TrainingStipendStatus; createdAt: Date; updatedAt: Date; currency: string; enrollmentId: string; amount: Decimal; approvedById: string &#124; null; periodStart: Date; periodEnd: Date; policyId: string &#124; null; decisionReason: string &#124; null; }` |
| [`TrainingOperationsController.decision`](../src/modules/training/controllers/training-operations.controller.ts#L87) | `{ id: string; createdAt: Date; reason: string; amount: Decimal; approvedById: string; stipendId: string; } &#124; { id: string; status: TrainingStipendStatus; createdAt: Date; updatedAt: Date; currency: string; enrollmentId: string; amount: Decimal; approvedById: string &#124; null; periodStart: Date; periodEnd: Date; policyId: string &#124; null; decisionReason: string &#124; null }` |
| [`TrainingQueriesController.lookups`](../src/modules/training/controllers/training-queries.controller.ts#L13) | `{ id: string; name: string; code: string; }[] &#124; { id: string; userCode: string; name: string; }[] &#124; { id: string; code: string; displayName: string; }[] &#124; { id: string; code: string; title: string; }[] &#124; { id: string; name: string &#124; null; lines: { key: string; description: string; }[]; }[]` |
| [`TrainingQueriesController.profiles`](../src/modules/training/controllers/training-queries.controller.ts#L16) | `{ items: { id: string; name: string; email: string &#124; null; phone: string &#124; null; createdAt: Date; updatedAt: Date; notes: string &#124; null; createdById: string; }[]; total: number; page: number; limit: number; }` |
| [`TrainingQueriesController.profile`](../src/modules/training/controllers/training-queries.controller.ts#L19) | `{ profile: { id: string; name: string; email: string &#124; null; p…; placements: ({ enrollment: { result: TrainingResult &#124; null; id:… }` |
| [`TrainingQueriesController.related`](../src/modules/training/controllers/training-queries.controller.ts#L22) | `{ id: string; name: string; status: TrainingBatchStatus; code: string; kind: TrainingKind; plannedStart: Date; plannedEnd: Date; }[]` |
| [`TrainingDocumentsController.list`](../src/modules/training/controllers/training-documents.controller.ts#L23) | `({ media: { createdAt: Date; originalName: string; checksumSha256: string &#124; null; scanStatus: MediaScanStatus; }; } & { id: string; createdAt: Date; batchId: string; createdById: string; mediaId: string; label: string; submissionId: string &#124; null; })[]` |
| [`TrainingDocumentsController.upload`](../src/modules/training/controllers/training-documents.controller.ts#L33) | `{ media: { createdAt: Date; originalName: string; checksumSha256: string &#124; null; scanStatus: MediaScanStatus; }; } & { id: string; createdAt: Date; batchId: string; createdById: string; mediaId: string; label: string; submissionId: string &#124; null; }` |
| [`TrainingDocumentsController.download`](../src/modules/training/controllers/training-documents.controller.ts#L59) | `StreamableFile` |
| [`CommercialEngagementController.list`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L19) | `{ id: string; createdAt: Date; expiresAt: Date; revokedAt: Date &#124; null; capabilities: JsonValue; }[]` |
| [`CommercialEngagementController.create`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L21) | `{ url: string; id: string; createdAt: Date; expiresAt: Date; revokedAt: Date &#124; null; capabilities: JsonValue; }` |
| [`CommercialEngagementController.revoke`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L25) | `{ revoked: boolean; }` |
| [`CommercialEngagementController.communications`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L29) | `{ id: string; createdAt: Date; state: string; completedAt: Date &#124; null; documentId: string; channel: string; actorId: string; subject: string &#124; null; linkId: string &#124; null; recipient: string &#124; null; retryOfId: string &#124; null; }[]` |
| [`CommercialEngagementController.share`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L33) | `{ id: string; state: string; } &#124; { id: string; state: string; link: string; message: string; whatsapp: string; }` |
| [`CommercialEngagementController.preview`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L37) | `{ selected: { schemaVersion: number; number: string; revision: …; configurationHash: string; requiresApproval: boolean; requestState: string &#124; undefined }` |
| [`CommercialEngagementController.accept`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L41) | `{ status: string; reference: string; confirmedAt: Date; acceptedHash: string; } &#124; { status: string; }` |
| [`CommercialEngagementController.respond`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L45) | `{ status: "REJECTED" &#124; "REVISION_REQUESTED"; }` |
| [`CommercialEngagementController.changePreview`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L49) | `{ configurationHash: string; selected: { selectedOptionalKeys: never[]; payment: Record<"a…; requiresApproval: boolean }` |
| [`CommercialEngagementController.changeAccept`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L52) | `{ status: string; reference: string; confirmedAt: Date; acceptedHash: string; channel: string; }` |
| [`CommercialEngagementController.changeResponse`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L57) | `{ status: "REJECTED" &#124; "REVISION_REQUESTED"; }` |
| [`CommercialEngagementController.review`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L62) | `{ requests: { id: string; selection: JsonValue; configuration: …; responses: { id: string; name: string; createdAt: Date; revisi… }` |
| [`CommercialEngagementController.decide`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L66) | `{ state: string; }` |
| [`CommercialEngagementController.evidence`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L71) | `null &#124; { id: string; designation: string &#124; null; notes: string &#124; null; dealId: string &#124; null; confirmedAt: Date; quotationId: string; revisionId: string; documentId: string; acceptedSnapshot: JsonValue; acceptedHash: string; documentHash: string; termsHash: string; customerName: string; channel: string; recordedAt: Date; actorId: string &#124; null }` |
| [`CommercialEngagementController.deal`](../src/modules/commercial-engagement/controllers/commercial-engagement.controller.ts#L75) | `{ revision: { revision: number; }; quotation: { number: string &#124; null; }; confirmedAt: Date; quotationId: string; acceptedHash: string; } &#124; null` |
| [`PublicDocumentsController.view`](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L16) | `{ document: { attachments: { id: string; name: string; }[]; typ…; status: string; logo: string &#124; null; capabilities: JsonValue; confirmedAt: Date &#124; null }` |
| [`PublicDocumentsController.pdf`](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L18) | `StreamableFile` |
| [`PublicDocumentsController.attachment`](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L21) | `StreamableFile` |
| [`PublicDocumentsController.selection`](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L27) | `{ selected: { schemaVersion: number; number: string; revision: …; configurationHash: string; requiresApproval: boolean; requestState: string &#124; undefined }` |
| [`PublicDocumentsController.accept`](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L31) | `{ status: string; reference: string; confirmedAt: Date; acceptedHash: string; } &#124; { status: string; }` |
| [`PublicDocumentsController.changeSelection`](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L37) | `{ configurationHash: string; selected: { selectedOptionalKeys: never[]; payment: Record<"a…; requiresApproval: boolean }` |
| [`PublicDocumentsController.changeAccept`](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L41) | `{ status: string; reference: string; confirmedAt: Date; acceptedHash: string; channel: string; }` |
| [`PublicDocumentsController.changeResponse`](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L45) | `{ status: "REJECTED" &#124; "REVISION_REQUESTED"; }` |
| [`PublicDocumentsController.response`](../src/modules/commercial-engagement/controllers/public-documents.controller.ts#L48) | `{ status: "REJECTED" &#124; "REVISION_REQUESTED"; }` |
| [`AcceptanceEvidenceController.upload`](../src/modules/commercial-engagement/controllers/acceptance-evidence.controller.ts#L19) | `{ id: string; originalName: string; }` |
| [`AcceptanceEvidenceController.download`](../src/modules/commercial-engagement/controllers/acceptance-evidence.controller.ts#L47) | `StreamableFile` |
| [`ChangeOrdersController.list`](../src/modules/change-orders/controllers/change-orders.controller.ts#L15) | `{ items: ({ project: { number: string &#124; null; id: string; na…; total: number; page: number; limit: number }` |
| [`ChangeOrdersController.detail`](../src/modules/change-orders/controllers/change-orders.controller.ts#L18) | `{ project: { id: string; name: string; number: string &#124; null; …; revision: { id: string; status: string; revision: number; ver…; history: { id: string; status: string; revision: number; cur…; document: { id: string; state: string; provenance: string; at…; acceptance: { id: string; name: string; designation: string &#124; n…; activity: { createdAt: Date; actorUserId: string &#124; null; newV…; number: string &#124; null; id: string; createdAt: Date; projectId: string; createdById: string; draftReference: string }` |
| [`ChangeOrdersController.create`](../src/modules/change-orders/controllers/change-orders.controller.ts#L21) | `{ id: string; draftReference: string; revision: { id: string; status: string; revision: number; version: number; current: boolean; subject: string; validUntil: Date; issuedSnapshot: JsonValue &#124; null; issuedAt: Date &#124; null; approval: JsonValue &#124; null; orderId: string; draft: JsonValue; }; }` |
| [`ChangeOrdersController.choices`](../src/modules/change-orders/controllers/change-orders.controller.ts#L26) | `{ taxes: { id: string; name: string; code: string; }[]; paymentTerms: { id: string; name: string; code: string; }[]; }` |
| [`ChangeOrdersController.preview`](../src/modules/change-orders/controllers/change-orders.controller.ts#L29) | `{ content: Record<string, unknown>; }` |
| [`ChangeOrdersController.update`](../src/modules/change-orders/controllers/change-orders.controller.ts#L34) | `{ id: string; status: string; revision: number; version: number; current: boolean; subject: string; validUntil: Date; issuedSnapshot: JsonValue &#124; null; issuedAt: Date &#124; null; approval: JsonValue &#124; null; orderId: string; draft: JsonValue; }` |
| [`ChangeOrdersController.action`](../src/modules/change-orders/controllers/change-orders.controller.ts#L39) | `{ id: string; status: string; revision: number; version: number; current: boolean; subject: string; validUntil: Date; issuedSnapshot: JsonValue; issuedAt: Date &#124; null; approval: JsonValue; orderId: string; draft: JsonValue } &#124; { id: string; number: string &#124; null; status: string; document: { id: string; state: string; provenance: string; at…; revision: { id: string; status: string; revision: number; ver… }` |
| [`ChangeOrdersController.draft`](../src/modules/change-orders/controllers/change-orders.controller.ts#L44) | `StreamableFile` |
| [`ChangeOrdersController.render`](../src/modules/change-orders/controllers/change-orders.controller.ts#L50) | `StreamableFile &#124; { id: string; state: string; provenance: string; attempts: number; renderedAt: Date &#124; null; sha256: string &#124; null; templateVersion: { version: number; templateId: string; }; }` |
| [`ChangeOrdersController.pdf`](../src/modules/change-orders/controllers/change-orders.controller.ts#L55) | `StreamableFile &#124; { id: string; state: string; provenance: string; attempts: number; renderedAt: Date &#124; null; sha256: string &#124; null; templateVersion: { version: number; templateId: string; }; }` |
| [`BillingController.summary`](../src/modules/billing/controllers/billing.controller.ts#L36) | `{ source: string; reserved: string; issued: string; reduction: string; remaining: string; agreements: { id: string; source: BillingSource; originKey: string; }[]; }` |
| [`BillingController.lookup`](../src/modules/billing/controllers/billing.controller.ts#L41) | `{ id: string; label: string; }[]` |
| [`BillingController.agreements`](../src/modules/billing/controllers/billing.controller.ts#L44) | `{ items: { id: string; createdAt: Date; client: { displayName: string; }; clientId: string; source: BillingSource; originKey: string; lines: { id: string; total: Decimal; lineKey: string; reserved: Decimal; billed: Decimal; reduction: Decimal; }[]; }[]; total: number; page: number; limit: number; }` |
| [`BillingController.register`](../src/modules/billing/controllers/billing.controller.ts#L47) | `{ lines: { id: string; snapshot: JsonValue; total: Decimal; …; id: string; createdAt: Date; projectId: string &#124; null; clientId: string; dealId: string &#124; null; acceptanceId: string &#124; null; source: BillingSource; originKey: string; sourceHash: string; snapshot: JsonValue; creatorId: string; enrollmentId: string &#124; null; changeId: string &#124; null }` |
| [`BillingController.registerDirect`](../src/modules/billing/controllers/billing.controller.ts#L50) | `{ lines: { id: string; snapshot: JsonValue; total: Decimal; …; id: string; createdAt: Date; projectId: string &#124; null; clientId: string; dealId: string &#124; null; acceptanceId: string &#124; null; source: BillingSource; originKey: string; sourceHash: string; snapshot: JsonValue; creatorId: string; enrollmentId: string &#124; null; changeId: string &#124; null }` |
| [`BillingController.agreement`](../src/modules/billing/controllers/billing.controller.ts#L53) | `{ total: string; allocated: string; unallocated: string; remaining: string; lines: { id: string; snapshot: JsonValue; total: Decimal; …; id: string; createdAt: Date; projectId: string &#124; null; clientId: string; dealId: string &#124; null; acceptanceId: string &#124; null; source: BillingSource; originKey: string; sourceHash: string; snapshot: JsonValue; creatorId: string; enrollmentId: string &#124; null; changeId: string &#124; null }` |
| [`BillingController.list`](../src/modules/billing/controllers/billing.controller.ts#L56) | `{ items: { total: string; number: string &#124; null; id: string; status: BillingStatus; createdAt: Date; client: { displayName: string; }; version: number; kind: BillingKind; dueOn: Date &#124; null; issuedAt: Date &#124; null; }[]; total: number; page: number; limit: number; }` |
| [`BillingController.create`](../src/modules/billing/controllers/billing.controller.ts#L59) | `{ claims: { id: string; snapshot: JsonValue; total: Decimal; …; number: string &#124; null; id: string; status: BillingStatus; createdAt: Date; version: number; kind: BillingKind; clientId: string; creatorId: string; dueOn: Date &#124; null; operationKey: string; requestHash: string; issuedAt: Date &#124; null; method: BillingMethod; financial: JsonValue; financialHash: string; approvedHash: string &#124; null; originalId: string &#124; null ; 3 more fields }` |
| [`BillingController.detail`](../src/modules/billing/controllers/billing.controller.ts#L62) | `{ reviews: { id: string; createdAt: Date; reason: string &#124; nul…; claims: { id: string; snapshot: JsonValue; total: Decimal; …; number: string &#124; null; id: string; status: BillingStatus; createdAt: Date; version: number; kind: BillingKind; clientId: string; creatorId: string; dueOn: Date &#124; null; operationKey: string; requestHash: string; issuedAt: Date &#124; null; method: BillingMethod; financial: JsonValue; financialHash: string; approvedHash: string &#124; null ; 4 more fields }` |
| [`BillingController.action`](../src/modules/billing/controllers/billing.controller.ts#L65) | `{ number: string &#124; null; id: string; status: BillingStatus; createdAt: Date; version: number; kind: BillingKind; clientId: string; creatorId: string; dueOn: Date &#124; null; operationKey: string; requestHash: string; issuedAt: Date &#124; null; method: BillingMethod; financial: JsonValue; financialHash: string; approvedHash: string &#124; null; originalId: string &#124; null; integrationStatus: string ; 2 more fields }` |
| [`BillingController.preview`](../src/modules/billing/controllers/billing.controller.ts#L70) | `StreamableFile` |
| [`BillingController.render`](../src/modules/billing/controllers/billing.controller.ts#L75) | `{ state: string; invoiceId: string; sha256: string &#124; null; }` |
| [`BillingController.pdf`](../src/modules/billing/controllers/billing.controller.ts#L78) | `StreamableFile` |
| [`BillingController.credit`](../src/modules/billing/controllers/billing.controller.ts#L81) | `{ claims: { id: string; snapshot: JsonValue; total: Decimal; …; number: string &#124; null; id: string; status: BillingStatus; createdAt: Date; version: number; kind: BillingKind; clientId: string; creatorId: string; dueOn: Date &#124; null; operationKey: string; requestHash: string; issuedAt: Date &#124; null; method: BillingMethod; financial: JsonValue; financialHash: string; approvedHash: string &#124; null; originalId: string &#124; null ; 3 more fields }` |
| [`BillingController.debit`](../src/modules/billing/controllers/billing.controller.ts#L86) | `{ claims: { id: string; snapshot: JsonValue; total: Decimal; …; number: string &#124; null; id: string; status: BillingStatus; createdAt: Date; version: number; kind: BillingKind; clientId: string; creatorId: string; dueOn: Date &#124; null; operationKey: string; requestHash: string; issuedAt: Date &#124; null; method: BillingMethod; financial: JsonValue; financialHash: string; approvedHash: string &#124; null; originalId: string &#124; null ; 3 more fields }` |
| [`BillingController.revising`](../src/modules/billing/controllers/billing.controller.ts#L91) | `{ claims: { id: string; snapshot: JsonValue; total: Decimal; …; number: string &#124; null; id: string; status: BillingStatus; createdAt: Date; version: number; kind: BillingKind; clientId: string; creatorId: string; dueOn: Date &#124; null; operationKey: string; requestHash: string; issuedAt: Date &#124; null; method: BillingMethod; financial: JsonValue; financialHash: string; approvedHash: string &#124; null; originalId: string &#124; null ; 3 more fields }` |
| [`BillingController.workList`](../src/modules/billing/controllers/billing.controller.ts#L96) | `{ id: string; workLogId: string; lineId: string &#124; null; classification: string; seconds: number; workDate: unknown; sellingRate: unknown; reservedOrIssuedSeconds: number; }[]` |
| [`BillingController.classifyWork`](../src/modules/billing/controllers/billing.controller.ts#L99) | `{ id: string; workLogId: string; classification: "NON_BILLABLE" &#124; "BILLABLE"; seconds: number; sellingRate: string; }` |
| [`BillingController.hourly`](../src/modules/billing/controllers/billing.controller.ts#L104) | `{ claims: { id: string; snapshot: JsonValue; total: Decimal; …; number: string &#124; null; id: string; status: BillingStatus; createdAt: Date; version: number; kind: BillingKind; clientId: string; creatorId: string; dueOn: Date &#124; null; operationKey: string; requestHash: string; issuedAt: Date &#124; null; method: BillingMethod; financial: JsonValue; financialHash: string; approvedHash: string &#124; null; originalId: string &#124; null ; 3 more fields }` |
| [`BillingController.scheduleList`](../src/modules/billing/controllers/billing.controller.ts#L107) | `{ items: ({ agreement: { client: { displayName: string; }; }…; total: number; page: number; limit: number }` |
| [`BillingController.newSchedule`](../src/modules/billing/controllers/billing.controller.ts#L110) | `{ id: string; status: string; createdAt: Date; version: number; kind: BillingKind; creatorId: string; agreementId: string; configuration: JsonValue; method: BillingMethod; nextOn: Date &#124; null; }` |
| [`BillingController.updateSchedule`](../src/modules/billing/controllers/billing.controller.ts#L113) | `{ id: string; status: string; createdAt: Date; version: number; kind: BillingKind; creatorId: string; agreementId: string; configuration: JsonValue; method: BillingMethod; nextOn: Date &#124; null; }` |
| [`BillingController.generate`](../src/modules/billing/controllers/billing.controller.ts#L118) | `null &#124; { claims: { id: string; snapshot: JsonValue; total: Decimal; …; number: string &#124; null; id: string; status: BillingStatus; createdAt: Date; version: number; kind: BillingKind; clientId: string; creatorId: string; dueOn: Date &#124; null; operationKey: string; requestHash: string; issuedAt: Date &#124; null; method: BillingMethod; financial: JsonValue; financialHash: string; approvedHash: string &#124; null; originalId: string &#124; null ; 3 more fields }` |
| [`BillingController.rules`](../src/modules/billing/controllers/billing.controller.ts#L121) | `{ eInvoice: "UNASSESSED" &#124; "NOT_REQUIRED" &#124; "REQUIRED"; eligibilityEvidence: string; rounding: "PAISE" &#124; "RUPEE"; rules: Rule[]; version: number; }` |
| [`BillingController.saveRules`](../src/modules/billing/controllers/billing.controller.ts#L124) | `{ eInvoice: "UNASSESSED" &#124; "NOT_REQUIRED" &#124; "REQUIRED"; eligibilityEvidence: string; rounding: "PAISE" &#124; "RUPEE"; rules: Rule[]; version: number; }` |
| [`BillingController.report`](../src/modules/billing/controllers/billing.controller.ts#L127) | `{ items: { total: string; tax: string; taxEffect: string; id…; grouped: { daily: { id: string; label: string; gross: string…; gross: string; credits: string; debits: string; net: string }` |
| [`BillingController.csv`](../src/modules/billing/controllers/billing.controller.ts#L130) | `StreamableFile` |
| [`BillingController.excel`](../src/modules/billing/controllers/billing.controller.ts#L133) | `StreamableFile` |
| [`BillingController.printed`](../src/modules/billing/controllers/billing.controller.ts#L136) | `StreamableFile` |
| [`BillingController.stipendReport`](../src/modules/billing/controllers/billing.controller.ts#L139) | `{ amount: string; currency: string; status: string; count: number; }[]` |
| [`BillingSharingController.history`](../src/modules/billing/controllers/billing-sharing.controller.ts#L20) | `{ id: string; status: string; createdAt: Date; completedAt: Date &#124; null; channel: string; expiresAt: Date; revokedAt: Date &#124; null; }[]` |
| [`BillingSharingController.create`](../src/modules/billing/controllers/billing-sharing.controller.ts#L23) | `{ id: string; status: string; createdAt: Date; completedAt: Date &#124; null; channel: string; expiresAt: Date; revokedAt: Date &#124; null; } &#124; { url: string; whatsapp: string &#124; null; id: string; status: string; createdAt: Date; completedAt: Date &#124; null; channel: string; expiresAt: Date; revokedAt: Date &#124; null; }` |
| [`BillingSharingController.revoke`](../src/modules/billing/controllers/billing-sharing.controller.ts#L26) | `{ revoked: boolean; }` |
| [`PublicBillingController.pdf`](../src/modules/billing/controllers/billing-sharing.controller.ts#L36) | `StreamableFile` |
| [`PaymentsController.list`](../src/modules/payments/controllers/payments.controller.ts#L31) | `{ total: number; page: number; limit: number; items: { hasPendingChequeReversal: boolean; paymentMethod:… }` |
| [`PaymentsController.lookups`](../src/modules/payments/controllers/payments.controller.ts#L37) | `{ clients: { id: string; displayName: string; gstin: string &#124; …; methods: { id: string; name: string; code: string; }[]; bankAccounts: { id: string; bank: string; branch: string; ifsc: s…; taxCodes: { id: string; code: string; name: string; classific…; agreements: { id: string; sourceKind: BillingSource; title: str…; invoices: { dueOn: string; balance: any; number: string &#124; nul… }` |
| [`PaymentsController.related`](../src/modules/payments/controllers/payments.controller.ts#L43) | `{ summary: { count: number; confirmedTotal: string; unallocate…; items: { hasPendingChequeReversal: boolean; id: string; st… }` |
| [`PaymentsController.invoiceSummary`](../src/modules/payments/controllers/payments.controller.ts#L49) | `{ invoice: { id: string; number: string &#124; null; kind: BillingK…; summary: InvoiceBalanceSummary; gst: { invoiceTax: string; advanceTaxAdjusted: string; r…; events: { id: string; amount: Decimal; payment: { id: strin… }` |
| [`PaymentsController.create`](../src/modules/payments/controllers/payments.controller.ts#L55) | `{ evidenceMedia: { fileSizeBytes: number; id: string; originalName: …; hasPendingChequeReversal: boolean; paymentMethod: { id: string; name: string; status: RecordStatus; c…; client: { id: string; displayName: string; legalName: strin…; reviews: ({ actor: { id: string; name: string; email: string…; allocations: ({ invoice: { number: string &#124; null; id: string; st…; bankAccount: { id: string; status: RecordStatus; bank: string; b…; receipts: { number: string; id: string; kind: ReceiptKind; sn…; refunds: { id: string; status: RefundStatus; createdAt: Date…; reversals: { id: string; status: ReversalStatus; createdAt: Da…; disputes: { id: string; status: DisputeStatus; notes: string …; id: string; status: PaymentStatus; notes: string &#124; null; version: number; verifiedAt: Date &#124; null; kind: PaymentKind; currency: string ; 32 more fields }` |
| [`PaymentsController.detail`](../src/modules/payments/controllers/payments.controller.ts#L61) | `{ approvalRestartRequired: boolean; evidenceMedia: { fileSizeBytes: number; id: string; originalName: …; hasPendingChequeReversal: boolean; paymentMethod: { id: string; name: string; status: RecordStatus; c…; client: { id: string; displayName: string; legalName: strin…; reviews: ({ actor: { id: string; name: string; email: string…; allocations: ({ invoice: { number: string &#124; null; id: string; st…; bankAccount: { id: string; status: RecordStatus; bank: string; b…; receipts: { number: string; id: string; kind: ReceiptKind; sn…; refunds: { id: string; status: RefundStatus; createdAt: Date…; reversals: { id: string; status: ReversalStatus; createdAt: Da…; disputes: { id: string; status: DisputeStatus; notes: string …; id: string; status: PaymentStatus; notes: string &#124; null; version: number; verifiedAt: Date &#124; null; kind: PaymentKind ; 33 more fields }` |
| [`PaymentsController.updateDraft`](../src/modules/payments/controllers/payments.controller.ts#L67) | `{ evidenceMedia: { fileSizeBytes: number; id: string; originalName: …; hasPendingChequeReversal: boolean; paymentMethod: { id: string; name: string; status: RecordStatus; c…; client: { id: string; displayName: string; legalName: strin…; reviews: ({ actor: { id: string; name: string; email: string…; allocations: ({ invoice: { number: string &#124; null; id: string; st…; bankAccount: { id: string; status: RecordStatus; bank: string; b…; receipts: { number: string; id: string; kind: ReceiptKind; sn…; refunds: { id: string; status: RefundStatus; createdAt: Date…; reversals: { id: string; status: ReversalStatus; createdAt: Da…; disputes: { id: string; status: DisputeStatus; notes: string …; id: string; status: PaymentStatus; notes: string &#124; null; version: number; verifiedAt: Date &#124; null; kind: PaymentKind; currency: string ; 32 more fields }` |
| [`PaymentsController.uploadEvidence`](../src/modules/payments/controllers/payments.controller.ts#L73) | `{ mediaId: string; originalName: string; checksumSha256: string; }` |
| [`PaymentsController.downloadEvidence`](../src/modules/payments/controllers/payments.controller.ts#L80) | `StreamableFile` |
| [`PaymentsController.transition`](../src/modules/payments/controllers/payments.controller.ts#L87) | `{ evidenceMedia: { fileSizeBytes: number; id: string; originalName: …; hasPendingChequeReversal: boolean; paymentMethod: { id: string; name: string; status: RecordStatus; c…; client: { id: string; displayName: string; legalName: strin…; reviews: ({ actor: { id: string; name: string; email: string…; allocations: ({ invoice: { number: string &#124; null; id: string; st…; bankAccount: { id: string; status: RecordStatus; bank: string; b…; receipts: { number: string; id: string; kind: ReceiptKind; sn…; refunds: { id: string; status: RefundStatus; createdAt: Date…; reversals: { id: string; status: ReversalStatus; createdAt: Da…; disputes: { id: string; status: DisputeStatus; notes: string …; id: string; status: PaymentStatus; notes: string &#124; null; version: number; verifiedAt: Date &#124; null; kind: PaymentKind; currency: string ; 32 more fields }` |
| [`PaymentsController.allocate`](../src/modules/payments/controllers/payments.controller.ts#L99) | `{ allocatedTotal: string; allocations: { id: string; createdAt: Date; reason: string &#124; nul… }` |
| [`PaymentsController.autoAllocate`](../src/modules/payments/controllers/payments.controller.ts#L106) | `{ allocatedTotal: string; allocations: { id: string; createdAt: Date; reason: string &#124; nul… }` |
| [`PaymentsController.release`](../src/modules/payments/controllers/payments.controller.ts#L113) | `{ id: string; createdAt: Date; reason: string &#124; null; clientId: string; actorId: string; operationKey: string; requestHash: string; amount: Decimal; invoiceId: string; paymentId: string; effectiveDate: Date; snapshotHash: string; eventType: AllocationEventType; relatedRefundId: string &#124; null; relatedReversalId: string &#124; null; gstAdjustmentSnapshot: JsonValue }` |
| [`PaymentsOpsController.previewReceipt`](../src/modules/payments/controllers/payments-ops.controller.ts#L51) | `StreamableFile` |
| [`PaymentsOpsController.renderReceipt`](../src/modules/payments/controllers/payments-ops.controller.ts#L54) | `{ state: string; sha256: string &#124; null; receiptId: string; }` |
| [`PaymentsOpsController.downloadReceipt`](../src/modules/payments/controllers/payments-ops.controller.ts#L57) | `StreamableFile` |
| [`PaymentsOpsController.shareReceipt`](../src/modules/payments/controllers/payments-ops.controller.ts#L60) | `{ id: string; token: string; url: string; expiresAt: Date; }` |
| [`PaymentsOpsController.sendReceiptEmail`](../src/modules/payments/controllers/payments-ops.controller.ts#L63) | `{ recipientEmail: string; id: string; token: string; url: string; expiresAt: Date; }` |
| [`PaymentsOpsController.prepareReceiptWhatsapp`](../src/modules/payments/controllers/payments-ops.controller.ts#L66) | `{ whatsappUrl: string; id: string; token: string; url: string; expiresAt: Date; }` |
| [`PaymentsOpsController.revokeShare`](../src/modules/payments/controllers/payments-ops.controller.ts#L69) | `{ id: string; status: string; createdAt: Date; completedAt: Date &#124; null; channel: string; actorId: string; expiresAt: Date; revokedAt: Date &#124; null; recipient: string &#124; null; tokenHash: string; receiptId: string; }` |
| [`PaymentsOpsController.listRefunds`](../src/modules/payments/controllers/payments-ops.controller.ts#L72) | `{ client: { id: string; displayName: string; }; payment: { id: string; kind: PaymentKind; amount: Decimal; m…; vouchers: { number: string; id: string; kind: ReceiptKind; pd…; id: string; status: RefundStatus; createdAt: Date; version: number; reason: string; clientId: string; snapshot: JsonValue; creatorId: string; confirmedAt: Date &#124; null; confirmedById: string &#124; null; operationKey: string; requestHash: string; amount: Decimal; paymentId: string; effectiveDate: Date &#124; null ; 7 more fields }[]` |
| [`PaymentsOpsController.initiateRefund`](../src/modules/payments/controllers/payments-ops.controller.ts#L75) | `{ id: string; status: RefundStatus; createdAt: Date; version: number; reason: string; clientId: string; snapshot: JsonValue; creatorId: string; confirmedAt: Date &#124; null; confirmedById: string &#124; null; operationKey: string; requestHash: string; amount: Decimal; paymentId: string; effectiveDate: Date &#124; null; bankAccountId: string &#124; null; snapshotHash: string; approvedById: string &#124; null ; 4 more fields }` |
| [`PaymentsOpsController.refundDecision`](../src/modules/payments/controllers/payments-ops.controller.ts#L78) | `{ id: string; status: RefundStatus; createdAt: Date; version: number; reason: string; clientId: string; snapshot: JsonValue; creatorId: string; confirmedAt: Date &#124; null; confirmedById: string &#124; null; operationKey: string; requestHash: string; amount: Decimal; paymentId: string; effectiveDate: Date &#124; null; bankAccountId: string &#124; null; snapshotHash: string; approvedById: string &#124; null ; 4 more fields }` |
| [`PaymentsOpsController.disburseRefund`](../src/modules/payments/controllers/payments-ops.controller.ts#L81) | `{ refund: { id: string; status: RefundStatus; createdAt: Date…; refundVoucher: { number: string; id: string; createdAt: Date; kind… }` |
| [`PaymentsOpsController.listReversalsAndDisputes`](../src/modules/payments/controllers/payments-ops.controller.ts#L84) | `{ reversals: ({ payment: { id: string; client: { id: string; dis…; disputes: ({ client: { id: string; displayName: string; }; } … }` |
| [`PaymentsOpsController.initiateReversal`](../src/modules/payments/controllers/payments-ops.controller.ts#L87) | `{ id: string; status: ReversalStatus; createdAt: Date; version: number; reason: string; kind: ReversalKind; creatorId: string; confirmedAt: Date &#124; null; confirmedById: string &#124; null; operationKey: string; requestHash: string; paymentId: string; effectiveDate: Date &#124; null; snapshotHash: string; approvedById: string &#124; null; approvedAt: Date &#124; null }` |
| [`PaymentsOpsController.reversalDecision`](../src/modules/payments/controllers/payments-ops.controller.ts#L90) | `{ id: string; status: ReversalStatus; createdAt: Date; version: number; reason: string; kind: ReversalKind; creatorId: string; confirmedAt: Date &#124; null; confirmedById: string &#124; null; operationKey: string; requestHash: string; paymentId: string; effectiveDate: Date &#124; null; snapshotHash: string; approvedById: string &#124; null; approvedAt: Date &#124; null }` |
| [`PaymentsOpsController.confirmReversal`](../src/modules/payments/controllers/payments-ops.controller.ts#L93) | `{ id: string; status: ReversalStatus; createdAt: Date; version: number; reason: string; kind: ReversalKind; creatorId: string; confirmedAt: Date &#124; null; confirmedById: string &#124; null; operationKey: string; requestHash: string; paymentId: string; effectiveDate: Date &#124; null; snapshotHash: string; approvedById: string &#124; null; approvedAt: Date &#124; null }` |
| [`PaymentsOpsController.openDispute`](../src/modules/payments/controllers/payments-ops.controller.ts#L96) | `{ id: string; status: DisputeStatus; notes: string &#124; null; version: number; reason: string; resolvedAt: Date &#124; null; clientId: string; actorId: string; amount: Decimal; paymentId: string; reference: string; openedAt: Date; }` |
| [`PaymentsOpsController.updateDispute`](../src/modules/payments/controllers/payments-ops.controller.ts#L99) | `{ id: string; status: DisputeStatus; notes: string &#124; null; version: number; reason: string; resolvedAt: Date &#124; null; clientId: string; actorId: string; amount: Decimal; paymentId: string; reference: string; openedAt: Date; }` |
| [`PaymentsOpsController.listPeriods`](../src/modules/payments/controllers/payments-ops.controller.ts#L102) | `{ closedBy: { id: string; name: string; } &#124; null; reopenedBy: { id: string; name: string; } &#124; null; id: string; status: FinancialPeriodStatus; createdAt: Date; updatedAt: Date; code: string; version: number; reason: string &#124; null; timezone: string; startsOn: Date; endsOn: Date; fiscalYear: number; periodMonth: number; closedAt: Date &#124; null; closedById: string &#124; null; reopenedAt: Date &#124; null; reopenedById: string &#124; null }[]` |
| [`PaymentsOpsController.generateFy`](../src/modules/payments/controllers/payments-ops.controller.ts#L105) | `{ id: string; status: FinancialPeriodStatus; createdAt: Date; updatedAt: Date; code: string; version: number; reason: string &#124; null; timezone: string; startsOn: Date; endsOn: Date; fiscalYear: number; periodMonth: number; closedAt: Date &#124; null; closedById: string &#124; null; reopenedAt: Date &#124; null; reopenedById: string &#124; null }[]` |
| [`PaymentsOpsController.createPeriod`](../src/modules/payments/controllers/payments-ops.controller.ts#L108) | `{ id: string; status: FinancialPeriodStatus; createdAt: Date; updatedAt: Date; code: string; version: number; reason: string &#124; null; timezone: string; startsOn: Date; endsOn: Date; fiscalYear: number; periodMonth: number; closedAt: Date &#124; null; closedById: string &#124; null; reopenedAt: Date &#124; null; reopenedById: string &#124; null }` |
| [`PaymentsOpsController.closePeriod`](../src/modules/payments/controllers/payments-ops.controller.ts#L111) | `{ id: string; status: FinancialPeriodStatus; createdAt: Date; updatedAt: Date; code: string; version: number; reason: string &#124; null; timezone: string; startsOn: Date; endsOn: Date; fiscalYear: number; periodMonth: number; closedAt: Date &#124; null; closedById: string &#124; null; reopenedAt: Date &#124; null; reopenedById: string &#124; null }` |
| [`PaymentsOpsController.reopenPeriod`](../src/modules/payments/controllers/payments-ops.controller.ts#L114) | `{ id: string; status: FinancialPeriodStatus; createdAt: Date; updatedAt: Date; code: string; version: number; reason: string &#124; null; timezone: string; startsOn: Date; endsOn: Date; fiscalYear: number; periodMonth: number; closedAt: Date &#124; null; closedById: string &#124; null; reopenedAt: Date &#124; null; reopenedById: string &#124; null }` |
| [`PaymentsOpsController.getPolicy`](../src/modules/payments/controllers/payments-ops.controller.ts#L117) | `{ paymentMethods: { id: string; name: string; status: RecordStatus; code: string; }[]; version: number; config: PaymentPolicyConfig; }` |
| [`PaymentsOpsController.updatePolicy`](../src/modules/payments/controllers/payments-ops.controller.ts#L120) | `{ version: number; config: PaymentPolicyConfig; paymentMethods: { id: string; name: string; status: RecordStatus; code: string; }[]; }` |
| [`PaymentsOpsController.gatewayContract`](../src/modules/payments/controllers/payments-ops.controller.ts#L123) | `{ readonly provider: "RAZORPAY"; readonly envRequiredForFutureLiveActivation: readonly ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"]; readonly prohibitedFields: readonly ["cardNumber", "pan", "cvv", "cvc", "expiry", "upiPin", "mpin", "otp"]; readonly liveStatus: "DISABLED_FAIL_CLOSED"; }` |
| [`PaymentsOpsController.listGatewayIntents`](../src/modules/payments/controllers/payments-ops.controller.ts#L126) | `{ client: { id: string; displayName: string; }; invoice: { number: string &#124; null; id: string; status: Billin…; attempts: { id: string; status: GatewayIntentStatus; createdA…; id: string; status: GatewayIntentStatus; createdAt: Date; updatedAt: Date; mode: GatewayMode; currency: string; clientId: string; idempotencyKey: string; expiresAt: Date; amount: Decimal; invoiceId: string; shareId: string &#124; null; provider: string; providerOrderRef: string; settlementRef: string &#124; null }[]` |
| [`PaymentsOpsController.createDemoIntent`](../src/modules/payments/controllers/payments-ops.controller.ts#L129) | `{ intent: { id: string; status: GatewayIntentStatus; createdA…; simulatedNotice: string; checkoutUrl?: undefined } &#124; { intent: { id: string; status: GatewayIntentStatus; createdA…; checkoutUrl: string; simulatedNotice: string }` |
| [`PaymentsOpsController.revokeDemoIntent`](../src/modules/payments/controllers/payments-ops.controller.ts#L132) | `{ id: string; status: GatewayIntentStatus; createdAt: Date; updatedAt: Date; mode: GatewayMode; currency: string; clientId: string; idempotencyKey: string; expiresAt: Date; amount: Decimal; invoiceId: string; shareId: string &#124; null; provider: string; providerOrderRef: string; settlementRef: string &#124; null; }` |
| [`PaymentsOpsController.listReconImports`](../src/modules/payments/controllers/payments-ops.controller.ts#L135) | `({ _count: { lines: number; }; bankAccount: { id: string; bank: string; branch: string; accountLastFour: string; }; } & { id: string; createdAt: Date; bankAccountId: string; filename: string; fileSha256: string; format: string; rowCount: number; mapping: JsonValue; importedById: string; })[]` |
| [`PaymentsOpsController.listReconLines`](../src/modules/payments/controllers/payments-ops.controller.ts#L138) | `{ bankAccount: { id: string; bank: string; accountLastFour: string; }; matches: { id: string; status: string; createdAt: Date; upda…; id: string; status: BankLineStatus; description: string; amount: Decimal; reference: string &#124; null; bankAccountId: string; direction: BankDirection; importId: string; rowIndex: number; txDate: Date; matchedAmount: Decimal; fingerprint: string }[]` |
| [`PaymentsOpsController.reconSuggestions`](../src/modules/payments/controllers/payments-ops.controller.ts#L141) | `{ lineId: string; txDate: Date; direction: BankDirection; amount: string; remaining: string; suggestions: { targetKind: string; targetId: string; amount: string; label: string; score: number; }[]; }[]` |
| [`PaymentsOpsController.previewStatement`](../src/modules/payments/controllers/payments-ops.controller.ts#L144) | `{ format: "CSV" &#124; "XLSX"; fileSha256: string; mapping: Record<string, string>; rowCount: number; previewRows: ParsedStatementRow[]; }` |
| [`PaymentsOpsController.importStatement`](../src/modules/payments/controllers/payments-ops.controller.ts#L150) | `{ lines: { id: string; status: BankLineStatus; description: …; id: string; createdAt: Date; bankAccountId: string; filename: string; fileSha256: string; format: string; rowCount: number; mapping: JsonValue; importedById: string }` |
| [`PaymentsOpsController.confirmMatches`](../src/modules/payments/controllers/payments-ops.controller.ts#L156) | `{ id: string; status: string; createdAt: Date; updatedAt: Date; actorId: string; paymentId: string &#124; null; refundId: string &#124; null; matchedAmount: Decimal; statementLineId: string; targetKind: ReconciliationTarget; stipendDisbursementId: string &#124; null; grossAmount: Decimal &#124; null; feeAmount: Decimal; unmatchReason: string &#124; null }[]` |
| [`PaymentsOpsController.unmatch`](../src/modules/payments/controllers/payments-ops.controller.ts#L159) | `{ id: string; status: string; createdAt: Date; updatedAt: Date; actorId: string; paymentId: string &#124; null; refundId: string &#124; null; matchedAmount: Decimal; statementLineId: string; targetKind: ReconciliationTarget; stipendDisbursementId: string &#124; null; grossAmount: Decimal &#124; null; feeAmount: Decimal; unmatchReason: string &#124; null }` |
| [`PaymentsOpsController.eligibleStipends`](../src/modules/payments/controllers/payments-ops.controller.ts#L162) | `{ id: string; enrollmentId: string; participant: { id: string; name: string; email: string &#124; null; }; periodStart: Date; periodEnd: Date; currency: string; payable: string; disbursed: string; reserved: string; remaining: string; derivedStatus: string; }[]` |
| [`PaymentsOpsController.listStipends`](../src/modules/payments/controllers/payments-ops.controller.ts#L165) | `{ bankAccount: { id: string; bank: string; branch: string; account…; stipend: { enrollment: { id: string; financialType: Internsh…; id: string; status: StipendDisbursementStatus; createdAt: Date; version: number; reason: string; currency: string; creatorId: string; enrollmentId: string; confirmedAt: Date &#124; null; confirmedById: string &#124; null; operationKey: string; requestHash: string; amount: Decimal; effectiveDate: Date &#124; null; bankAccountId: string &#124; null; snapshotHash: string ; 7 more fields }[]` |
| [`PaymentsOpsController.createStipendDisbursement`](../src/modules/payments/controllers/payments-ops.controller.ts#L168) | `{ id: string; status: StipendDisbursementStatus; createdAt: Date; version: number; reason: string; currency: string; creatorId: string; enrollmentId: string; confirmedAt: Date &#124; null; confirmedById: string &#124; null; operationKey: string; requestHash: string; amount: Decimal; effectiveDate: Date &#124; null; bankAccountId: string &#124; null; snapshotHash: string; approvedById: string &#124; null; stipendId: string ; 5 more fields }` |
| [`PaymentsOpsController.stipendAction`](../src/modules/payments/controllers/payments-ops.controller.ts#L171) | `{ id: string; status: StipendDisbursementStatus; createdAt: Date; version: number; reason: string; currency: string; creatorId: string; enrollmentId: string; confirmedAt: Date &#124; null; confirmedById: string &#124; null; operationKey: string; requestHash: string; amount: Decimal; effectiveDate: Date &#124; null; bankAccountId: string &#124; null; snapshotHash: string; approvedById: string &#124; null; stipendId: string ; 5 more fields }` |
| [`PaymentsOpsController.outstanding`](../src/modules/payments/controllers/payments-ops.controller.ts#L174) | `{ asOfDate: string; agingThresholds: number[]; totals: { [x: string]: string; outstanding: string; current…; items: { invoiceId: string; number: string &#124; null; kind: B… }` |
| [`PaymentsOpsController.collections`](../src/modules/payments/controllers/payments-ops.controller.ts#L177) | `{ groupBy: "COURSE" &#124; "INTERNSHIP" &#124; "DAILY" &#124; "DEAL" &#124; "MONTH…; summary: { confirmedCount: number; grossCollected: string; u…; breakdown: { adjustedTax?: string &#124; undefined; refundedTax?: s… }` |
| [`PaymentsOpsController.statement`](../src/modules/payments/controllers/payments-ops.controller.ts#L180) | `{ client: { id: string; displayName: string; }; from: string; to: string; openingBalance: string; periodDebits: string; periodCredits: string; closingNetReceivable: string; unallocatedAdvanceCredit: string; pendingChequeReversalExposure: string; entries: StatementEntry[]; }` |
| [`PaymentsOpsController.exportReport`](../src/modules/payments/controllers/payments-ops.controller.ts#L183) | `StreamableFile` |
| [`PaymentsOpsController.listReminders`](../src/modules/payments/controllers/payments-ops.controller.ts#L186) | `({ client: { id: string; displayName: string; }; invoice: { number: string &#124; null; id: string; }; } & { id: string; status: string; createdAt: Date; clientId: string; channel: string; actorId: string; message: string; invoiceId: string; subject: string; recipient: string; sentAt: Date &#124; null; })[]` |
| [`PaymentsOpsController.prepareReminder`](../src/modules/payments/controllers/payments-ops.controller.ts#L189) | `{ outstanding: string; clientName: string; documentNumber: string &#124; null; id: string; status: string; createdAt: Date; clientId: string; channel: string; actorId: string; message: string; invoiceId: string; subject: string; recipient: string; sentAt: Date &#124; null } &#124; { whatsappUrl: string; outstanding: string; clientName: string; documentNumber: string &#124; null; id: string; status: string; createdAt: Date; clientId: string; channel: string; actorId: string; message: string; invoiceId: string; subject: string; recipient: string; sentAt: Date &#124; null }` |
| [`PublicPaymentsController.viewReceipt`](../src/modules/payments/controllers/public-payments.controller.ts#L20) | `{ id: string; kind: ReceiptKind; number: string; issuedAt: Date; total: string; snapshot: JsonValue; expiresAt: Date; }` |
| [`PublicPaymentsController.downloadReceipt`](../src/modules/payments/controllers/public-payments.controller.ts#L29) | `StreamableFile` |
| [`PublicPaymentsController.viewCheckout`](../src/modules/payments/controllers/public-payments.controller.ts#L38) | `{ id: string; isSimulated: boolean; mode: string; banner: string; provider: string; status: "PENDING" &#124; "CREATED" &#124; "SUCCEEDED_SIMULATED" &#124; "FA…; amount: Decimal; currency: string; clientName: string; documentNumber: string &#124; null; documentKind: BillingKind; expiresAt: Date; attempts: { status: GatewayIntentStatus; createdAt: Date; isS… }` |
| [`PublicPaymentsController.simulateAttempt`](../src/modules/payments/controllers/public-payments.controller.ts#L47) | `{ isSimulated: boolean; banner: string; status: GatewayIntentStatus; simulatedReference: string; }` |
| [`SupportController.list`](../src/modules/support/controllers/support.controller.ts#L32) | `{ items: { number: string; id: string; status: SupportStatus…; page: number; size: number; total: number }` |
| [`SupportController.create`](../src/modules/support/controllers/support.controller.ts#L35) | `{ number: string; id: string; status: SupportStatus; createdAt: Date; department: { id: string; name: string; } &#124; null; description: string; client: { id: string; displayName: string; } &#124; null; version: number; resolvedAt: Date &#124; null; priority: { id: string; name: string; color: string &#124; null; }; category: { id: string; name: string; color: string &#124; null; }; createdById: string &#124; null; assignee: { id: string; name: string; } &#124; null; type: SupportType; source: SupportSource; subject: string; contact: { id: string; name: string; } &#124; null; closedAt: Date &#124; null ; 5 more fields }` |
| [`SupportController.configuration`](../src/modules/support/controllers/support.controller.ts#L38) | `{ categories: { id: string; name: string; parentId: string &#124; null…; priorities: { id: string; name: string; color: string &#124; null; p…; statuses: { name: string; status: SupportStatus; color: strin… }` |
| [`SupportController.policy`](../src/modules/support/controllers/support.controller.ts#L41) | `{ id: number; submissionDays: number; trackingDays: number; reopeningDays: number; }` |
| [`SupportController.master`](../src/modules/support/controllers/support.controller.ts#L44) | `{ id: string; name: string; color: string &#124; null; position: number; active: boolean; } &#124; { name: string; status: SupportStatus; color: string &#124; null; position: number; active: boolean; }` |
| [`SupportController.destinations`](../src/modules/support/controllers/support.controller.ts#L49) | `{ id: string; name: string; }[]` |
| [`SupportController.clients`](../src/modules/support/controllers/support.controller.ts#L54) | `{ id: string; name: string; }[] &#124; { id: string; displayName: string; }[]` |
| [`SupportController.dashboard`](../src/modules/support/controllers/support.controller.ts#L59) | `{ total: number; unassigned: number; status: { [k: string]: number; }; departments: { name: string; id: string &#124; null; count: number; }[]; assignees: { name: string; id: string &#124; null; count: number; }[]; priorities: { name: string; id: string &#124; null; count: number; }[]; firstResponse: { averageMs: number &#124; null; count: number; }; resolution: { averageMs: number &#124; null; cycles: number; }; reopenedCycles: number }` |
| [`SupportController.reports`](../src/modules/support/controllers/support.controller.ts#L62) | `{ items: { number: string; id: string; status: SupportStatus…; page: number; size: number; total: number }` |
| [`SupportController.export`](../src/modules/support/controllers/support.controller.ts#L65) | `StreamableFile` |
| [`SupportController.issueSubmission`](../src/modules/support/controllers/support.controller.ts#L68) | `{ url: string; emailed: boolean; id: string; createdAt: Date; expiresAt: Date; revokedAt: Date &#124; null; contactId: string &#124; null; }` |
| [`SupportController.revoke`](../src/modules/support/controllers/support.controller.ts#L71) | `{ id: string; createdAt: Date; expiresAt: Date; revokedAt: Date &#124; null; contactId: string &#124; null; } &#124; { id: string; revokedAt: Date; }` |
| [`SupportController.detail`](../src/modules/support/controllers/support.controller.ts#L74) | `{ number: string; id: string; status: SupportStatus; createdAt: Date; department: { id: string; name: string; } &#124; null; description: string; client: { id: string; displayName: string; } &#124; null; version: number; resolvedAt: Date &#124; null; priority: { id: string; name: string; color: string &#124; null; }; category: { id: string; name: string; color: string &#124; null; }; createdById: string &#124; null; assignee: { id: string; name: string; } &#124; null; type: SupportType; source: SupportSource; subject: string; contact: { id: string; name: string; } &#124; null; closedAt: Date &#124; null ; 5 more fields }` |
| [`SupportController.assign`](../src/modules/support/controllers/support.controller.ts#L77) | `{ number: string; id: string; status: SupportStatus; createdAt: Date; department: { id: string; name: string; } &#124; null; description: string; client: { id: string; displayName: string; } &#124; null; version: number; resolvedAt: Date &#124; null; priority: { id: string; name: string; color: string &#124; null; }; category: { id: string; name: string; color: string &#124; null; }; createdById: string &#124; null; assignee: { id: string; name: string; } &#124; null; type: SupportType; source: SupportSource; subject: string; contact: { id: string; name: string; } &#124; null; closedAt: Date &#124; null ; 5 more fields }` |
| [`SupportController.transition`](../src/modules/support/controllers/support.controller.ts#L82) | `{ number: string; id: string; status: SupportStatus; createdAt: Date; department: { id: string; name: string; } &#124; null; description: string; client: { id: string; displayName: string; } &#124; null; version: number; resolvedAt: Date &#124; null; priority: { id: string; name: string; color: string &#124; null; }; category: { id: string; name: string; color: string &#124; null; }; createdById: string &#124; null; assignee: { id: string; name: string; } &#124; null; type: SupportType; source: SupportSource; subject: string; contact: { id: string; name: string; } &#124; null; closedAt: Date &#124; null ; 5 more fields }` |
| [`SupportController.history`](../src/modules/support/controllers/support.controller.ts#L87) | `{ items: { id: string; createdAt: Date; data: JsonValue; kind: SupportEventKind; actor: { id: string; name: string; } &#124; null; }[]; page: number; size: number; total: number; }` |
| [`SupportController.messages`](../src/modules/support/controllers/support.controller.ts#L92) | `{ items: { id: string; createdAt: Date; visibility: SupportMessageVisibility; attachments: { id: string; media: { originalName: string; mimeType: string; }; }[]; body: string; author: { id: string; name: string; } &#124; null; }[]; page: number; limit: number; total: number; }` |
| [`SupportController.reply`](../src/modules/support/controllers/support.controller.ts#L97) | `{ id: string; createdAt: Date; }` |
| [`SupportController.note`](../src/modules/support/controllers/support.controller.ts#L102) | `{ id: string; createdAt: Date; }` |
| [`SupportController.upload`](../src/modules/support/controllers/support.controller.ts#L107) | `{ id: string; media: { originalName: string; mimeType: string; }; }` |
| [`SupportController.download`](../src/modules/support/controllers/support.controller.ts#L113) | `StreamableFile` |
| [`SupportController.trackingLinks`](../src/modules/support/controllers/support.controller.ts#L118) | `{ id: string; createdAt: Date; expiresAt: Date; revokedAt: Date &#124; null; contactId: string &#124; null; }[]` |
| [`SupportController.issueTracking`](../src/modules/support/controllers/support.controller.ts#L121) | `{ url: string; emailed: boolean; id: string; createdAt: Date; expiresAt: Date; revokedAt: Date &#124; null; contactId: string &#124; null; }` |
| [`SupportController.listReferences`](../src/modules/support/controllers/support.controller.ts#L126) | `{ id: string; referenceId: string; kind: "DEAL" &#124; "PROJECT" &#124; "INVOICE" &#124; "OFFERING" &#124; "ENROLLMENT" &#124; "AGREEMENT" &#124; "LEAD" &#124; "QUOTATION_REVISION" &#124; "PAYMENT"; label: string; primary: boolean; }[]` |
| [`SupportController.addReference`](../src/modules/support/controllers/support.controller.ts#L129) | `{ id: string; referenceId: string; kind: "DEAL" &#124; "PROJECT" &#124; "INVOICE" &#124; "OFFERING" &#124; "ENROLLMENT" &#124; "AGREEMENT" &#124; "LEAD" &#124; "QUOTATION_REVISION" &#124; "PAYMENT"; label: string; primary: boolean; }` |
| [`SupportController.linkedWork`](../src/modules/support/controllers/support.controller.ts#L134) | `{ tasks: { id: string; code: string; title: string; status: TaskStatus; }[]; work: { id: string; status: ExecutionReviewStatus; taskId: string &#124; null; workDate: Date; recordedSeconds: number; }[]; }` |
| [`SupportController.linkTask`](../src/modules/support/controllers/support.controller.ts#L137) | `{ taskId: string; }` |
| [`SupportController.createTask`](../src/modules/support/controllers/support.controller.ts#L142) | `{ id: string; code: string; title: string; status: TaskStatus; }` |
| [`PublicSupportController.submission`](../src/modules/support/controllers/support.controller.ts#L155) | `{ categories: { id: string; name: string; parentId: string &#124; null; color: string &#124; null; position: number; active: boolean; }[]; priorities: { id: string; name: string; color: string &#124; null; position: number; active: boolean; }[]; }` |
| [`PublicSupportController.submit`](../src/modules/support/controllers/support.controller.ts#L158) | `{ number: string; trackingUrl: string; }` |
| [`PublicSupportController.track`](../src/modules/support/controllers/support.controller.ts#L164) | `{ ticket: { number: string; id: string; status: SupportStatus…; messages: { items: { id: string; createdAt: Date; visibility:…; canReopen: boolean }` |
| [`PublicSupportController.reply`](../src/modules/support/controllers/support.controller.ts#L169) | `{ id: string; createdAt: Date; }` |
| [`PublicSupportController.status`](../src/modules/support/controllers/support.controller.ts#L174) | `{ status: SupportStatus; version: number; }` |
| [`PublicSupportController.upload`](../src/modules/support/controllers/support.controller.ts#L179) | `{ id: string; media: { originalName: string; mimeType: string; }; }` |
| [`PublicSupportController.download`](../src/modules/support/controllers/support.controller.ts#L185) | `StreamableFile` |
| [`NotificationsController.list`](../src/modules/notifications/controllers/notifications.controller.ts#L17) | `{ total: number; page: number; size: number; items: { id: string; title: string &#124; null; message: string &#124; null; module: string; eventType: string; eventAt: Date; readAt: Date &#124; null; archivedAt: Date &#124; null; path: string; }[]; }` |
| [`NotificationsController.count`](../src/modules/notifications/controllers/notifications.controller.ts#L20) | `{ unread: number; pollSeconds: number; }` |
| [`NotificationsController.readAll`](../src/modules/notifications/controllers/notifications.controller.ts#L23) | `{ updated: number; }` |
| [`NotificationsController.preferences`](../src/modules/notifications/controllers/notifications.controller.ts#L26) | `{ modules: string[]; channels: ("EMAIL" &#124; "IN_APP")[]; choices: { userId: string; module: string; channel: NotificationChannel; enabled: boolean; }[]; }` |
| [`NotificationsController.preference`](../src/modules/notifications/controllers/notifications.controller.ts#L29) | `{ userId: string; module: string; channel: NotificationChannel; enabled: boolean; }` |
| [`NotificationsController.open`](../src/modules/notifications/controllers/notifications.controller.ts#L32) | `{ path: string; } &#124; { archivedAt: Date; readAt?: undefined; id: string; path?: undefined; } &#124; { archivedAt: null; readAt?: undefined; id: string; path?: undefined; } &#124; { readAt: Date; archivedAt?: undefined; id: string; path?: undefined; } &#124; { readAt: null; archivedAt?: undefined; id: string; path?: undefined; }` |
| [`NotificationsController.state`](../src/modules/notifications/controllers/notifications.controller.ts#L35) | `{ path: string; } &#124; { archivedAt: Date; readAt?: undefined; id: string; path?: undefined; } &#124; { archivedAt: null; readAt?: undefined; id: string; path?: undefined; } &#124; { readAt: Date; archivedAt?: undefined; id: string; path?: undefined; } &#124; { readAt: null; archivedAt?: undefined; id: string; path?: undefined; }` |
| [`NotificationAdminController.overview`](../src/modules/notifications/controllers/notifications.controller.ts#L48) | `{ counts: (PickEnumerable<NotificationDeliveryGroupByOutputTy…; rules: number; templates: number; policy: { workerAllowed: boolean; externalAllowed: boolean;… }` |
| [`NotificationAdminController.metadata`](../src/modules/notifications/controllers/notifications.controller.ts#L51) | `{ events: { id: string; name: string; }[]; reminderEvents: readonly ["leads.followup_due", "tasks.due", "proje…; channels: ("EMAIL" &#124; "IN_APP")[]; strategies: readonly ["SPECIFIC", "OWNER", "ASSIGNED", "MANAGER…; conditions: Record<string, string[]>; users: { id: string; name: string; }[]; roles: { id: string; name: string; }[] }` |
| [`NotificationAdminController.rules`](../src/modules/notifications/controllers/notifications.controller.ts#L54) | `{ id: string; name: string; createdAt: Date; version: number; active: boolean; recipients: JsonValue; conditions: JsonValue; eventType: string; mandatory: boolean; channels: JsonValue; templateIds: JsonValue; }[]` |
| [`NotificationAdminController.rule`](../src/modules/notifications/controllers/notifications.controller.ts#L57) | `{ id: string; name: string; createdAt: Date; version: number; active: boolean; recipients: JsonValue; conditions: JsonValue; eventType: string; mandatory: boolean; channels: JsonValue; templateIds: JsonValue; }` |
| [`NotificationAdminController.templates`](../src/modules/notifications/controllers/notifications.controller.ts#L60) | `{ items: { id: string; name: string; version: number; channel: NotificationChannel; message: string; subject: string; active: boolean; eventType: string; }[]; defaults: { subject: string; message: string; kind: string; }[]; }` |
| [`NotificationAdminController.template`](../src/modules/notifications/controllers/notifications.controller.ts#L63) | `{ id: string; name: string; version: number; channel: NotificationChannel; message: string; subject: string; active: boolean; eventType: string; }` |
| [`NotificationAdminController.preview`](../src/modules/notifications/controllers/notifications.controller.ts#L66) | `{ variables: readonly ["event", "module", "company", "reference"] &#124; readonly ["event", "module", "company", "reference", "link"]; subject: string; message: string; }` |
| [`NotificationAdminController.reminders`](../src/modules/notifications/controllers/notifications.controller.ts#L69) | `{ id: string; version: number; mode: string; active: boolean; maximum: number; eventType: string; offsetMinutes: number; intervalMinutes: number; lastScanAt: Date &#124; null; }[]` |
| [`NotificationAdminController.reminder`](../src/modules/notifications/controllers/notifications.controller.ts#L72) | `{ id: string; version: number; mode: string; active: boolean; maximum: number; eventType: string; offsetMinutes: number; intervalMinutes: number; lastScanAt: Date &#124; null; }` |
| [`NotificationAdminController.channels`](../src/modules/notifications/controllers/notifications.controller.ts#L75) | `{ workerAllowed: boolean; externalAllowed: boolean; smtpConfigured: boolean; id: number; version: number; processingEnabled: boolean; emailEnabled: boolean; inAppEnabled: boolean; retentionEnabled: boolean; retentionDays: number; maxAttempts: number; pollSeconds: number; activeFrom: Date &#124; null; supportCursorAt: Date &#124; null; supportCursorId: string &#124; null } &#124; { workerAllowed: boolean; externalAllowed: boolean; smtpConfigured: boolean; id: 1; processingEnabled: false; emailEnabled: false; inAppEnabled: true; retentionEnabled: false; retentionDays: 90; maxAttempts: 3; pollSeconds: 30; activeFrom: null; supportCursorAt: null; supportCursorId: null; version: 1 }` |
| [`NotificationAdminController.channel`](../src/modules/notifications/controllers/notifications.controller.ts#L78) | `{ workerAllowed: boolean; externalAllowed: boolean; smtpConfigured: boolean; id: number; version: number; processingEnabled: boolean; emailEnabled: boolean; inAppEnabled: boolean; retentionEnabled: boolean; retentionDays: number; maxAttempts: number; pollSeconds: number; activeFrom: Date &#124; null; supportCursorAt: Date &#124; null; supportCursorId: string &#124; null }` |
| [`NotificationAdminController.retentionPolicy`](../src/modules/notifications/controllers/notifications.controller.ts#L81) | `{ workerAllowed: boolean; externalAllowed: boolean; smtpConfigured: boolean; id: number; version: number; processingEnabled: boolean; emailEnabled: boolean; inAppEnabled: boolean; retentionEnabled: boolean; retentionDays: number; maxAttempts: number; pollSeconds: number; activeFrom: Date &#124; null; supportCursorAt: Date &#124; null; supportCursorId: string &#124; null } &#124; { workerAllowed: boolean; externalAllowed: boolean; smtpConfigured: boolean; id: 1; processingEnabled: false; emailEnabled: false; inAppEnabled: true; retentionEnabled: false; retentionDays: 90; maxAttempts: 3; pollSeconds: 30; activeFrom: null; supportCursorAt: null; supportCursorId: null; version: 1 }` |
| [`NotificationAdminController.retentionSettings`](../src/modules/notifications/controllers/notifications.controller.ts#L84) | `{ workerAllowed: boolean; externalAllowed: boolean; smtpConfigured: boolean; id: number; version: number; processingEnabled: boolean; emailEnabled: boolean; inAppEnabled: boolean; retentionEnabled: boolean; retentionDays: number; maxAttempts: number; pollSeconds: number; activeFrom: Date &#124; null; supportCursorAt: Date &#124; null; supportCursorId: string &#124; null }` |
| [`NotificationAdminController.previewCleanup`](../src/modules/notifications/controllers/notifications.controller.ts#L87) | `{ active: boolean; processing: boolean; cutoff: Date; eligible: number; }` |
| [`NotificationAdminController.history`](../src/modules/notifications/controllers/notifications.controller.ts#L90) | `{ page: number; size: number; total: number; items: { history: { number: number; startedAt: Date; reaso… }` |
| [`NotificationAdminController.retry`](../src/modules/notifications/controllers/notifications.controller.ts#L93) | `{ id: string; state: NotificationDeliveryState; dueAt: Date; }` |
| [`InsightsController.overview`](../src/modules/insights/controllers/insights.controller.ts#L18) | `{ sections: { key: "finance" &#124; "training" &#124; "support" &#124; "notifi…; canManage: boolean; reports: { canExport: boolean; key: string; label: string; p…; revision: number; widgets: ResolvedWidget[]; section: "finance" &#124; "training" &#124; "support" &#124; "notifications… }` |
| [`InsightsController.section`](../src/modules/insights/controllers/insights.controller.ts#L22) | `{ items: { key: string; metric?: Metric; error?: string; drillDown?: string; }[]; period: { from: string; to: string; previousFrom: string; previousTo: string; }; timezone: string; }` |
| [`InsightsController.dashboardOptions`](../src/modules/insights/controllers/insights.controller.ts#L28) | `Record<string, { id: string; name: string; }[]>` |
| [`InsightsController.preferences`](../src/modules/insights/controllers/insights.controller.ts#L34) | `{ revision: number; }` |
| [`InsightsController.resetPreferences`](../src/modules/insights/controllers/insights.controller.ts#L38) | `{ revision: number; }` |
| [`InsightsController.targets`](../src/modules/insights/controllers/insights.controller.ts#L42) | `{ id: string; name: string; }[]` |
| [`InsightsController.configuration`](../src/modules/insights/controllers/insights.controller.ts#L48) | `{ layout: { updatedAt: Date; section: string &#124; null; widgets:…; widgets: WidgetDefinition[] }` |
| [`InsightsController.save`](../src/modules/insights/controllers/insights.controller.ts#L54) | `{ revision: number; }` |
| [`InsightsController.reset`](../src/modules/insights/controllers/insights.controller.ts#L60) | `{ revision: number; }` |
| [`InsightsController.preview`](../src/modules/insights/controllers/insights.controller.ts#L66) | `{ widgets: ResolvedWidget[]; sections: ("finance" &#124; "training" &#124; "support" &#124; "notifications" &#124; "my-work" &#124; "management" &#124; "sales" &#124; "development" &#124; "hr")[]; section: "finance" &#124; "training" &#124; "support" &#124; "notifications" &#124; "my-work" &#124; "management" &#124; "sales" &#124; "development" &#124; "hr"; applies: boolean; }` |
| [`InsightsController.read`](../src/modules/insights/controllers/insights.controller.ts#L72) | `StreamableFile &#124; { export: "pdf" &#124; "csv" &#124; "xlsx"; organization: { displayName: string &#124; null; legalName: string &#124; n…; total: number; rows: Row[]; summary?: Point[] &#124; undefined } &#124; { export: "pdf" &#124; "csv" &#124; "xlsx"; organization: { displayName: string &#124; null; legalName: string &#124; n…; total: number; rows: { Batch: string; Name: string; Kind: TrainingKind; … } &#124; 10 additional variants` |
| [`InsightsController.reportOptions`](../src/modules/insights/controllers/insights.controller.ts#L78) | `Options` |
| [`InsightsController.export`](../src/modules/insights/controllers/insights.controller.ts#L84) | `StreamableFile &#124; { export: "pdf" &#124; "csv" &#124; "xlsx"; organization: { displayName: string &#124; null; legalName: string &#124; n…; total: number; rows: Row[]; summary?: Point[] &#124; undefined } &#124; { export: "pdf" &#124; "csv" &#124; "xlsx"; organization: { displayName: string &#124; null; legalName: string &#124; n…; total: number; rows: { Batch: string; Name: string; Kind: TrainingKind; … } &#124; 10 additional variants` |

TypeScript resolved 690 distinct handlers. 337 long types are summarized. Runtime examples and dispatcher checks remain in the approved regression work.

## Appendix F — Naming, placement and binding audit

Current paths are recorded for review. The audit found 311 files without an approved layer suffix among 653 maintained feature files, 26 provisional primary class/stem mismatches, and 141 flat files with a potential layer folder. The lists overlap the responsibility and binding work. A flat file in a small coherent feature can stay in place. Class comparison ignores case-only acronym differences and recognizes primary exported classes; files with several potential primary classes need manual review. Existing framework entries and recognized test conventions keep their required names. Feature-local guards and decorators can stay with the controller or DTO job when cohesive, and cross-feature auth adapters retain the shared framework boundary.

### Current files without an approved feature suffix

The exact set below includes 40 files with typed service-bound functions, implementation classes whose ownership must be reviewed, pure utilities, fixture support, and two DTO barrels. For the barrels, use direct DTO imports unless a meaningful shared DTO surface is required. Preserve existing test-runner conventions.

~~~text
src/modules/admin-dashboard/admin-dashboard-get-employee-activity.ts
src/modules/admin-dashboard/admin-dashboard-get-employee-tasks.ts
src/modules/admin-dashboard/admin-dashboard-get-leads-by-source.ts
src/modules/admin-dashboard/admin-dashboard-get-leads-summary.ts
src/modules/admin-dashboard/admin-dashboard.utils.ts
src/modules/admin-dashboard/dto/index.ts
src/modules/admin-dashboard/guards/super-admin.guard.ts
src/modules/attendance/attendance-check-in.ts
src/modules/attendance/attendance-check-out.ts
src/modules/attendance/attendance-get-attendance-history.ts
src/modules/attendance/attendance-get-today-attendance.ts
src/modules/attendance/attendance-interval.utils.ts
src/modules/attendance/attendance-start-break.ts
src/modules/attendance/attendance.utils.ts
src/modules/auth/auth-eligibility.ts
src/modules/auth/auth-hash-token.ts
src/modules/auth/auth-logout-all.ts
src/modules/auth/auth-service-test-fixture.ts
src/modules/auth/auth-verify-otp.ts
src/modules/auth/decorators/current-user.decorator.ts
src/modules/auth/decorators/public.decorator.ts
src/modules/auth/guards/jwt-auth.guard.ts
src/modules/auth/services/otp-email.ts
src/modules/billing/billing-access.ts
src/modules/billing/billing-adjustments.ts
src/modules/billing/billing-credit-release.ts
src/modules/billing/billing-debits.ts
src/modules/billing/billing-direct.ts
src/modules/billing/billing-document-settings.ts
src/modules/billing/billing-drafts.ts
src/modules/billing/billing-lifecycle.ts
src/modules/billing/billing-lookups.ts
src/modules/billing/billing-milestones.ts
src/modules/billing/billing-parties.ts
src/modules/billing/billing-pdf.ts
src/modules/billing/billing-policy.ts
src/modules/billing/billing-reads.ts
src/modules/billing/billing-recurrence.ts
src/modules/billing/billing-related.ts
src/modules/billing/billing-report-exports.ts
src/modules/billing/billing-report-totals.ts
src/modules/billing/billing-revision.ts
src/modules/billing/billing-rounding.ts
src/modules/billing/billing-schedule-capacity.ts
src/modules/billing/billing-schedules.ts
src/modules/billing/billing-sharing.ts
src/modules/billing/billing-source-tax.ts
src/modules/billing/billing-sources.ts
src/modules/billing/billing-stipend-report.ts
src/modules/billing/billing-supply.ts
src/modules/billing/billing-values.ts
src/modules/billing/billing-work-correction.ts
src/modules/billing/billing-work.ts
src/modules/billing/billing-xlsx.ts
src/modules/catalog/catalog-assignment-access.ts
src/modules/catalog/catalog-assignment-mutations.ts
src/modules/catalog/catalog-assignment-queries.ts
src/modules/catalog/catalog-course-plan-queries.ts
src/modules/catalog/catalog-course-queries.ts
src/modules/catalog/catalog-course-syllabus-queries.ts
src/modules/catalog/catalog-master-queries.ts
src/modules/catalog/catalog-media-files.ts
src/modules/catalog/catalog-media-owner.ts
src/modules/catalog/catalog-media-records.ts
src/modules/catalog/catalog-offering-queries.ts
src/modules/catalog/catalog-offering-records.ts
src/modules/catalog/catalog-program-fields.ts
src/modules/catalog/catalog-test-fixture.ts
src/modules/catalog/course-pricing.ts
src/modules/catalog/course-test-fixture.ts
src/modules/catalog/internship-financials.ts
src/modules/change-orders/change-order-access.ts
src/modules/change-orders/change-order-approvals.ts
src/modules/change-orders/change-order-pricing.ts
src/modules/clients/client-permissions.ts
src/modules/commercial-documents/commercial-pdf-markup.ts
src/modules/commercial-documents/commercial-privacy.interceptor.ts
src/modules/commercial-documents/document-permissions.ts
src/modules/commercial-documents/document-projection.ts
src/modules/commercial-documents/document-template-config.ts
src/modules/commercial-engagement/acceptance-values.ts
src/modules/commercial-engagement/change-order-acceptance.ts
src/modules/deals/deal-permissions.ts
src/modules/deals/deal-pricing.ts
src/modules/insights/insight-access.ts
src/modules/insights/insight-contract.ts
src/modules/insights/insight-lookup.ts
src/modules/insights/insight-period.ts
src/modules/insights/insight-query.ts
src/modules/insights/insights-export.ts
src/modules/insights/layout-repository.ts
src/modules/insights/layout-resolution.ts
src/modules/insights/report-catalog.ts
src/modules/insights/repositories/approval-metrics.ts
src/modules/insights/repositories/approval-queue-filters.ts
src/modules/insights/repositories/billing-service-projection.ts
src/modules/insights/repositories/execution-metrics.ts
src/modules/insights/repositories/execution-scope.ts
src/modules/insights/repositories/filter-options.ts
src/modules/insights/repositories/finance-metrics.ts
src/modules/insights/repositories/finance-report-rows.ts
src/modules/insights/repositories/finance-reports.ts
src/modules/insights/repositories/insight-aging.ts
src/modules/insights/repositories/management-exceptions.ts
src/modules/insights/repositories/notification-metrics.ts
src/modules/insights/repositories/notification-report-scan.ts
src/modules/insights/repositories/notification-source-scope.ts
src/modules/insights/repositories/operational-approvals.ts
src/modules/insights/repositories/payment-project-scope.ts
src/modules/insights/repositories/personal-contributions.ts
src/modules/insights/repositories/personal-metrics.ts
src/modules/insights/repositories/personal-performance-report.ts
src/modules/insights/repositories/project-cost-reports.ts
src/modules/insights/repositories/project-record-reports.ts
src/modules/insights/repositories/project-risk-projections.ts
src/modules/insights/repositories/report-rows.ts
src/modules/insights/repositories/sales-attribution.ts
src/modules/insights/repositories/sales-metrics.ts
src/modules/insights/repositories/sales-performance.ts
src/modules/insights/repositories/sales-record-reports.ts
src/modules/insights/repositories/sales-scope.ts
src/modules/insights/repositories/sales-staff-report.ts
src/modules/insights/repositories/support-metrics.ts
src/modules/insights/repositories/support-report-rows.ts
src/modules/insights/repositories/training-financial-scope.ts
src/modules/insights/repositories/training-linked-report.ts
src/modules/insights/repositories/training-metrics.ts
src/modules/insights/repositories/training-record-reports.ts
src/modules/insights/repositories/training-staff-report.ts
src/modules/insights/repositories/training-stipend-report.ts
src/modules/insights/repositories/training-workload.ts
src/modules/insights/repositories/workforce-availability.ts
src/modules/insights/repositories/workforce-metrics.ts
src/modules/insights/repositories/workforce-record-reports.ts
src/modules/insights/widget-drilldowns.ts
src/modules/insights/widget-registry.ts
src/modules/leads/dto/index.ts
src/modules/leads/lead-enquiry.ts
src/modules/leads/lead-pipeline-queries.ts
src/modules/leave/leave-apply-leave-request.ts
src/modules/leave/leave-calendar-rules.ts
src/modules/leave/leave-cancel-leave-request.ts
src/modules/leave/leave-create-leave-type.ts
src/modules/leave/leave-delete-holiday.ts
src/modules/leave/leave-get-holidays.ts
src/modules/leave/leave-get-leave-requests.ts
src/modules/leave/leave-review-cancellation-request.ts
src/modules/leave/leave-review-leave-request.ts
src/modules/leave/leave-service-test-fixture.ts
src/modules/leave/leave.utils.ts
src/modules/notifications/notification-channels.ts
src/modules/notifications/notification-config-input.ts
src/modules/notifications/notification-config.ts
src/modules/notifications/notification-envelope.ts
src/modules/notifications/notification-events.ts
src/modules/notifications/notification-history.ts
src/modules/notifications/notification-inbox.ts
src/modules/notifications/notification-ingest.ts
src/modules/notifications/notification-leases.ts
src/modules/notifications/notification-recipients.ts
src/modules/notifications/notification-record-access.ts
src/modules/notifications/notification-records.ts
src/modules/notifications/notification-reminder-sources.ts
src/modules/notifications/notification-reminders.ts
src/modules/notifications/notification-retention.ts
src/modules/notifications/notification-worker.ts
src/modules/payments/bank-recon-helpers.ts
src/modules/payments/bank-reconciliation.ts
src/modules/payments/bank-statement-parser.ts
src/modules/payments/financial-periods.guard.ts
src/modules/payments/financial-periods.ts
src/modules/payments/payment-access.ts
src/modules/payments/payment-allocations.ts
src/modules/payments/payment-approval-round.ts
src/modules/payments/payment-cheque-hold.ts
src/modules/payments/payment-collection-read.ts
src/modules/payments/payment-draft-edit.ts
src/modules/payments/payment-exports.ts
src/modules/payments/payment-gateway-contract.ts
src/modules/payments/payment-gateway.ts
src/modules/payments/payment-gst-context.ts
src/modules/payments/payment-gst-helpers.ts
src/modules/payments/payment-gst.ts
src/modules/payments/payment-invoice-gst.ts
src/modules/payments/payment-lifecycle.ts
src/modules/payments/payment-parties.ts
src/modules/payments/payment-permissions.ts
src/modules/payments/payment-policy.ts
src/modules/payments/payment-reads.ts
src/modules/payments/payment-receipt-sharing.ts
src/modules/payments/payment-receipts.ts
src/modules/payments/payment-refunds.ts
src/modules/payments/payment-reminders.ts
src/modules/payments/payment-report-attribution.ts
src/modules/payments/payment-report-period.ts
src/modules/payments/payment-reports.ts
src/modules/payments/payment-restriction-lines.ts
src/modules/payments/payment-restrictions.guard.ts
src/modules/payments/payment-reversals.ts
src/modules/payments/payment-statements.ts
src/modules/payments/payment-values.ts
src/modules/payments/stipend-disbursements.ts
src/modules/projects/execution-audit.ts
src/modules/projects/execution-permissions.ts
src/modules/projects/project-access.ts
src/modules/projects/project-commercial-values.ts
src/modules/projects/project-commercial.ts
src/modules/projects/project-costing.ts
src/modules/projects/project-deliverables.ts
src/modules/projects/project-input.ts
src/modules/projects/project-lifecycle.ts
src/modules/projects/project-lookups.ts
src/modules/projects/project-milestones.ts
src/modules/projects/project-overview.ts
src/modules/projects/project-progress.ts
src/modules/projects/project-team.ts
src/modules/projects/task-execution.ts
src/modules/projects/work-context.ts
src/modules/projects/work-intervals.ts
src/modules/projects/work-logs.ts
src/modules/projects/work-timers.ts
src/modules/proposals/proposal-access.ts
src/modules/proposals/proposal-content.ts
src/modules/proposals/proposal-lookups.ts
src/modules/proposals/proposal-snapshots.ts
src/modules/quotations/quotation-access.ts
src/modules/quotations/quotation-approval.ts
src/modules/quotations/quotation-calculation.ts
src/modules/quotations/quotation-draft.ts
src/modules/quotations/quotation-history.ts
src/modules/quotations/quotation-input.ts
src/modules/quotations/quotation-items.ts
src/modules/quotations/quotation-permissions.ts
src/modules/quotations/quotation-snapshot.ts
src/modules/quotations/quotation-sources.ts
src/modules/quotations/quotation-tax.ts
src/modules/quotations/quotation-transactions.ts
src/modules/settings/commercial-tax-context.ts
src/modules/settings/documents/document-numbering.ts
src/modules/settings/documents/document-permissions.ts
src/modules/settings/documents/document-preferences.ts
src/modules/settings/finance-settings.ts
src/modules/settings/organization-settings.ts
src/modules/settings/settings-branding.ts
src/modules/settings/settings-input.ts
src/modules/settings/settings-permissions.ts
src/modules/settings/settings-secrets.ts
src/modules/settings/settings-store.ts
src/modules/settings/tax-settings.ts
src/modules/support/support-access.ts
src/modules/support/support-attachments.ts
src/modules/support/support-conversation.ts
src/modules/support/support-events.ts
src/modules/support/support-input.ts
src/modules/support/support-lifecycle.ts
src/modules/support/support-links.ts
src/modules/support/support-permissions.ts
src/modules/support/support-reads.ts
src/modules/support/support-references.ts
src/modules/support/support-settings.ts
src/modules/support/support-tickets.ts
src/modules/support/support-work.ts
src/modules/tasks/storage/file-validation.utils.ts
src/modules/tasks/storage/local-storage.provider.ts
src/modules/tasks/storage/multer-task-attachment.config.ts
src/modules/tasks/storage/storage-provider.interface.ts
src/modules/tasks/task-time.utils.ts
src/modules/tasks/tasks-build-actor-context.ts
src/modules/tasks/tasks-create-task.ts
src/modules/tasks/tasks-find-tasks.ts
src/modules/tasks/tasks-get-task-history.ts
src/modules/tasks/tasks-reassign-task.ts
src/modules/tasks/tasks-service-test-fixture.ts
src/modules/tasks/tasks-update-task.ts
src/modules/tasks/tasks-visibility.helper.ts
src/modules/tasks/tasks-workflow-build-actor-context.ts
src/modules/tasks/tasks-workflow-list-attachments.ts
src/modules/tasks/tasks-workflow-list-comments.ts
src/modules/tasks/tasks-workflow-request-changes-on-review.ts
src/modules/tasks/tasks-workflow-submit-task-for-review.ts
src/modules/training/training-access.ts
src/modules/training/training-attendance.ts
src/modules/training/training-batches.ts
src/modules/training/training-commercial.ts
src/modules/training/training-conflicts.ts
src/modules/training/training-dates.ts
src/modules/training/training-enrollments.ts
src/modules/training/training-learning.ts
src/modules/training/training-payment-source.ts
src/modules/training/training-permissions.ts
src/modules/training/training-progress-projection.ts
src/modules/training/training-progress.ts
src/modules/training/training-queries.ts
src/modules/training/training-schedule.ts
src/modules/training/training-stipends.ts
src/modules/training/training-work-context.ts
src/modules/users/dto/is-valid-user-profile.decorator.ts
src/modules/users/users-add-roles.ts
src/modules/users/users-create.ts
src/modules/users/users-find-all.ts
src/modules/users/users-get-effective-permissions.ts
src/modules/users/users-replace-departments.ts
src/modules/users/users-resolve-actor-data-scope.ts
src/modules/users/users-restore.ts
src/modules/users/users-routes-accounts.ts
src/modules/users/users-routes-assignments.ts
src/modules/users/users-routes-base.ts
src/modules/users/users-routes-lifecycle.ts
src/modules/users/users-service-test-fixture.ts
src/modules/users/users-update-status.ts
src/modules/users/users-update.ts
~~~

### Primary class and stem review

| Current file | Current class | Name matching current stem |
|---|---|---|
| [`src/modules/change-orders/change-orders.service.ts`](../src/modules/change-orders/services/change-orders.service.ts) | `ChangeOrders` | `ChangeOrdersService` |
| [`src/modules/clients/client-access.service.ts`](../src/modules/clients/services/client-access.service.ts) | `ClientAccess` | `ClientAccessService` |
| [`src/modules/clients/client-children.service.ts`](../src/modules/clients/services/client-children.service.ts) | `ClientChildren` | `ClientChildrenService` |
| [`src/modules/clients/client-persistence.service.ts`](../src/modules/clients/services/client-persistence.service.ts) | `ClientPersistence` | `ClientPersistenceService` |
| [`src/modules/clients/client-relationships.service.ts`](../src/modules/clients/services/client-relationships.service.ts) | `ClientRelationships` | `ClientRelationshipsService` |
| [`src/modules/commercial-documents/commercial-media.service.ts`](../src/modules/commercial-documents/commercial-media.service.ts) | `CommercialMedia` | `CommercialMediaService` |
| [`src/modules/commercial-documents/commercial-pdf.service.ts`](../src/modules/commercial-documents/commercial-pdf.service.ts) | `CommercialPdf` | `CommercialPdfService` |
| [`src/modules/commercial-documents/document-templates.service.ts`](../src/modules/commercial-documents/document-templates.service.ts) | `DocumentTemplates` | `DocumentTemplatesService` |
| [`src/modules/commercial-documents/issued-documents.service.ts`](../src/modules/commercial-documents/issued-documents.service.ts) | `IssuedDocuments` | `IssuedDocumentsService` |
| [`src/modules/commercial-engagement/commercial-communication.service.ts`](../src/modules/commercial-engagement/services/commercial-communication.service.ts) | `CommercialCommunication` | `CommercialCommunicationService` |
| [`src/modules/commercial-engagement/document-links.service.ts`](../src/modules/commercial-engagement/services/document-links.service.ts) | `DocumentLinks` | `DocumentLinksService` |
| [`src/modules/commercial-engagement/selection-approval.service.ts`](../src/modules/commercial-engagement/services/selection-approval.service.ts) | `SelectionApproval` | `SelectionApprovalService` |
| [`src/modules/deals/deal-access.service.ts`](../src/modules/deals/services/deal-access.service.ts) | `DealAccess` | `DealAccessService` |
| [`src/modules/deals/deal-audit.service.ts`](../src/modules/deals/services/deal-audit.service.ts) | `DealAudit` | `DealAuditService` |
| [`src/modules/deals/deal-commercial.service.ts`](../src/modules/deals/services/deal-commercial.service.ts) | `DealCommercial` | `DealCommercialService` |
| [`src/modules/deals/deal-conversion.service.ts`](../src/modules/deals/services/deal-conversion.service.ts) | `DealConversion` | `DealConversionService` |
| [`src/modules/deals/deal-reads.service.ts`](../src/modules/deals/services/deal-reads.service.ts) | `DealReads` | `DealReadsService` |
| [`src/modules/projects/projects.service.ts`](../src/modules/projects/projects.service.ts) | `Projects` | `ProjectsService` |
| [`src/modules/proposals/proposals.service.ts`](../src/modules/proposals/services/proposals.service.ts) | `Proposals` | `ProposalsService` |
| [`src/modules/quotations/quotation-costs.service.ts`](../src/modules/quotations/quotation-costs.service.ts) | `QuotationCosts` | `QuotationCostsService` |
| [`src/modules/quotations/quotation-drafts.service.ts`](../src/modules/quotations/quotation-drafts.service.ts) | `QuotationDrafts` | `QuotationDraftsService` |
| [`src/modules/quotations/quotation-lifecycle.service.ts`](../src/modules/quotations/quotation-lifecycle.service.ts) | `QuotationLifecycle` | `QuotationLifecycleService` |
| [`src/modules/quotations/quotation-lookups.service.ts`](../src/modules/quotations/quotation-lookups.service.ts) | `QuotationLookups` | `QuotationLookupsService` |
| [`src/modules/quotations/quotation-reads.service.ts`](../src/modules/quotations/quotation-reads.service.ts) | `QuotationReads` | `QuotationReadsService` |
| [`src/modules/quotations/quotation-rules.service.ts`](../src/modules/quotations/quotation-rules.service.ts) | `QuotationRules` | `QuotationRulesService` |
| [`src/modules/quotations/quotation.controller.ts`](../src/modules/quotations/quotation.controller.ts) | `QuotationsController` | `QuotationController` |

For the current Quotations controller, Section 4 proposes renaming the file to match its cohesive plural class, with the route order preserved. Other stem-based suggestions describe the naming change alone.

### Possible folder moves

The following currently flat files already have an approved layer suffix. Placement depends on the responsibility and feature size. Module roots and co-located specs stay with their owner.

~~~text
src/modules/admin-dashboard/admin-dashboard.controller.ts → controllers/
src/modules/admin-dashboard/admin-dashboard.service.ts → services/
src/modules/attendance/attendance-access.service.ts → services/
src/modules/attendance/attendance-calculation.service.ts → services/
src/modules/attendance/attendance-correction.controller.ts → controllers/
src/modules/attendance/attendance-correction.service.ts → services/
src/modules/attendance/attendance-overtime.controller.ts → controllers/
src/modules/attendance/attendance-overtime.service.ts → services/
src/modules/attendance/attendance-reconciliation.controller.ts → controllers/
src/modules/attendance/attendance-reconciliation.service.ts → services/
src/modules/attendance/attendance-shifts.controller.ts → controllers/
src/modules/attendance/attendance-shifts.service.ts → services/
src/modules/attendance/attendance-wfh.controller.ts → controllers/
src/modules/attendance/attendance-wfh.service.ts → services/
src/modules/attendance/attendance.controller.ts → controllers/
src/modules/attendance/attendance.service.ts → services/
src/modules/auth/auth.controller.ts → controllers/
src/modules/auth/auth.service.ts → services/
src/modules/billing/billing-sharing.controller.ts → controllers/
src/modules/billing/billing.controller.ts → controllers/
src/modules/catalog/catalog-access.service.ts → services/
src/modules/catalog/catalog-assignments.controller.ts → controllers/
src/modules/catalog/catalog-code.service.ts → services/
src/modules/catalog/catalog-course-plans.controller.ts → controllers/
src/modules/catalog/catalog-course-plans.service.ts → services/
src/modules/catalog/catalog-course-syllabus.controller.ts → controllers/
src/modules/catalog/catalog-course-syllabus.service.ts → services/
src/modules/catalog/catalog-courses.controller.ts → controllers/
src/modules/catalog/catalog-courses.service.ts → services/
src/modules/catalog/catalog-internship-plans.controller.ts → controllers/
src/modules/catalog/catalog-internship-plans.service.ts → services/
src/modules/catalog/catalog-internships.controller.ts → controllers/
src/modules/catalog/catalog-internships.service.ts → services/
src/modules/catalog/catalog-lookups.controller.ts → controllers/
src/modules/catalog/catalog-masters.controller.ts → controllers/
src/modules/catalog/catalog-masters.service.ts → services/
src/modules/catalog/catalog-media.controller.ts → controllers/
src/modules/catalog/catalog-media.service.ts → services/
src/modules/catalog/catalog-offerings.controller.ts → controllers/
src/modules/catalog/catalog-offerings.service.ts → services/
src/modules/catalog/catalog-persistence.service.ts → services/
src/modules/catalog/catalog-programs.service.ts → services/
src/modules/change-orders/change-orders.controller.ts → controllers/
src/modules/change-orders/change-orders.service.ts → services/
src/modules/clients/client-access.service.ts → services/
src/modules/clients/client-children.controller.ts → controllers/
src/modules/clients/client-children.service.ts → services/
src/modules/clients/client-persistence.service.ts → services/
src/modules/clients/client-relationships.service.ts → services/
src/modules/clients/client.controller.ts → controllers/
src/modules/clients/client.dto.ts → dto/
src/modules/clients/client.service.ts → services/
src/modules/commercial-documents/commercial-media.service.ts → services/
src/modules/commercial-documents/commercial-pdf.service.ts → services/
src/modules/commercial-documents/document-templates.controller.ts → controllers/
src/modules/commercial-documents/document-templates.service.ts → services/
src/modules/commercial-documents/issued-documents.service.ts → services/
src/modules/commercial-engagement/acceptance-evidence.controller.ts → controllers/
src/modules/commercial-engagement/commercial-communication.service.ts → services/
src/modules/commercial-engagement/commercial-engagement.controller.ts → controllers/
src/modules/commercial-engagement/document-links.service.ts → services/
src/modules/commercial-engagement/public-documents.controller.ts → controllers/
src/modules/commercial-engagement/quotation-acceptance.service.ts → services/
src/modules/commercial-engagement/selection-approval.service.ts → services/
src/modules/deals/deal-access.service.ts → services/
src/modules/deals/deal-audit.service.ts → services/
src/modules/deals/deal-commercial.service.ts → services/
src/modules/deals/deal-conversion.service.ts → services/
src/modules/deals/deal-reads.service.ts → services/
src/modules/deals/deal.dto.ts → dto/
src/modules/deals/deal.service.ts → services/
src/modules/deals/deals.controller.ts → controllers/
src/modules/deals/lead-business-conversion.controller.ts → controllers/
src/modules/departments/departments.controller.ts → controllers/
src/modules/departments/departments.service.ts → services/
src/modules/insights/dashboard.service.ts → services/
src/modules/insights/insights.controller.ts → controllers/
src/modules/insights/layout.service.ts → services/
src/modules/insights/reports.service.ts → services/
src/modules/leads/lead-activities.service.ts → services/
src/modules/leads/lead-assignment.service.ts → services/
src/modules/leads/lead-catalog.service.ts → services/
src/modules/leads/lead-code.service.ts → services/
src/modules/leads/lead-date.util.ts → utils/
src/modules/leads/lead-followups.service.ts → services/
src/modules/leads/lead-imports.service.ts → services/
src/modules/leads/lead-phone.util.ts → utils/
src/modules/leads/lead-pipeline.service.ts → services/
src/modules/leads/lead-reads.service.ts → services/
src/modules/leads/lead-sources.service.ts → services/
src/modules/leads/lead-writes.service.ts → services/
src/modules/leads/leads-activity.controller.ts → controllers/
src/modules/leads/leads-catalog.controller.ts → controllers/
src/modules/leads/leads-import-export.controller.ts → controllers/
src/modules/leads/leads-pipeline.controller.ts → controllers/
src/modules/leads/leads-public.controller.ts → controllers/
src/modules/leads/leads.controller.ts → controllers/
src/modules/leads/leads.service.ts → services/
src/modules/leave/leave.controller.ts → controllers/
src/modules/leave/leave.service.ts → services/
src/modules/notifications/notifications.controller.ts → controllers/
src/modules/payments/payments-ops.controller.ts → controllers/
src/modules/payments/payments.controller.ts → controllers/
src/modules/payments/public-payments.controller.ts → controllers/
src/modules/permissions/permissions.controller.ts → controllers/
src/modules/permissions/permissions.service.ts → services/
src/modules/projects/project-documents.controller.ts → controllers/
src/modules/projects/projects.controller.ts → controllers/
src/modules/projects/projects.service.ts → services/
src/modules/projects/work-logs.controller.ts → controllers/
src/modules/proposals/proposal-attachments.controller.ts → controllers/
src/modules/proposals/proposals.controller.ts → controllers/
src/modules/proposals/proposals.service.ts → services/
src/modules/quotations/quotation-costs.service.ts → services/
src/modules/quotations/quotation-documents.controller.ts → controllers/
src/modules/quotations/quotation-drafts.service.ts → services/
src/modules/quotations/quotation-lifecycle.service.ts → services/
src/modules/quotations/quotation-lookups.service.ts → services/
src/modules/quotations/quotation-reads.service.ts → services/
src/modules/quotations/quotation-rules.controller.ts → controllers/
src/modules/quotations/quotation-rules.service.ts → services/
src/modules/quotations/quotation.controller.ts → controllers/
src/modules/roles/roles.controller.ts → controllers/
src/modules/roles/roles.service.ts → services/
src/modules/settings/settings-brand.controller.ts → controllers/
src/modules/settings/settings.controller.ts → controllers/
src/modules/support/support.controller.ts → controllers/
src/modules/tasks/task-code.service.ts → services/
src/modules/tasks/task-timer-auto-pause.service.ts → services/
src/modules/tasks/tasks-reports.service.ts → services/
src/modules/tasks/tasks-timer.service.ts → services/
src/modules/tasks/tasks-workflow.service.ts → services/
src/modules/tasks/tasks.controller.ts → controllers/
src/modules/tasks/tasks.service.ts → services/
src/modules/training/training-batches.controller.ts → controllers/
src/modules/training/training-documents.controller.ts → controllers/
src/modules/training/training-operations.controller.ts → controllers/
src/modules/training/training-queries.controller.ts → controllers/
src/modules/training/training.dto.ts → dto/
src/modules/users/users.controller.ts → controllers/
src/modules/users/users.service.ts → services/
~~~

### Typed service-bound implementation files

| Current source | Bound functions |
|---|---:|
| [`src/modules/admin-dashboard/admin-dashboard-get-employee-activity.ts`](../src/modules/admin-dashboard/admin-dashboard-get-employee-activity.ts) | 2 |
| [`src/modules/admin-dashboard/admin-dashboard-get-employee-tasks.ts`](../src/modules/admin-dashboard/admin-dashboard-get-employee-tasks.ts) | 2 |
| [`src/modules/admin-dashboard/admin-dashboard-get-leads-by-source.ts`](../src/modules/admin-dashboard/admin-dashboard-get-leads-by-source.ts) | 1 |
| [`src/modules/admin-dashboard/admin-dashboard-get-leads-summary.ts`](../src/modules/admin-dashboard/admin-dashboard-get-leads-summary.ts) | 3 |
| [`src/modules/attendance/attendance-check-in.ts`](../src/modules/attendance/attendance-check-in.ts) | 1 |
| [`src/modules/attendance/attendance-check-out.ts`](../src/modules/attendance/attendance-check-out.ts) | 1 |
| [`src/modules/attendance/attendance-get-attendance-history.ts`](../src/modules/attendance/attendance-get-attendance-history.ts) | 2 |
| [`src/modules/attendance/attendance-get-today-attendance.ts`](../src/modules/attendance/attendance-get-today-attendance.ts) | 1 |
| [`src/modules/attendance/attendance-start-break.ts`](../src/modules/attendance/attendance-start-break.ts) | 2 |
| [`src/modules/auth/auth-hash-token.ts`](../src/modules/auth/auth-hash-token.ts) | 5 |
| [`src/modules/auth/auth-logout-all.ts`](../src/modules/auth/auth-logout-all.ts) | 2 |
| [`src/modules/auth/auth-verify-otp.ts`](../src/modules/auth/auth-verify-otp.ts) | 3 |
| [`src/modules/leave/leave-apply-leave-request.ts`](../src/modules/leave/leave-apply-leave-request.ts) | 1 |
| [`src/modules/leave/leave-cancel-leave-request.ts`](../src/modules/leave/leave-cancel-leave-request.ts) | 1 |
| [`src/modules/leave/leave-create-leave-type.ts`](../src/modules/leave/leave-create-leave-type.ts) | 6 |
| [`src/modules/leave/leave-delete-holiday.ts`](../src/modules/leave/leave-delete-holiday.ts) | 6 |
| [`src/modules/leave/leave-get-holidays.ts`](../src/modules/leave/leave-get-holidays.ts) | 5 |
| [`src/modules/leave/leave-get-leave-requests.ts`](../src/modules/leave/leave-get-leave-requests.ts) | 5 |
| [`src/modules/leave/leave-review-cancellation-request.ts`](../src/modules/leave/leave-review-cancellation-request.ts) | 3 |
| [`src/modules/leave/leave-review-leave-request.ts`](../src/modules/leave/leave-review-leave-request.ts) | 1 |
| [`src/modules/tasks/tasks-build-actor-context.ts`](../src/modules/tasks/tasks-build-actor-context.ts) | 2 |
| [`src/modules/tasks/tasks-create-task.ts`](../src/modules/tasks/tasks-create-task.ts) | 1 |
| [`src/modules/tasks/tasks-find-tasks.ts`](../src/modules/tasks/tasks-find-tasks.ts) | 3 |
| [`src/modules/tasks/tasks-get-task-history.ts`](../src/modules/tasks/tasks-get-task-history.ts) | 5 |
| [`src/modules/tasks/tasks-reassign-task.ts`](../src/modules/tasks/tasks-reassign-task.ts) | 2 |
| [`src/modules/tasks/tasks-update-task.ts`](../src/modules/tasks/tasks-update-task.ts) | 1 |
| [`src/modules/tasks/tasks-workflow-build-actor-context.ts`](../src/modules/tasks/tasks-workflow-build-actor-context.ts) | 4 |
| [`src/modules/tasks/tasks-workflow-list-attachments.ts`](../src/modules/tasks/tasks-workflow-list-attachments.ts) | 7 |
| [`src/modules/tasks/tasks-workflow-list-comments.ts`](../src/modules/tasks/tasks-workflow-list-comments.ts) | 4 |
| [`src/modules/tasks/tasks-workflow-request-changes-on-review.ts`](../src/modules/tasks/tasks-workflow-request-changes-on-review.ts) | 5 |
| [`src/modules/tasks/tasks-workflow-submit-task-for-review.ts`](../src/modules/tasks/tasks-workflow-submit-task-for-review.ts) | 2 |
| [`src/modules/users/users-add-roles.ts`](../src/modules/users/users-add-roles.ts) | 2 |
| [`src/modules/users/users-create.ts`](../src/modules/users/users-create.ts) | 1 |
| [`src/modules/users/users-find-all.ts`](../src/modules/users/users-find-all.ts) | 2 |
| [`src/modules/users/users-get-effective-permissions.ts`](../src/modules/users/users-get-effective-permissions.ts) | 2 |
| [`src/modules/users/users-replace-departments.ts`](../src/modules/users/users-replace-departments.ts) | 2 |
| [`src/modules/users/users-resolve-actor-data-scope.ts`](../src/modules/users/users-resolve-actor-data-scope.ts) | 3 |
| [`src/modules/users/users-restore.ts`](../src/modules/users/users-restore.ts) | 2 |
| [`src/modules/users/users-update-status.ts`](../src/modules/users/users-update-status.ts) | 2 |
| [`src/modules/users/users-update.ts`](../src/modules/users/users-update.ts) | 2 |

Appendix C identifies every receiving service member and exact source location.
