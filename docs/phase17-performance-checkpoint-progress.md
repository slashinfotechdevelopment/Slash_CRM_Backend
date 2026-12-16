# Phase 17.3 performance checkpoint progress

**Checkpoints 1–4 verified. Independent QA passed and controlled development promotion closed.**

## Verified starting point

- Captured the full tracked and nonignored untracked source inventory and Git status for both development roots. All promoted source bytes match the Phase 17.2 correction manifests. The backend also contains three subsequent closure documentation additions or edits.
- Created and byte-verified two source ZIPs and restored them into independent, remote-free Git repositories under `scratch/phase17.3`. Backend baseline `d9d30d01735392981b344be1a4a7ec56eb328c30` contains 1,481 files. Frontend baseline `c713773de60e8445b5ca7ab868357435d6973e32` contains 457 files. The backend Git index preserves both mixed-line-ending migration blobs using candidate-local attributes. The source recovery hashes and original inventories are in `evidence/source-recovery.json` and `evidence/*-original.json`.
- Normal MySQL 8.0.46 had 197 business tables, 39 applied migrations, one rollback, zero failed or pending migrations, 309 permission definitions, 497 role grants, zero direct grants, one protected Super Admin and 52 triggers. Applied disk checksums match the ledger. All six checked operational flags were disabled. A read-only consistent snapshot recorded table, ledger and trigger fingerprints in `evidence/normal-db-baseline.json`.
- Host is Windows 10 Pro 10.0.19045 with an Intel Core i5-6500, four logical CPUs and 7.88 GiB visible RAM. Available RAM varied from 0.92 to 2.17 GiB during preflight and the project drive started with 4.92 GiB free. Node is 26.13.0 and npm is 11.20.0. Both normal-development listeners were present on their loopback ports.
- MySQL permits 151 connections with a 128 MiB InnoDB buffer pool, 50 s InnoDB lock wait and REPEATABLE READ by default. The application uses one injected Prisma client with a 10-connection pool, 10 s connect timeout and 10 s acquisition timeout. No tuning decision has been made.
- Fresh baseline npm audits finished. Frontend full graph had four affected entries and runtime had two. Backend full graph had 23 and runtime had zero. The four raw audit reports are in `evidence/*-audit-before-*.json`. The compatible upgrade candidates are React Router and React Router DOM 7.18.7, and Vite 6.4.6. The current React 18.3.1, Tailwind 3.4.19 and Vite React plugin 4.7.0 can remain if candidate verification passes.

## Pending execution

- Finish clean lockfile builds and capture original production browser and bundle measurements.
- Provision a fresh disposable schema from verified synthetic migration artifacts. Verify the target and migration ledger before fixtures or workload activity.
- Measure the deployed baseline through the isolated API and run the compatible frontend security upgrade. Compare fresh full and runtime audits, clean installs, builds and browser behavior.
- No application optimization, migration proposal, final regression campaign or candidate seal exists yet.

The Windows sandbox failed before starting PowerShell and Node. The available approval path has allowed narrowly scoped recovery, read-only checks and isolated candidate preparation. Exact next action is to check the sequential baseline install and build session, then capture bundle and browser measurements. Timing will be reconciled from the evidence timestamps at the checkpoint boundary.


## Checkpoint 1 measurements

The original frontend passed clean install, production and E2E builds. The dependency-only frontend passed a fresh clean install, production and E2E builds, lint, all 25 unit tests, and three Chromium trials each for cold login, warm login, and protected deep-link redirect. React Router and React Router DOM are 7.18.7, Vite is 6.4.6, and esbuild is 0.25.12. Runtime and full frontend audits report zero affected entries. React, Tailwind and the Vite React plugin retain their installed versions. The production output grew from 1,562,151 to 1,581,111 raw JavaScript bytes, and the login entry grew from 402,584 to 421,544 bytes. Browser trials ran on the shared development host and the timing samples have too much variation to attribute a speed change to the packages.

The backend built from its unchanged lockfile and captured 726 operations and 88 overlap pairs. Its first build hit a 1 GiB heap ceiling and the retry passed with a 2.25 GiB ceiling. The backend development CLI candidate is 12.0.14 with its own minimatch at 11.0.9. Fresh backend audits report zero runtime and 23 full-graph affected entries. The Jest, coverage, and deployment-tool advisory paths remain subject to compatible upstream fixes.

The original backend ran on an ephemeral loopback listener with a 39-migration disposable schema, 500 synthetic leads and 11 synthetic accounts. Genuine OTP delivery, verification, session refresh and a restricted Lead read succeeded. The initial runner accounts are locked. The first isolated read workload measured 27 endpoints and all nine dashboard sections. A 25-user trial returned 75 HTTP 200 responses with 338.75 ms p95. The next 50-user trial returned 138 HTTP 200 responses and 12 HTTP 429 responses, with zero unexpected HTTP errors. The original broad SQL event filter omitted prepared executions. The focused Lead runner corrected this and verified complete prepared execution counts. Extended workload and export coverage remain pending.

## Checkpoints 2 and 3 implementation in progress

