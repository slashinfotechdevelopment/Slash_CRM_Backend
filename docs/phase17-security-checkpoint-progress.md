# Phase 17.2 checkpoint progress

**Baseline captured. Implementation and verification in progress.**

## Checkpoint 1

- Verified the recovery archives byte for byte against both current working trees and extracted independent candidate roots. The manifests include the original Git status, deleted paths, lockfile versions and SHA-256 for every included source file. The original branches were `hari-dev` and `master`.
- Backend baseline `e3300f948c4ff8579a7e477a5b4ce3fea419c8e8` in `scratch/phase17.2/backend-candidate`. Frontend baseline `08981534a360867df5e3ee9ab46fe58c2ec84a78` in `scratch/phase17.2/frontend-candidate`.
- Backend recovery archive `scratch/phase17.2/recovery/backend-baseline.zip` contains 1,454 files. SHA-256 `3e64d853973ad80af74b8367b255f2ae1352a299c8014c8cbc384fe0d97bcd41`. Frontend recovery archive `scratch/phase17.2/recovery/frontend-baseline.zip` contains 453 files. SHA-256 `0e98ab7dda1a70730c0ed62983291c20eaf0f86d977ec42290709859d0d68271`.
- Backend production build, TypeScript and strict architecture passed. The checker found zero violations across 1,106 files, with a 293 code-line maximum. Unit tests returned 389 passed, zero failed and zero skipped across 60 suites. Lint reproduced four historical Billing warnings. API capture returned 726 operations, 88 route overlaps and 75 controller bindings. Jest discovered 84 E2E suites, including 15 browser suites.
- Frontend production build, TypeScript and ESLint passed. All 21 frontend tests passed. The current tree matches all 38 files in the 9 December frontend promotion inventory. Its report records 91 isolated HTTP assertions and three browser verification groups, including Lead interactions, scheduling, Kolkata and New York formatting with a Los Angeles browser, and advanced filters. Twenty-two record route patterns and additional dialogs and date call sites still have unverified fixture-level coverage. [Frontend report](../../../frontend-standardization/final-report.md)
- Current read-only MySQL fingerprint reconfirmed 197 business tables, 39 applied migrations, one rolled-back migration, zero failed or pending migrations, 309 permission definitions, 497 role grants, zero direct grants and one active protected Super Admin. All SQL checksums matched. The organization General preferences row is absent, so the current source uses Asia/Kolkata, DD/MM/YYYY and 12-hour defaults. The sampled Lead has three activities and one pending follow-up. Notification processing, email, retention, live payments, simulation and optional Project commencement flags were off.
- The historical 76 failures in 14 suites are a prior release reference. In the current guarded baseline Demo Data Smoke had 30 passes and five retired-account failures. The previously reported fixture-wide setup failure did not recur. The guarded rerun continues against the frozen baseline.

## Checkpoints 2 and 3

- The initial security review identified concurrent refresh rotation, a credentialed CORS configuration, unrestricted production Swagger exposure, auth cache policy and Lead CSV formula handling. See the candidate findings inventory as it is verified.
- Fixed those issues in the isolated backend. TypeScript, the production build, strict architecture and the initial API capture passed for the HTTP and refresh group. Focused auth and HTTP tests returned 30 passed, zero failed and zero skipped. Isolated MySQL authentication verification is running.
- Recorded package advisories for both repositories. Applied compatible lockfile updates for cross-spawn, backend Terser and frontend minimatch. Major remediation proposals remain under review.
- Test maintenance covers current retired-client responses, OWN scope and direct DENY, obsolete Lead conversion schema assertions, date exceptions and Attendance cleanup. Historical browser tests are moving to a staged frontend build and accessible control labels. Results remain pending.

## Resume

