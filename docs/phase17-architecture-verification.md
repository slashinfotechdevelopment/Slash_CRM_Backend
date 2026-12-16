# Phase 17.1C architecture verification

**Phase 17.1C implementation record**

The sealed candidate is backend-only. The production build, strict architecture check, full TypeScript check and 389 existing unit tests passed. The compiled comparison matched all 726 operations and all 88 overlap pairs. Independent QA and controlled development promotion are recorded below.

## Open decisions and limits

- **CORS.** The existing credentialed origin behavior remains in place. The trusted-origin configuration is a separate approval and was deferred by the implementation scope.
- **Protected-module lint.** Four pre-existing findings remain in Billing under Pass A. The protected pass moved and renamed responsibilities, route constants and dependency tokens. It preserved the existing sanitizers and field selections. Optional cleanup requires approval.
  - `src/modules/billing/utils/billing-invoice-workbook.util.ts:8` `eslint(no-control-regex)` Unexpected control characters
  - `src/modules/billing/services/billing-sources.service.ts:49` `eslint(no-unused-vars)` Variable 'acceptedOn' is declared but never used. Unused variables should start with a '_'.
  - `src/modules/billing/services/billing-sources.service.ts:49` `eslint(no-unused-vars)` Variable 'frozenRate' is declared but never used. Unused variables should start with a '_'.
  - `src/modules/billing/services/billing-report-exports.service.ts:20` `eslint(no-control-regex)` Unexpected control characters
- Manual validators continue to receive unparsed body and query values where their existing parser enforces the wire contract. Typed actor and request bindings and supported Prisma projections replaced broader implementation types where their semantics could be preserved.
- No guarded isolated database URL was configured during implementation. Normal-development verification used read-only checks, and independent runtime E2E, finance, authorization, concurrency and browser checks remain open.
- The archived diff preserves original trailing whitespace in relocated SQL templates. Three changed fixture metadata queries use the connected test schema through `DATABASE()` and retain their surrounding SQL layout. The accumulated diff review is in `evidence/accumulated-diff-review.json`.

## Checkpoints

| Checkpoint | Verified result |
| --- | --- |
| 1 · Original snapshot, inventory and guardrails | Runnable baseline, original source manifest, API and unit captures, baseline TypeScript and lint, initial architecture checker, AGENTS.md and six skills |
| 2 · High-risk backend responsibilities | Task, Attendance, Leave, Roles, Departments and Media split by responsibility. Production build and compiled API comparisons passed. |
| 3 · Remaining modules | Auth, Users and Dashboard service ownership, Lead delegation cleanup, controller business workflows, naming, route declarations, protected Pass A last and a production build |
| 4 · Quality, documentation and sealing | Complete final verification, strict enforcement and five checker tests, 26 feature READMEs, candidate metadata and independent handoff |

## Measured results

| Metric | Baseline | Candidate |
| --- | ---: | ---: |
| Maintained source and test files | 955 | 1105 |
| Measured feature directories | 26 | 26 |
| Nest modules | 35 | 35 |
| Nest controllers | 67 | 75 |
| Service-named classes | 80 | 283 |
| Repository-named classes | 1 | 12 |
| Repository files | 41 | 67 |
| Maximum code lines | 1626 | 293 |
| Files over 300 code lines | 20 | 0 |
| Naming violations | 304 | 0 |
| Primary-class mismatches | 26 | 0 |
| Typed-this functions | 107 | 0 |
| Artificial operation aliases | 107 | 0 |
| Explicit any nodes in measured application sources | 264 | 127 |
| Detected forwarding methods | 12 | 6 |
| Emitted runtime import cycles | 3 | 0 |
| Nest module import cycles | 0 | 0 |
| Controller-owned business workflows confirmed in the inventory | 7 | 0 |
| TypeScript diagnostics | 19 | 0 |
| Lint warnings | 78 | 4 |
| Existing unit suites | 54 | 60 |
| Existing unit cases | 389 | 389 |
| Compiled API operations | 726 | 726 |
| Same-verb overlap pairs | 88 | 88 |

The maximum is in `src/modules/tasks/services/task-read.service.ts`. Naming and class findings apply the same feature rule on both sources. The one explicit native storage provider filename exception is `src/modules/tasks/storage/local-storage.provider.ts`. Framework guard, decorator, interceptor, filter, pipe and config suffixes and native E2E names remain recognized.

## Oversized files

