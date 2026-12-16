# Phase 17.1 development closure

**PHASE 17.1 CLOSED — BACKEND ARCHITECTURE DEVELOPMENT DEPLOYED WITH DOCUMENTED LIMITATIONS**

Controlled development promotion completed on 8 Dec 2026, 11:33:58 IST. Independent Antigravity QA returned **PASS WITH DOCUMENTED LIMITATIONS**. Its evidence records 389 of 389 unit tests, two of two characterization tests, all 726 API operations and all 88 route-overlap pairs. The operator approved development promotion only.

## Candidate and file verification

- Promoted sealed commit `342aa3710c6746a55cd02e99b2ebdf3495ca69a3`. Candidate ZIP SHA-256 `2b26f6931a90d3124637113c9b7d6ed95477ce45facf1e1bed3259b183f83975`. Source manifest SHA-256 `7cd7476aebe94508abf3f712d65477549e1a8dfda853eb9650ecb8b81cca0003`.
- Verified 1,451 sealed and live candidate files and 1,265 baseline files. The live source and Git status matched the preserved baseline before promotion. The Git diff identifies 221 additions, 263 replacements, 304 renames and 35 removals. Applied path operations total 525 additions, 263 replacements and 339 removals, including both paths of each rename.
- Matched every candidate path after Prisma generation. Closure documentation updates follow that check. The original repository HEAD remains `71f4247e262bef57f8f67545de84e8bd5893ae1a`. Frontend source hashes and repository status matched before and after the launcher and smoke.
- Prisma Client generation, Nest production build, full TypeScript and strict architecture passed. TypeScript produced zero diagnostics using the live compiler configuration and the 1,296 sealed TypeScript inputs. This excluded 7,641 unrelated scratch inputs discovered by the root configuration. Strict architecture found zero issues across 1,105 files, with a maximum of 293 code lines. Runtime and Nest import cycles are both zero.
- [Candidate rename inventory](../scratch/phase17.1c/evidence/candidate-file-changes.tsv) · [Applied path journal](../scratch/phase17.1e/promotion-journal.jsonl) · [Post-generation file verification](../scratch/phase17.1e/promoted-source-verification.json) · [Strict architecture evidence](../scratch/phase17.1e/promoted-architecture.json)

## Recovery artifacts and procedure

| Artifact | Evidence |
| --- | --- |
| CurrentUser ACL-protected source snapshot | `C:\Users\Slash\AppData\Local\SlashCRM\Backups\phase17-1e-20261208-105636-3033a572\pre-phase17-1e-source.zip` · 1265 verified files · SHA-256 `4e82247675d2a2e41788d3a931074fe22440b2bf14d74a08f04c2b0c7b8e7684` |
| CurrentUser ACL-protected database backup | `C:\Users\Slash\AppData\Local\SlashCRM\Backups\phase17-1e-20261208-105636-3033a572\pre-phase17-1e-development.sql` · 5168156 bytes · SHA-256 `c6745083efe13d81cb4aaeca93ef19cb7cac15d8140e293bd392403c92cdb70f` |
| Rehearsal schema | `slash_legacy_test_phase17e_restore_19e098cbe3495a` · 198 table fingerprints · 52 trigger definitions · migration ledger matched |

The backup was captured from quiescent MySQL using a single transaction with binary values, triggers, routines and events preserved. The dump was reread and restored into the named guarded localhost schema. MySQL expands redundant character-set declarations on restore. Equivalent explicit declarations were normalized for the DDL comparison and the full column metadata matched. The normal-development fingerprints matched after rehearsal and again immediately before file promotion.

For a backend source rollback, stop the backend launched for this promotion and verify port 5000 is closed. Use `python scratch/phase17.1e/restore-backend-source.py --check` from the backend root to verify the protected snapshot and exact journal. Run the same script with `--apply` for an approved source rollback. It restores only journaled paths still at their approved candidate bytes and reports conflicts. Review closure documentation separately. Recreate the original build if needed and use `ops/Start-SlashDevelopment.ps1` for recovery. The rollback check validated all 1,127 path entries. Database recovery is independent and uses the [recovery runbook](recovery-runbook.md). Restoring business data into normal development requires separate approval.

## Development services and focused smoke

- Ports 5000 and 5173 were initially offline. The reason was not established. The backend started through the Windows DPAPI launcher. The frontend used its installed Vite configuration. Verified one intended backend listener, PID 13380, and one frontend listener, PID 19592.
- Backend `/api`, `/api/health`, `/api/docs-json` and frontend `/` each returned HTTP 200.
- The protected Super Admin and a scoped employee signed in through the application’s existing development OTP flow. The current-user profiles, representative Tasks, Attendance, Clients, Billing, and Payments reads, and the Dashboard and Reports browser flows passed. The ordinary employee’s report request returned 403, anonymous requests returned 401, and a validation failure retained its friendly 400 error envelope.
- A compiled guard probe exercised direct DENY overriding role ALLOW and protected Super Admin access. Normal development has zero direct grants. Independent characterization also covered explicit DENY on an isolated database.
- Smoke generated 2 verified OTP records, 2 temporary sessions and 4 authentication audit records. The smoke runner’s database connection closed during cleanup. The application’s audited logout service revoked exactly those two sessions, and both revocations were verified in MySQL. Their original bearer tokens were ephemeral, so there was no post-revocation token replay. Existing authentication and audit rows matched. The existing development OTP path skipped external email.
- [Service verification](../scratch/phase17.1e/service-verification.json) · [Focused smoke evidence](../scratch/phase17.1e/development-smoke.json) · [Frontend preservation](../scratch/phase17.1e/frontend-preservation.json)

## Normal database preservation

| Invariant | Before and after |
| --- | ---: |
| Business tables | 197 |
| Applied migrations | 39 |
| Historical rollback | 1 |
| Failed or pending migrations | 0 |
| Permission definitions | 309 |
| Role grants | 497 |
| Direct grants | 0 |
| Active protected Super Admin | 1 |
| Active Media | 4 |
| Issued document numbers | 0 |
| Notification events | 2 |
| Notification deliveries | 0 |

The complete ledger and all 39 historical migration SQL hashes matched. The 198 table fingerprints matched across service startup. After smoke, only the three expected authentication and audit tables held new rows. Notification processing, external notification email, retention, live payments, payment simulation and the optional Project commencement gate stayed disabled.

## Accepted limitations and handoff

- Independent QA reported 76 historical E2E failures across 14 suites on the original and candidate. It reported zero confirmed restructuring regressions.
- Four accepted historical Billing lint warnings remain.
- Large E2E batches encountered runner memory limits. Independent QA used smaller isolated rechecks. The scratch-directory lint execution issue remains documented.
- Historical Attendance shift grace is unavailable where the application did not store it. Current-policy recomputation keeps its existing disclosure.
- Trusted-origin CORS remains an explicit Phase 17.2 decision.

The [historical test maintenance inventory](phase17-historical-e2e-maintenance.md) classifies the 76 failures into 14 suites. The [independent QA evidence index](../scratch/phase17.1e/independent-qa-index.json) records paths and SHA-256 hashes. Phase 17.2 is ready for a separate scope and trusted-origin decision. Historical test repairs and production deployment require separate approval.

## Timing

Elapsed from the verified preflight to closure was 38m 9s. The instrumented generation, build, type, architecture, source apply, restore-verification and smoke windows account for 12m 36s of active operation time after overlapping windows are merged. The active figure is a measured subtotal.