- Latest verified source checkpoints are the two baseline commits above. Candidate changes are pending a consolidated verification checkpoint.
- Review `scratch/phase17.2/evidence` for baseline and candidate logs. Next, finish the guarded historical outcomes, verify each candidate correction, rerun the dependency audit, and compare the final DB fingerprint and source manifest.
- Recovery capture started 9 December 2026 at 12:09 IST. The measured active subtotal for source capture and serial baseline checks is about 4m 46s. This subtotal excludes subsequent work and overlapping sessions.


## Verified implementation checkpoint

- Backend production build, TypeScript and strict architecture passed again. The candidate inventory has 1,111 maintained files, no architecture violations or dependency cycles, and a 293 code-line maximum. All nine checker fixtures passed. Final lint reported zero diagnostics. The full unit run returned 420 passed, zero failed and zero skipped across 63 suites.
- Frontend production and E2E builds, TypeScript, ESLint and 21 unit tests passed with only lockfile changes. Baseline and backend candidate API metadata match byte for byte for all 726 operations, 88 overlaps and 75 bindings.
- The read-only database snapshots match across all 198 tables, all past migration checksums and all disabled operational flags. The original working trees and HEADs match every captured source file. The original backend Nest watcher cycled its child process during verification and both normal HTTP services were healthy at the last check.
- A fresh isolated browser recheck of the captured frontend passed 91 HTTP assertions, three browser groups, three responsive widths and zero uncaught browser errors. The candidate browser and full E2E verification are active. See the historical results and the independent QA handoff.
- The application findings inventory records the Attendance authorization correction, production bootstrap control, refresh rotation, CORS, CSV export handling, Swagger exposure and auth cache and log policy. OTP response differences and remaining compatible-dependency questions are open. Backend audit entries fell from 29 to 27. Frontend entries fell from six to four. Both audits report zero critical entries.
- The historical payments regression case temporarily enabled the simulation flag inside two disposable fixtures. Both fixture flags were restored to false. The normal database flags were independently verified unchanged. The restarted campaign excludes all four optional activation cases and records them as scope-blocked.
- Next action is to collect the final guarded campaign, confirm source integrity and reconcile every fail, skip and blocked case in the evidence ledger. No promotion step is authorized.

## Resumed verification

- Verified the last sealed backend checkpoint `3cb0a7fa4372eb7fb47162530b88ff3b4aa8a6b9` and the frontend refresh checkpoint `2a620ea6a8e5220f113ba8c8fec807455ad5033a`. The recovery and candidate hashes are in the local candidate integrity record.
- Recovered the complete 84-suite campaign from saved results. The raw run passed 588 cases, failed 50, had zero ordinary skips and recorded four scope-blocked cases. Fifteen suites were blocked by duplicate names in the test schema provisioner. Targeted reruns use unique phase-specific names and retain all completed baseline and campaign evidence.
- The guarded reruns passed 28 Lead cases, five Support cases, the one Phase 16 Support parity case, three in-scope Phase 13 Payments cases, five Phase 9C Accounts cases, both Phase 9C browser cases and all five Quotation lifecycle cases. The Quotation test injects the failed audit into its live isolated transaction and verifies rollback of document numbering and issuance state.
- Scoped Effect 3.22.1 to the Prisma configuration dependency. Dependency checks confirmed Prisma validate, unchanged generated entry and a clean replay of all 39 migrations on an isolated schema. The repeat audit reports 24 total backend advisories and zero in its runtime-only view.
- Confirmed an old Lead test fixture fallback matches the signing key in the original development environment file. Removed the fallback from the candidate and confirmed zero exact matches in current tracked candidate source and evidence. Keep the backend baseline recovery archive, earlier backend candidate archive and local Git history restricted. The CurrentUser DPAPI runtime value has no comparison evidence. Any credential rotation requires separate approval.
- Confirmed that two public document browser flows returned HTTP 200 before crashing in a staff-only hook. The frontend candidate limits the organization wall-time hook to manual staff confirmation. Production and E2E builds, lint and all 25 frontend tests passed. The anonymous Quotation and Change Order browser reruns are in progress.
- Next action is to collect both targeted runs, reconcile the 84-suite ledger, verify the updated TypeScript and build gates, reconfirm source and database preservation and seal the latest candidate archives. The pending runs cover the Phase 16 suites and the commercial, execution, public Support and Settings browser suites. No development promotion is authorized.