| Original file | Original code lines | Responsibility boundaries |
| --- | ---: | --- |
| `src/modules/attendance/attendance-calculation.service.ts` | 576 | Shared calendar and interval utilities plus calculation and break allocation jobs |
| `src/modules/attendance/attendance-correction.service.ts` | 967 | Request, list, review, target record, recalculation and caller-transaction session persistence |
| `src/modules/attendance/attendance-overtime.service.ts` | 527 | Request, scoped reads and review services |
| `src/modules/attendance/attendance-reconciliation.service.ts` | 936 | Run, query, anomaly, per-record reconciliation and calculation outcomes |
| `src/modules/attendance/attendance-shifts.service.ts` | 661 | Shift definitions, assignments, scoped queries and projections |
| `src/modules/attendance/attendance-wfh.service.ts` | 380 | WFH request, query, review and projection |
| `src/modules/attendance/attendance.utils.ts` | 411 | Calendar, display and interval utilities |
| `src/modules/departments/departments.service.ts` | 369 | Department read and lifecycle services and shared projection |
| `src/modules/leave/leave.controller.ts` | 419 | Calendar, balance, policy and request controllers |
| `src/modules/roles/roles.service.spec.ts` | 348 | Shared fixture plus delegation, lifecycle and grant cases |
| `src/modules/roles/roles.service.ts` | 479 | Delegation, lifecycle, grants and a role query repository |
| `src/modules/tasks/storage/file-validation.utils.spec.ts` | 312 | File format and archive scanner suites |
| `src/modules/tasks/storage/file-validation.utils.ts` | 421 | File, format and archive validation utilities |
| `src/modules/tasks/storage/media-storage.service.ts` | 545 | Media upload, download and lifecycle responsibilities |
| `src/modules/tasks/tasks-reports.service.ts` | 1626 | Six reporting services and the authoritative completion calculation |
| `src/modules/tasks/tasks-timer.service.spec.ts` | 434 | Start, stop and status suites with existing cases |
| `src/modules/tasks/tasks-timer.service.ts` | 1018 | Timer start, stop, status, access, scoped reads and existing auto-pause |
| `src/modules/tasks/tasks-workflow.service.spec.ts` | 435 | Review, collaboration and attachments with a shared fixture |
| `src/modules/tasks/tasks.controller.ts` | 905 | Records, collaboration, reviews, reports, attachments and timers |
| `test/attendance-stage6-1-verification.e2e-spec.ts` | 445 | Preserved cases grouped by schema, overtime and attendance behavior |

Zero candidate files exceed the cap.

## Ownership, compatibility and scope

- The 107 typed-this functions and their bound aliases were replaced by injected services, caller-owned repositories and pure calculations. Task workflow and timer share Task record actor scope and identical explicit-DENY-first permission evaluation. Task reports share completion metrics. Attendance retains one duration and break allocation path.
- Removed nine Lead forwards. The Lead controller, activity, follow-up, assignment and pipeline callers now use the existing read, query and assignment providers. The Lead write entry point still adapts audit actor context and keeps its identity lookup where callers omit the actor type. Qualification and state transitions retain their workflow service and transaction.
- The remaining six detected forwarding methods serve existing boundaries. Catalog Media exposes its scoped list and uncommitted-file compensation to Catalog controllers and its upload workflow. Client persistence wraps transaction reads for Clients. Commercial Media owns uncommitted object cleanup for document and evidence workflows. Notification email exposes channel availability. Proposal access reuses commercial employee identity checks during proposal writes.
- Seven document, attachment and settings workflows moved into injectable services. The authorization decorators, native route dispatch order, response and request bindings were compared from compiled metadata. The Commercial Documents module name follows its new file and maps to the historical module identity for comparison.
- The protected Pass A proof compared 130 source files after normalizing the expected import, class and route constant moves. It recorded zero other code-token differences. The protected priorities are Billing, Payments, Deals, Clients, Notifications and Support. Existing coverage remains in the guarded suite inventory and affected shared tests.
- The provider graph compiled without application initialization, database connections, background workers or listening sockets. The final source comparison checks routes, permission metadata, guards, interceptors, pipes, status codes, headers, redirects, Swagger metadata, parameter bindings and same-verb overlap order. Handler behavior requires the deferred runtime checks.

## Source changes and recovery

The complete inventory has 221 additions, 263 modifications, 304 detected renames and 35 removals using Git’s default rename similarity. Exact names and statuses are in `evidence/candidate-file-changes.tsv`. Per-pass recorded path and class changes are in `evidence/remaining-source-moves.json` and `evidence/protected-source-moves.json`.

