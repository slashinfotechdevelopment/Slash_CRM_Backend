# Phase 15 verification and QA handoff

Date 3 December 2026, IST. The Phase 15 build and mutation tests used a private workspace and dedicated MySQL databases. Normal development continued serving the deployed Phase 14 release on API port 5000 and web port 5173.

## Migration and preservation

The isolated fresh and restored upgrade rehearsals both applied `20261203150000_add_notification_management`. The exact SQL SHA-256 is `340350261b1209b89c49b515f919f86b1ac1eeef9a4f46501bb65c68b4f7eb01`.

| Check | Normal development | Fresh rehearsal | Restored upgrade rehearsal |
| --- | ---: | ---: | ---: |
| Successful migrations | 37 | 38 | 38 |
| Historical rollbacks | 1 | 0 | 1 |
| Failed or pending migrations | 0 | 0 | 0 |
| Business tables | 186 | 195 | 195 |
| Permission definitions | 296 | 96 | 306 |
| Existing role grants | 497 | Fresh data | 497 |
| Existing direct grants | 0 | Fresh data | 0 |

A consistent snapshot was restored first. The snapshot and restored table fingerprints matched for all 186 original business tables. The post-upgrade comparison preserved all original rows and excluded the ten additive notification definitions from the permissions fingerprint. The rehearsal preserved all 37 historical SQL checksums, the rollback ledger, protected active Super Admin, four active Media files, fourteen legacy Support grants and all official numbering configuration and counters. The preflight and final read-only checks both verified the existing credential configuration and DPAPI setup. The consistent rehearsal observed zero normal-development fingerprint differences.

The nine additions are `notification_events`, `notification_policy`, `notification_rules`, `notification_templates`, `notification_config_revisions`, `notification_reminders`, `notification_preferences`, `notification_deliveries` and `notification_attempts`. The migration includes primary keys and composite primary keys, enum guards for channels and delivery state, a unique deduplication hash, a restrictive delivery-attempt foreign key, and indexes for event scan order, rule and template selection, active reminders, due jobs, leases, inbox and retention. The migration SQL is the authoritative list of columns, indexes and constraints.

The ten new permissions use the `notification_center` namespace and the following separate actions: `view`, `preferences`, `admin`, `rules`, `templates`, `reminders`, `channels`, `history`, `retry` and `retention`. The migration inserts zero grants. The namespace keeps existing grants for legacy `notifications.*` definitions independent of Phase 15 access.

## Builds and tests

Backend and frontend production builds and the isolated frontend browser build passed. Changed-file backend Oxlint and frontend ESLint passed. The sealed manifest records the physical line count for each maintained source, fixture and verification script.

The focused HTTP tests exercised real Lead, Task, Client, Deal and Support operations, transaction rollback, recipient overlap, event replay, concurrent claims, restart lease recovery, stale workers, explicit deny, inbox actions, template preview and injection validation, fake SMTP acceptance, uncertain outcomes and authorized manual retry, Support link revocation, and retention deduplication.

All four authenticated browser workflows passed. The workflows covered the Lead notification bell, record navigation, read and archives; rule and template persistence and preview; a Task reminder with in-app delivery, confirmed fake SMTP failure and retry; and employee preferences, mandatory delivery, scoped history, retention preview and disabled external controls. Responsive coverage used 1366, 768 and 390 px. The final four-workflow run had no unexpected console errors or HTTP errors and no horizontal overflow on the checked pages.

Existing OTP, Support, Project and Work Log, Training, quotation lifecycle and acceptance, Billing, Payment and Leave checks passed. The Payment test deliberately enables the isolated Project payment gate. The Project retest passed after restoring the isolated setting. The quotation issuance rollback test passed with its target guard extended to the dedicated Phase 15 upgrade database. Three legacy Task assertions also failed on the separately guarded, pre-Phase-15 control. They cover retired Client authentication and legacy `tasks.view_own` authorization. The candidate’s other 27 Task assertions passed.

## Remaining acceptance evidence

The event matrix distinguishes direct focused tests, events observed during isolated business regressions, and remaining source-only projections. A successful source operation proves capture for the resulting observed event. Each recipient strategy, reminder suppression predicate and business lifecycle path still needs its own end-to-end evidence where identified. The candidate is suitable for independent Antigravity QA with these gaps visible. Development cutover and operator activation require their own approval and verification.

Existing direct transactional emails continue through the owning modules. Central notifications preserve SMTP acceptance as a separate result with no claim of mailbox receipt. A Support notification reuses a valid notification tracking capability within its Client and contact scope. A revoked, expired, or manually managed existing link requires operator review. All verification used isolated fake SMTP.

For another QA run, overlay the manifest’s release and test entries onto matching Phase 14 source trees in a private workspace, install their existing dependencies and regenerate Prisma Client. Use `verification/check-migrations.cjs` to provision guarded fresh and restored targets. Use the isolated runner on the verified target and build the browser bundle with `npm run build:e2e -- --outDir dist-e2e`. Keep the Phase 15 production worker and external email flags unset.

## Recorded elapsed time

The subphase timestamps overlap because event integration, delivery and web administration were staged together. The Phase 15.1 checkpoint spans about 79 minutes from the read-only preflight to the first integrated event planner and includes an interrupted workspace approval. The Phase 15.2 checkpoint spans about 30 minutes from reminder source staging to the passing delivery and secure-link API suite. The Phase 15.3 checkpoint spans about 19 minutes from the first web types to all four browser workflows passing. The later focused and control runs are recorded in the verification evidence.

Ten new API checks passed, including a Task overdue recurrence and rescheduling test. The four required browser workflows and a separate real sign-out and polling cadence test passed. Seventy-one existing integration assertions passed and three matched their baseline failures.
Elapsed time through evidence collection was 1 hours, 57 minutes and 24 seconds.

## Targeted Antigravity QA correction

The original independent probe reported `QA_LEAVE_DEPT_APPROVER_LEAK=true`. The former Leave path treated a resolved approval permission as sufficient even when it held a narrower scope. The correction shares the pending and non-self review check with the existing endpoint and resolves the effective `leave.approve` scope separately from record-read access. Active memberships and pending reviewer assignments are checked against the current request. The protected Super Admin policy and explicit deny precedence still come from the existing permission resolver.

Requester navigation uses `/leave/my`. Eligible reviewers with access to the existing approvals route use `/leave/approvals`. Other eligible notifications can omit the record action. The existing queues have no record-specific deep link.

The two Puppeteer findings were corrected by narrowing the handles to the actual input element before clicking. Reminder and browser fixtures now track their own rules and schedules. Cleanup disables only the rows created by those suites. Assertions check the exact fixture Task and the expected rule, recipient, channel and delivery state. The sequential run uses one isolated database with the frontend built in E2E mode.

The replacement seal keeps the original manifest and release untouched. It retains the original migration evidence and records the new clean-target verification separately. See the corrected manifest for every byte change and the correction results for exact test and build outcomes.