## Consolidated verification

**Phase 17.2 incomplete.** The full applicable implementation campaign is verified. Four optional activation cases remain outside scope. The credential rotation, OTP account-state response changes and breaking dependency upgrades require separate approval. Independent Antigravity QA remains pending.

- The original campaign and guarded affected-suite reruns cover all 84 suites. Final counts are 663 passed, zero failed, zero skipped, four scope-blocked cases and zero runner-blocked suites. The final Phase 16, Settings, Support, Quotation and Change Order suites passed.
- Final backend TypeScript, lint and production build passed. Strict architecture verified 1,111 maintained files, a 293 code-line maximum and zero rejected findings. All nine checker fixtures and 420 backend unit tests passed at the application checkpoint. The current frontend production and E2E builds, TypeScript, lint and all 25 unit tests passed.
- Baseline and final ordered API metadata match byte for byte across 726 operations, 88 overlaps and 75 controller bindings. The normal database fingerprint matches across all 198 tables and all 39 migration checksums. Both original source manifests and recovery hashes match. All four disposable campaign and rerun principals are locked.
- The latest backend commit and source archive hash are recorded in `scratch/phase17.2/evidence/candidate-integrity.json`. The latest frontend commit is `ae25896705ab6d1d6731ad8add8f5b4a0193904d`. Candidate roots are `scratch/phase17.2/backend-candidate` and `scratch/phase17.2/frontend-candidate`.
- Measured active verification was about 1 h 31 min. Elapsed time from source capture through the final verification evidence was about 4 h 54 min, including the interruption. Active timing uses logged command intervals, so it excludes unmeasured review and editing.
- Next action is to give independent Antigravity QA the current source-only archives, manifests, safe evidence and [handoff](phase17-security-qa-handoff.md). Keep historical backend archives and Git history in restricted custody. Resolve the separately approved security decisions before any promotion review. The [implementation report](phase17-security-implementation-report.md) records coverage and open findings.

## Independent QA correction workspace

The sealed backend `f64c4271810c4fb25a11ae0749cece0896a48889` and frontend `ae25896705ab6d1d6731ad8add8f5b4a0193904d` matched their SHA-256 manifests and all 1,920 extracted source files. Isolated source-only imports are under `scratch/phase17.2-correction/backend-correction` and `scratch/phase17.2-correction/frontend-correction`. The source-only import keeps the original sealed history in its existing restricted location. Independent QA accepted implementation quality with limitations and rejected security acceptance and promotion.

- The DPAPI rehearsal provisioned a disposable independently generated 256-bit signing key and 256-bit OTP HMAC key. The guarded database rehearsal passed old access, refresh and OTP rejection, new OTP login and refresh, session revocation, challenge invalidation and unchanged Settings decryption. Historical custody inspection found exact source copies in older snapshots and both original commits on the local `origin/hari-dev` tracking history. See the [controlled rotation procedure](phase17-authentication-rotation.md).
- Chromium completed 16 two-tab trials against the refresh fixture, including eight delayed-storage trials. The browser sent one refresh request per trial with zero refresh 401s and preserved all 32 tab sessions. The rotation ledger stores a session identifier and SHA-256 fingerprint of the refresh credential. Frontend production and staged builds, TypeScript, lint and all 25 unit tests passed.
- The first guarded migration commands reached their time limit while the host was under load. The resumed job verifies the previous synthetic migration schema and its 39 checksums before cloning it. Phase 13 QA regressions passed four cases while the optional simulation case stayed blocked. The payment suite's phase-specific fixture is pending the correction production build. The auth matrix's retired fixture was corrected to match the database check constraint and awaits a targeted rerun.
- Current next action is to finish the targeted auth, optional-payment boundary, export and scoped browser checks, verify the ordered API and normal database preservation, and seal the corrections. Normal credential rotation and promotion await independent re-QA and separate approval.