| Artifact | Location or identifier |
| --- | --- |
| Original workspace recovery point | `71f4247e262bef57f8f67545de84e8bd5893ae1a` |
| Runnable original baseline | `D:/Slash-Projects/Slash_CRM_Backend/scratch/phase17.1c/baseline` |
| Candidate source and local commits | `D:/Slash-Projects/Slash_CRM_Backend/scratch/phase17.1c/candidate` |
| Baseline recovery commit | `5143f5849a19eb0fae3a6a6c5899f07f2de03e24` |
| Verified implementation commit | `00c0e84987fb5e4b542668271820c920a56ff760` |
| Evidence and dependency versions | `D:/Slash-Projects/Slash_CRM_Backend/scratch/phase17.1c/evidence` and `evidence/workspace.json` |
| Candidate archive and SHA-256 sidecar | `D:/Slash-Projects/Slash_CRM_Backend/scratch/phase17.1c/sealed/slash-crm-phase17.1c-candidate.zip` and `sealed/slash-crm-phase17.1c-candidate.zip.sha256` |
| Exact baseline manifest and SHA-256 | `evidence/original-manifest.json` · `7f88e08a81adf55acd879babf26b47a0dea5c3e048c1cdb9c8556477be927359` |
| Implementation source manifest and SHA-256 | `evidence/implementation-source-manifest.json` · `3651dca0991bfeeb7bb7339a263d78acef2f5920eb35e22b04eaf2be9b5782a9` |
| Full sealed inventory | `sealed/candidate-source-manifest.json` and `sealed/SHA256SUMS.txt` |
| Baseline and candidate API | `evidence/baseline-api.json` and `evidence/candidate-api.json` |
| Unit evidence | `evidence/baseline-unit.json`, `evidence/final-unit.json` and `evidence/final-unit.log` |
| Strict architecture and protected equivalence | `evidence/candidate-architecture.json`, `evidence/architecture-unit.log` and `evidence/protected-pass-a-equivalence.json` |
| Deferred independent test inventory | `evidence/deferred-test-inventory.json` |

The implementation manifest excludes the two sealed handoff reports and checkpoint progress record. The full manifest covers every archived file. The archive digest is external to the archive. The sealed copy omits credentials, local storage, runtime dependencies, live backups and compiled output.

For rollback in an independent working copy, use the preserved baseline directory, or check out the baseline recovery commit with `git switch --detach 5143f5849a19eb0fae3a6a6c5899f07f2de03e24` in the candidate after preserving any QA edits. For comparison without changing the candidate branch, create a disposable clone of the local candidate repository and check out the baseline commit there.

## Database and service preservation

The original backend Git HEAD, all 1,265 recorded source files and the original worktree status matched the recovery snapshot. The runnable baseline retained the same bytes. React and Flutter stayed outside the implementation. Each of the 39 candidate migration SQL files matched its preserved bytes.

Read-only before and after checks matched on the normal development database. The ledger contains 39 applied migrations, one historical rollback, zero failed migrations, zero pending migrations and zero checksum mismatches. The business inventory matched at 197 tables, 309 definitions, 497 role grants, zero direct grants, one active protected Super Admin, four active Media records, zero issued numbers, two notification events and zero notification deliveries. Notification processing, email and retention, payment simulation and live integration, and the project commencement gate remained disabled. Neither the backend nor web endpoint responded during the final observation. Development services were left in their observed state. No migration, permission deployment, operational setting write, service restart, push or deployment occurred.

## Repository skills

- `.agents/skills/crm-api-compatibility/SKILL.md`
- `.agents/skills/crm-architecture/SKILL.md`
- `.agents/skills/crm-authorization/SKILL.md`
- `.agents/skills/crm-checkpoint/SKILL.md`
- `.agents/skills/crm-database-safety/SKILL.md`
- `.agents/skills/crm-verification/SKILL.md`

## Antigravity reproduction

Use the installed versions recorded in `evidence/workspace.json`. In the candidate workspace, run the following backend-only commands.

```powershell
$phaseRoot = (Resolve-Path ..).Path
$workspace = Get-Content "$phaseRoot/evidence/workspace.json" -Raw | ConvertFrom-Json
Set-Location $workspace.candidate
node node_modules/typescript/bin/tsc --noEmit --incremental false --pretty false
npm run lint
npm run check:architecture -- --strict
npm run test:architecture
npm run build
npm test -- --maxWorkers=2 --silent
node scripts/architecture/architecture-api.cjs . "$phaseRoot/evidence/qa-candidate-api.json"
$baseline = Get-Content "$phaseRoot/evidence/baseline-api.json" -Raw | ConvertFrom-Json
$featureNames = $baseline.operations.module | Sort-Object -Unique
node scripts/architecture/architecture-compare.cjs "$phaseRoot/evidence/baseline-api.json" "$phaseRoot/evidence/qa-candidate-api.json" @featureNames
```

For a fresh baseline build, run `npm run build` and `npm test -- --maxWorkers=2 --silent` from `$workspace.baseline`. The candidate capture script can read the compiled baseline by passing `$workspace.baseline` as its first argument. Keep testing credentials outside both copies and compare fresh baseline and candidate runs on separately restored disposable database schemas.

