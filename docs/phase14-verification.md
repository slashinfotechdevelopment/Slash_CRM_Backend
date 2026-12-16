# Phase 14 Basic Support verification

Verification ran on the private release candidate on 3 December 2026 IST. Normal development stayed on Phase 13 and returned HTTP 200 on ports 5000 and 5173.

## Baseline and migration rehearsal

| Check | Normal development | Fresh isolated schema | Restored isolated upgrade |
| --- | ---: | ---: | ---: |
| Business tables | 175 | 186 | 186 |
| Successful migrations | 36 | 37 | 37 |
| Historic rollbacks | 1 | 0 | 1 |
| Failed or pending migrations | 0 | 0 | 0 |
| Permission definitions | 283 | 86 from migrations | 296 |
| Role grants | 497 | 0 | 497 |
| Direct grants | 0 | 0 | 0 |
| Official numbering policies and allocations | 0 and 0 | 0 and 0 | 0 and 0 |

The forward migration is `20261203123000_add_basic_support`. SHA-256 is `e2f056de057d4b42f7981ed5a67c9af64b208289de7b79f352845fae2b71c724`. The migration adds eleven Support tables and the TICKET value to the two existing centralized numbering columns. It recreates the existing numbering foreign key unchanged. It adds thirteen permission definitions in the separate `support_tickets.*` namespace, because legacy `support.*` codes already carry grants.

The 5,068,423-byte consistent snapshot was restored in isolation. The restored schema matched every original business-table row fingerprint and the historical ledger before migration. The upgrade preserved all 175 original table fingerprints after excluding the thirteen additive permission rows. The separate live snapshot comparison found no business-table or ledger differences. The active Super Admin, four Media file SHA-256 values, and existing DPAPI fingerprint passed the normal development custody checks.

The isolated rehearsals used fresh targets after MySQL surfaced two issues in unpublished SQL. Support foreign keys now restrict updates to referenced IDs to support MySQL CHECK constraints. Distinct permission codes avoid collision with Phase 1 definitions. The historical SQL and live ledger were never edited. The private verification directory records final isolated target names and checksums.

## Builds, lint and focused tests

- The backend NestJS build and frontend TypeScript/Vite production build passed.
- Changed-file frontend lint passed. Backend lint passed with one pre-existing XML control-character sanitization warning.
- Five focused authenticated/public API cases and 36 affected shared Task, visibility and file-validation unit cases passed.
- The API suite tested scan-disabled and scan-failed conditions and verified no Media was persisted. Successful image uploads and downloads used the existing isolated scanner fixture and verified PNG bytes. Live ClamAV remains deferred.
- The scoped API cases use existing signed fixture sessions and persisted test records. The browser logs in through an actual OTP exchange with the isolated mail transport.
- Previous unrelated TypeScript diagnostics and lint warnings remain tracked for Phase 17.

## Browser acceptance

The final Chrome run passed all four real workflows. Each workflow checks responsive layouts at 1366, 768 and 390 px. Screenshots are in the candidate evidence.

| Workflow | Result |
| --- | --- |
| Staff creates and assigns a customer ticket, replies, resolves and closes | Passed |
| Staff creates an internal ticket, links an existing Task, adds a private note and sees recorded work | Passed |
| Customer submits, tracks, replies, confirms resolution and reopens | Passed |
| Staff verifies the TICKET numbering route, updates settings, reads actual dashboard and report data and exports CSV | Passed |

The final browser log records the result of each workflow and the responsive check. The browser harness routes every application request to the private build and isolated API. It substitutes the optional external font stylesheet with an empty local fixture during acceptance. Application console exceptions, failed resource requests, unauthorized API responses, unexpected server errors and page overflow fail the browser checks.

## Implementation timing

Recorded implementation windows overlap. The ticket master, assignment, configuration and staff entry points spanned about 20 minutes from candidate creation to the initial Support Settings page. Lifecycle and customer operations spanned about 18 minutes from the initial lifecycle module to the public pages. The initial reporting and Task integration spanned about 10 minutes from the reads service to the related-record UI. Integration, build, migration and browser verification continued after these windows. Individual active development times were not separately logged.

See the [acceptance matrix](./phase14-acceptance.md) and the candidate’s SHA-256 manifest for the exact source and evidence files.
