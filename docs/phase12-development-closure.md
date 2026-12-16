# Phase 12 development closure

**Deployed and verified on 1 December 2026.** Independent QA passed with zero confirmed blocking, financial or security defects. The coordinated release enables centralized billing and invoice management in development.

## Deployment and recovery

- Verified all 119 entries against the approved manifest `568748fbbd4e5426ba1be6ca3c375218abd73e4a8d2ac085b24c0a939c9cbaed`. Published 117 repository files byte-for-byte and retained the two verification scripts in the deployment evidence. Both normal development builds passed.
- Confirmed writer shutdown at 1 December 2026 at 5:16:33 pm IST. Took a fresh ACL-protected 4,955,071-byte backup with SHA-256 `0c0e9efcc84ba3db318490eb22dbcde26d725872c8e67623597ecd1bb66a668f`. The dump retains binary values, triggers, routines and events.
- Restored the dump into `slash_legacy_test_phase12_deploy_6dfd0a8899`. The ledger and all 141 table fingerprints matched before the isolated upgrade. All 141 fingerprints matched again after applying the restricted bundle in isolation.
- Applied the approved bundle to `localhost:3306/slash_infotech_crm`. Development now has 34 successful migrations, one historical rollback, zero failed or pending migrations, and 154 business tables. All 31 historical checksums and the rollback entry matched.

| Applied migration | SHA-256 |
| --- | --- |
| `20261201150000_add_centralized_billing` | `b310caa08ef19aadddcd7e7a632a2e354e1844934e2a9ab14815d97b1e475762` |
| `20261201151000_guard_centralized_billing` | `22694d8ba5ee81b370aaff6151dfcd54bf02c6a083343ce4dd6675d9de43fd0e` |
| `20261201152000_reconcile_billed_work_corrections` | `f99882e5179af49885314a89a091f091b54c2e555468cd123d6cff6724c41e35` |

## Data and runtime verification

- Before restart, all 141 original table fingerprints matched, including users, grants, the protected Super Admin, Media and document numbering. Four active local Media files matched their recorded checksums. Environment files, the DPAPI launcher and the CurrentUser key matched their preflight hashes.
- Added 14 Finance permission definitions, 13 billing tables and zero automatic grants. The new operational tables remained empty. Billing policy stayed unassessed and the coordination row remained at its migration default.
- Restarted the API through the existing DPAPI launcher. The API on port 5000 and web on port 5173 returned HTTP 200 at 1 December 2026 at 5:20:39 pm IST. Verified 15 authenticated read routes, 6 unauthenticated rejections, 3 staff permission rejections and 11 browser routes. Both smoke sessions were closed.
- The post-smoke fingerprints matched all 137 existing tables outside authentication and audit bookkeeping. The smoke checks created no billing agreements, invoices, scheduled obligations or adjustment documents, and allocated no official numbers.
- Development ClamAV remains deferred. The compiled upload guard returned HTTP 503 before accessing storage. Automatic billing generation remained disabled.

- A preflight assertion exposed a local development database credential in its diagnostic output. The assertion now reports a generic mismatch. Active credential configuration was preserved.

## Remaining limitations and configuration

- Ordinary supported GST issuance requires a verified GST eligibility determination, official numbering for the appropriate document type, and applicable organization configuration. Special GST supplies and IRN-required issuance remain unsupported.
- Credit Notes against a nonzero rounding adjustment are blocked. Debit Notes require an accepted Change Order. Hourly billing requires manual selection of approved work.
- Automatic generation requires explicit enablement and a properly authorized scheduler actor. Existing upload workflows remain fail closed while ClamAV is deferred.
- Assignment of Finance permissions and Phase 13 payment work require separate decisions. [Phase 13 payment extension contract](./phase13-payment-extension-contract.md)

Active deployment and verification took 8m 52s from custody staging. Confirmed downtime between the quiescence check and both HTTP readiness checks was 4m 6s. Recovery copies, the backup, manifest and evidence are under `C:\Users\Slash\AppData\Local\Temp\slash-phase12-deployment-c3886e40ecd0`.

[Phase 12 implementation and GST references](./phase12-centralized-billing.md) · [Independent candidate evidence](./phase12-verification.md)