For write-capable QA, provision explicitly authorized isolated localhost test databases with matching seed/fixture state. The legacy runner accepts `slash_legacy_test_<id>` or `slash_assignment_test_<id>` on MySQL port 3306. Catalog and course suites additionally accept `slash_catalog_test_<id>` or `slash_course_test_<id>`. Set only the corresponding test URLs supplied by the QA operator and keep the normal installation name outside the test harness. Use the recovery runbook for isolated restoration. The guard compares identity, full migration ledger and every applied SQL SHA-256 before running.

```powershell
node -e "const g=require('./test/e2e/database.cjs'); g.verifyMigrated(g.testTarget(process.env.SLASH_E2E_DATABASE_URL,'legacy'),process.cwd()).then(console.log).catch(e=>{console.error(e.message);process.exitCode=1})"
npm run test:e2e -- --testPathPatterns "(billing|payment|bank|commercial|deal|client|notification|support)"
npm run test:e2e -- --testPathPatterns "(auth|roles|permission|attendance|tasks|leave|leads)"
```

Run the selected patterns in each of the baseline and candidate workspaces against their own freshly restored test database. Stage approved browser artifacts only through the guarded browser harness for independent browser QA. Prioritize monetary calculations and GST, official numbering and immutable rendering, authorization with explicit DENY, protected-administrator behavior, cross-tenant visibility, uploads and cache headers, timer and work-log consistency, Attendance lock order and reconciliation, rollback and retry behavior.

## Execution time and local recovery history

The elapsed duration from the original snapshot to preparation of this handoff was 5 h 1 m 50 s in the Asia/Kolkata session. The retained baseline, focused and final Jest logs measured 22 m 36 s of test process runtime. This partial active-time measurement excludes editing, tool wait time and unrecovered timing from earlier phases. The seal records its actual end timestamp separately.

- `e67c7c9` Record the recovery baseline and enforce architecture guardrails
- `dab7fd8` Separate Task and Leave transport responsibilities
- `ff8c9cd` Extract attendance operations and shift responsibilities
- `5246f74` Give leave workflows explicit service ownership
- `45894de` Separate task reporting responsibilities and import ownership
- `a6c838d` Separate role and department jobs and preserve authorization
- `761154b` Separate attendance request and calculation responsibilities
- `207a002` Separate task timer commands, status and scoped queries
- `6e2f64c` Separate workforce and media utility responsibilities
- `022b414` Separate task workflow and shared media services
- `5f5a768` Separate attendance correction and reconciliation responsibilities
- `1222bf0` Separate Task record responsibilities
- `f6b273a` Share equivalent Task scopes and permissions
- `f8016b9` Extract Auth and Dashboard services and break Insight cycle
- `d9c482a` Separate user scope and account workflows
- `4a23feb` Move controller-owned document and settings workflows
- `718ef48` Remove Lead forwards and type actor and test boundaries
- `2c7b5c8` Align remaining feature layers and route constants
- `be13313` Resolve authorized lint warnings and preserve fixture teardown
- `58258b6` Type attendance filters and Task upload boundaries
- `00a0e18` Align protected feature boundaries without changing rules
- `00c0e84` Enforce strict architecture and document all backend features

The final documentation and seal commit is identified in `sealed/candidate-source-manifest.json` and `evidence/candidate-commits.txt`. At the Phase 17.1C seal, independent QA remained pending.

## Phase 17.1D independent QA and Phase 17.1E development promotion

**PHASE 17.1 CLOSED — BACKEND ARCHITECTURE DEVELOPMENT DEPLOYED WITH DOCUMENTED LIMITATIONS**

Independent Antigravity QA returned **PASS WITH DOCUMENTED LIMITATIONS**. The Phase 17.1E operator approved development promotion of `342aa3710c6746a55cd02e99b2ebdf3495ca69a3`. The approved ZIP, manifest, baseline and all promoted paths matched. Prisma generation, the production build, full TypeScript and strict architecture passed in normal development.

The verified source snapshot and database backup precede promotion. The isolated restore matched all 198 table fingerprints, 52 trigger definitions and the migration ledger. Both development services and the focused smoke passed. Existing normal development business records, flags, grants and official numbering matched, and both temporary smoke sessions were revoked.

- Independent QA reported 76 historical E2E failures across 14 suites on the original and candidate. It reported zero confirmed restructuring regressions.
- Four accepted historical Billing lint warnings remain.
- Large E2E batches encountered runner memory limits. Independent QA used smaller isolated rechecks. The scratch-directory lint execution issue remains documented.
- Historical Attendance shift grace is unavailable where the application did not store it. Current-policy recomputation keeps its existing disclosure.
- Trusted-origin CORS remains an explicit Phase 17.2 decision.

[Development closure](phase17-development-closure.md) · [Historical E2E maintenance inventory](phase17-historical-e2e-maintenance.md) · [Independent QA evidence index](../scratch/phase17.1e/independent-qa-index.json)
