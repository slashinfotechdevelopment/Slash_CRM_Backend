# Phase 12 candidate verification

The authorized development target was verified before implementation. Its ledger had 31 successful migrations, one matching historical rollback, zero failed or pending migrations, and 141 business tables. All 31 historical SQL checksums matched.

## Isolated database rehearsal

The read-only consistent backup was 4,955,071 bytes. Its SHA-256 is
`d2eb0f73c828ae937f0e4241d041747b871fe1999d957898c800f2e356fcc9a1`.

The isolated restored schema `slash_legacy_test_phase12_upgrade_2043b5c366` matched the full ledger and all 141 pre-existing table fingerprints. The restricted three-migration upgrade preserved all 141, including existing users, protected Super Admin, permission and role grants, Media, and official numbering. All four active local Media files matched their recorded checksums. The CurrentUser DPAPI key file retained its hash. Fresh replay passed in `slash_legacy_test_phase12_fresh_2043b5c366`.

| Forward migration | SHA-256 |
| --- | --- |
| 20261201150000_add_centralized_billing | b310caa08ef19aadddcd7e7a632a2e354e1844934e2a9ab14815d97b1e475762 |
| 20261201151000_guard_centralized_billing | 22694d8ba5ee81b370aaff6151dfcd54bf02c6a083343ce4dd6675d9de43fd0e |
| 20261201152000_reconcile_billed_work_corrections | f99882e5179af49885314a89a091f091b54c2e555468cd123d6cff6724c41e35 |

The 13 new tables are `billing_agreements`, `billing_agreement_lines`, `billing_claims`, `billing_invoices`, `billing_mutex`, `billing_occurrences`, `billing_pdfs`, `billing_policy`, `billing_reviews`, `billing_schedules`, `billing_shares`, `billing_work_approvals` and `billing_work_uses`.

The 14 permission definitions have the `billing.` prefix. The actions are `adjust`, `approval_rules`, `approve`, `approve_hours`, `cancel`, `create`, `download`, `edit`, `export`, `issue`, `reports`, `schedules`, `share` and `view`. The migration assigned zero grants.

The candidate retains the read-only backup, restricted migration bundle, checksums, build and test evidence under `verification/`. Normal development remains on Phase 11.2.


## Runtime and browser checks

Both candidate builds passed. The guarded suite passed 32 tests across eight suites. Finance checks covered canonical source claims, reservations and overbilling, concurrent issuance, exact credit and debit limits, direct evidence, discount and GST reconciliation, stale review coverage, immutable PDFs and snapshots, schedule recovery, corrections after full credit, and scoped exports. The compatibility checks covered Projects, Training, Tasks and Work Logs.

The final browser rerun passed all four delivery workflows. It covered accepted Development Quotation through schedule, approval, official issue and verified PDF sharing, Course and fee-based Internship consolidation with exclusions, Work Log classification and duplicate prevention, and partial Credit Note reconciliation. It also verified the enrollment allocation report. Eighteen screenshots cover six views at 1366, 768 and 390 pixels.

Excel verification checked ZIP integrity and confirmed that exact decimal values and formula-like text remained strings. The final read-only development audit still found 31 applied checksums, one historical rollback, zero failed or pending migrations, 141 business tables and zero Phase 12 permissions.

Private staging and verification took about 80 minutes, plus the prerequisite read-only checks. Independent QA and deployment authorization remain pending.

[Database rehearsal](../../verification/rehearsal-f3szw6/rehearsal.json) · [Isolated test log](../../verification/final-focused-tests.log) · [Final browser log](../../verification/final-browser-tests.log) · [Responsive screenshots](../../verification/finance-browser) · [Development ledger](../../verification/development-ledger-final.json)