The focused Lead baseline used a varied 500-row fixture with soft deletion, unassigned rows, inactive and empty stages, and exact Decimal amounts. It ran three trials of five completed requests per endpoint and actor. Super Admin statements per request were 12 for the summary and 20 for the pipeline. Sales results were 20 and 28. The candidate groups counts by status, preserves MySQL's exact aggregate for total value, and reads active stage totals in one scoped grouped query. The optimized runner and ordered API comparison are in progress.

The frontend candidate defers the protected layout behind the existing authentication and route-loading boundary. The dependency-only build and browser measurements were completed before this edit. The next frontend action is the matching optimized builds, unit and lint checks and repeat Chromium trials, followed by authenticated browser workflows against the guarded backend.

The 86 existing historical E2E files and 26 backend feature directories were inventoried. The final campaign will batch suites against dedicated synthetic schemas and preserve the four existing activation exclusions. No schema changes, optimization migration approvals or candidate release seals are in progress.

Evidence timestamp coverage spans 10 December 2026 at 18:22 IST through the resumed work on 11 December. The interruption overnight is excluded from active work. The checkpoint retains the first failed warm-up, first partial Lead profiling attempt, corrected runs and audit files under `scratch/phase17.3/evidence`.


## Checkpoint 4 verification

- Exact Lead metrics parity passed for both actor scopes, with 35–75% fewer prepared and text statements per operation. The optimized backend passes strict architecture, nine checker fixtures, build, standalone TypeScript and lint. Ordered API metadata is byte-identical. The scoped Sales pipeline trial p95 rose while statement count and database duration fell.
- Both optimized frontend builds and lint passed, as did 25 frontend unit tests and the repeated static Chromium login and deep-link trials. Initial login downloaded one JavaScript file with 342,210 raw bytes, compared with 421,544 after the dependency-only upgrade.
- The repeat backend workload sustained 180 reads at 10 virtual users for 43.24 seconds with 63.23 ms p95 and zero failures. Short 25-user trials had no HTTP errors. The 50-user stage triggered 12 enforced rate limits so escalation stopped. One rotating refresh won the race and one duplicate Lead was created across five concurrent requests.
- All 425 backend unit tests passed across 66 suites. Installed versions matched 772 backend and 354 frontend lockfile entries. The first historical runner launch failed before running tests because its new template pattern omitted the suffix on the verified prior migration schema. The corrected campaign resumes at the historical stage without repeating passed checks.
- The read-only workspace and database comparison on 11 December matched all 198 table fingerprints, applied SQL checksums, trigger definitions, flags, original HEADs, statuses and file bytes. Both normal development listeners were present at baseline and absent in the follow-up. The candidate work used ephemeral loopback listeners and issued no stop or restart for normal development.
- Exact next action is to monitor the resource-safe historical campaign and reconcile failures, browser coverage and the four scope-blocked cases. Candidate release seals remain pending verification.


The historical runner found one additional test that deliberately enables Course and Internship payment restrictions. Its built-in guard reset the three flags in the disposable schema and failed the containment gate for that batch. The four named activation exclusions also remain in force. The affected coverage suite needs a focused rerun with the additional case recorded as scope-blocked. The normal database and its flags are outside the runner's credentials.


### Remaining checks in order

The historical campaign continues in disposable schemas and its exact progress is in the E2E ledger. Once it finishes, rerun the rotation and Phase 13 coverage suites individually with the corrected test selector. Compare the paired dependency-only and optimized backend runs on the same host, repeat the read-only preservation check, and verify the updated report and handoff. Run the seal only after the mandatory evidence passes.


Historical regression reconciled at 12:01 IST on 11 December across all 86 files. The authorization rotation suite passed alone, and Phase 13 coverage passed all three authorized cases after excluding the newly identified activation fixture. Final count is 669 passed, zero failed, zero ordinary skips, zero runner-blocked, and five scope-blocked cases. The matched backend workload and final read-only preservation receipts precede the source seal.

Final evidence reconciliation completed at 12:06 IST on 11 December 2026. Both same-host runs and production HTTP checks passed. Normal source and database preservation matched, and all disposable accounts were locked. The next action is independent Antigravity QA using the candidate integrity record. Deployment requires separate approval.

## Controlled development promotion and closure

**PHASE 17.3 CLOSED — PERFORMANCE AND SCALABILITY DEVELOPMENT DEPLOYED WITH DOCUMENTED PRODUCTION LIMITATIONS**

Independent QA approved the two sealed candidate commits. The separate maintenance commit `9baee2c19460048aa88d19d157f7208edf380492` changed only two historical test files. The guarded focused run passed three safe cases and excluded four activation cases by default.

Fresh working-tree recovery and a quiesced MySQL backup were verified before promotion. The isolated restore matched 198 tables and 52 triggers. Clean installations, Prisma generation, TypeScript, strict architecture, lint, both production builds and ordered API parity passed. Both development loopback services are healthy. The live OTP, permissions, Lead, Dashboard, Reports, Billing and Payments smoke passed. Post-smoke comparison preserved all pre-existing rows and both vaults, and attributed all eight additions to the smoke activity.

Approximately 15 min active across the two recorded work windows and 3 h 37 min elapsed from the first promotion artifact. The pause between windows is included in elapsed time. Timestamps are IST. The next roadmap milestone is Phase 17.4 Infrastructure and Reliability.

[Development closure and production acceptance requirements](phase17-performance-development-closure.md)
