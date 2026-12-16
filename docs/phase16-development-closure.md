# Phase 16 development closure

**CLOSED — DEVELOPMENT DEPLOYED WITH DOCUMENTED LIMITATIONS**

Independent P6 QA returned **PASS WITH DOCUMENTED LIMITATIONS**. The final acceptance result was **16 FULL, two accepted PARTIAL, zero DEFECTIVE**. The P5 build is deployed to normal development with nine dashboard sections, 137 widgets, and 50 centralized reports.

## Release and isolated verification

- P5 manifest SHA-256 `21e072dfe2c9d34f1566af77e3425be6fee0677c75f257ec22abe4d55ab937a7`. Verified all 194 sealed files and all four archives before and after deployment. P5 contains 129 release files (88 additions, 41 replacements), 17 test files (16 additions, one replacement), and 48 evidence files. Maximum maintained file length was 271 physical lines.
- All 146 promoted source and test file hashes matched the seal after Prisma generation and the production builds. The closure updates the roadmap and Phase 17 contract after that verification. The 48 evidence files remain in the sealed archive.
- Independent Training QA completed 2,500 active placements in 1,222 ms with 446 SQL queries and 1,260 eligible placements. Parity checks covered Course and Internship progress, transferred placements, authorized overrides, restricted views, and export.
- Independent Payments QA returned all 5,001 payments in the selected day with INR 50,010.00 gross and net amounts. It verified the local-midnight cheque boundary, invoice allocation, refunds, and reversals.
- [P5 acceptance matrix](./phase16-p5-acceptance.md) · [P5 verification](../scratch/.phase16-p5/sealed/backend/docs/phase16-p5-verification.md) · [P6 independent QA report](../scratch/.phase16-p6-qa/phase16-p6-independent-qa-report.txt)

## Fresh backup, rehearsal, and normal migration

- Backup completed 5 December 2026 at 17:26:18 IST. The protected SQL backup is `C:\Users\Slash\AppData\Local\SlashCRM\Backups\phase16-p7-20261205-172018-4d44e2b9\pre-phase16-development.sql` (5,162,446 bytes). SHA-256 `7bbc300b88411331ce9f8af439e4c73d99832efd3395034b7233d19f4fbe7444`.
- Restored to `slash_legacy_test_phase16_p7_restore_662d3513eca8`. All 195 original business-table fingerprints, migration history, and database metadata matched exactly. Prisma rehearsed the single approved migration on that restore, then confirmed no remaining migrations.
- Prisma applied `20261204120000_add_dashboard_layouts` to `slash_infotech_crm` and returned exit 0. Its sealed SQL SHA-256 is `f8b22c6ffd65d39743a7883374f9c4283654d4a3c0d0404d964ae292d9937d2d`. The normal schema matched the isolated rehearsal. Prior migration SQL and the historical ledger entries were preserved.

| Check | Before deployment | After migration and smoke |
|---|---:|---:|
| Successful migrations | 38 | 39 |
| Historical rollback | 1 | 1 |
| Failed or pending migrations | 0 | 0 |
| Business tables | 195 | 197 |
| Permission definitions | 306 | 309 |
| Role grants / direct grants | 497 / 0 | 497 / 0 |
| Protected Super Admin / active Media | 1 / 4 | 1 / 4 |
| Numbering policies / issued numbers | 0 / 0 | 0 / 0 |
| Notification events / deliveries | 2 / 0 | 2 / 0 |
| Dashboard layouts / preference rows | Tables absent | 0 / 0 |

The existing permission definitions and grants matched the baseline. The three new definitions are `insights.manage`, `insights.reports`, `insights.export`. All three remain ungranted. Existing business records and four Media file hashes matched. Notification processing, email and retention, live and simulated payments, and the optional Project commencement payment gate remain disabled.

The only smoke writes were two verified OTP requests, two newly created and subsequently revoked sessions, and four authentication audit entries. Existing authentication rows were preserved. The existing development OTP flow skipped email twice, as confirmed in the service log.

## Build, service recovery, and smoke

- Prisma Client generation and the backend and frontend production builds passed. Frontend TypeScript and ESLint passed. The backend TypeScript comparison returned the same 19 historical diagnostics, with zero new diagnostics.
- One intended backend listener on port 5000 served HTTP 200 at `http://localhost:5000/api`. One intended frontend listener on port 5173 served HTTP 200 at `http://localhost:5173/`. The backend loaded its existing CurrentUser DPAPI key via the approved launcher. Startup logs showed zero unexpected errors.
- Both services were already offline. Frontend first returned HTTP 200 at 5 December 2026 at 17:32:10 IST and backend at 5 December 2026 at 17:33:12 IST. Recovery was verified 68.2 seconds after launcher start. No interruption to an already running service was attributable to the deployment. The original reason for the offline state is unknown.
- Legitimate OTP login and authenticated profile passed for the protected Super Admin and existing employee. Anonymous Insights returned 401. The employee saw My Work and received 403 for reports, export and layout administration.
- All nine dashboards returned 200 with no widget errors. Smoke verified an existing department filter, a custom date range, rejected reversed dates, and a report drill-down from each section. It opened layout administration and personal customization, verified default personal preferences at revision 0, and preserved both empty new tables.
- CSV, XLSX and PDF attendance exports passed with private-cache headers. Browser checks passed at widths of 1366, 768 and 390 pixels. The browser verified the historical-grace disclosure, incomplete-cost disclosure, report summary units and Sales-to-Reports navigation.

## Accepted limitations and handoff

1. Exact historical attendance punctuality remains unavailable where historical shift-grace evidence was never stored. The UI labels current-policy calculations and shows unavailable historical values.
2. Broader production optimization and capacity validation remain Phase 17 work. Scope includes Finance and Management profiling, Notification scan and index tuning, concurrent workload tests, infrastructure and recovery readiness.

Phase 17 starts with the architecture inventory and restructuring plan. Implementation and optional historical-grace changes each require separate approval. See [the Phase 17 production-readiness contract](./phase17-production-readiness-contract.md).

Recorded P7 execution ran from 5 December 2026 at 17:20:18 IST to 5 December 2026 at 17:36:18 IST (16m 00s). Backup capture through normal smoke took 7m 34s.