## Consolidated correction verified

- The correction frontend is `1bcac28e3dc6555d823fba9064fe97f322820f9b`. The latest backend correction commit and both archive hashes are in `scratch/phase17.2-correction/evidence/correction-integrity.json`.
- Final targeted results are 28 passed across eight suites, zero failed, zero skipped, four scope-blocked cases and zero provisioning blockers. The final OTP suite passed eight cases and the isolated credential rotation rehearsal passed including direct old-signature rejection. The restricted Lead browser and Super Admin workflow both passed. The Phase 13 rerun verified two named Project buckets and exact collection parity.
- Backend strict architecture, TypeScript, lint, production build, 425 unit tests and nine architecture fixtures passed. Frontend TypeScript, lint, both builds and 25 unit tests passed. Ordered API capture is byte-identical. The backend re-audit reports zero runtime advisories and 23 total, with 6.29.1 scoped to the deployment tool’s undici dependency.
- Original working-tree and normal database comparisons passed. Final passive HTTP checks found both normal listeners unavailable. The correction work did not restart them. All four disposable correction database principals are locked.
- Measured automated verification took about 24 minutes over 48 minutes elapsed through the verification snapshot. Exact next action is targeted independent re-QA using the sealed source archives and [handoff](phase17-security-qa-handoff.md). Explicit operational approval is required for normal credential rotation and deployment. Breaking package upgrades and optional activation cases remain deferred.

## Controlled development deployment checkpoint

Targeted independent Antigravity re-QA passed and the operator approved deployment. The exact corrected commits were promoted to both normal development working trees after the verified source backup and isolated database restore. The installed lockfiles, Prisma generation, TypeScript, strict architecture, lint, both production builds and ordered API capture passed.

Normal development now uses the approved CurrentUser authentication vault. The approved CLI revoked 323 sessions and cancelled four pending challenges. Both loopback services passed live authentication, authorization, representative browser and API smoke. Post-smoke comparison preserved the schema, migration hashes, existing business rows, grants, Settings encryption, official numbering and disabled flags.

The original backend Git directory inherited broader access and Windows denied the approved ACL change. The four affected historical archives and the three additional affected files are restricted. The exact next closure action is to have an authorized Windows owner or administrator restrict the original Git directory and verify effective access. [Development deployment and closure evidence](phase17-security-development-closure.md)

## Final Git custody handoff

The normal developer token can read and write Git files, but Windows denied `WRITE_DAC` on the original backend Git directory. All 4,900 children inherit their ACL. The guarded sequence passed on a scratch tree. Git integrity and source hashes, all seven restricted historical files, both loopback services and the read-only normal database comparison passed through the pre-remediation inspection.

The authorized Slash account completed the [guarded administrator commands](../scratch/phase17.2-git-custody/restrict-original-git.ps1) from elevated Windows PowerShell. Post-change verification passed. [Deployment and custody evidence](phase17-security-development-closure.md#final-local-git-custody-inspection)

## Formal Phase 17.2 closure

**PHASE 17.2 CLOSED — SECURITY HARDENING DEVELOPMENT DEPLOYED WITH DOCUMENTED PRODUCTION LIMITATIONS**

The original Git root and all 4,905 current descendants passed ACL verification. Normal developer read/write access, repository integrity, both working trees, seven restricted historical files, all 198 database tables, and both loopback services passed. Git metadata changes were limited to automatic Codex checkpoint entries and objects. Phase 17.3 performance and scalability awaits separate implementation approval. [Formal closure evidence](phase17-security-development-closure.md#final-git-custody-and-formal-closure)
