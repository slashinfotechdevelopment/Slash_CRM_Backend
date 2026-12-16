# Phase 13 corrected candidate verification

This candidate is staged for independent Antigravity re-QA. The original 75-entry seal was independently reverified. Normal development remained read-only. All payment, numbering, grant fixtures and test actions used isolated schemas.

## Migration and preservation

| Check | Evidence |
| - | - |
| Normal development | 34 successful, one historical rollback and zero failed or pending. 154 business tables, 269 permission definitions, 497 role grants and zero direct grants. |
| Corrected isolated upgrade | 36 successful, one historical rollback and zero failed or pending. 175 business tables, 283 permission definitions, 497 role grants and zero direct grants. |
| Corrected fresh rehearsal | 36 successful, zero rollback and zero failed or pending. 175 business tables. |
| Original rows | The full fingerprint differs only on permissions. Removing the 14 authorized additive definitions yields exact fingerprints for all 154 original tables. All 269 original permission definitions and all existing grants are preserved. |
| Protected data | Historical ledger and SQL hashes matched. The protected Super Admin, original official numbering and DPAPI fingerprint matched, as did the four active Media files. Live session activity was the only baseline drift. |

| Migration | Verified SHA-256 |
| - | - |
| 20261201180000_add_centralized_payments | 91e26805b97ad76e0d20d98ee7f2af310503f0310a3c9a0b1ead48c625f8bdff |
| 20261201181000_guard_centralized_payments | d271211e4351d8f9567feaabc02dc62790650dd3959ac375703f2518a28aca66 |

The 4,994,443-byte baseline backup matched SHA-256 7cbf6c63db6b4f25a97e53153d0ddb3057db126437128c627c336ea30e12c878. The read-only corrected rehearsal check is recorded in [migration integrity](../../verification/takeover-migration-integrity.json).

## Ten-defect closeout

| Independent QA defect | Correction and test evidence |
| - | - |
| High 1 · GST paise drift and missing invoice offset | Event-by-event cumulative application and refund, exact component limits and a backend-derived invoice GST offset. Verified by the five-slice case, refund slices and browser invoice summary. |
| High 2 · Tax classification and voucher eligibility | Evidence-based effective rate, independent Rule 50 fallbacks, unsupported case rejection and required original voucher. Previously applied proceeds released from issued invoices stay commercial credit. Verified by unit cases and statutory advance/Credit Note regressions. |
| High 3 · History and bounced cheques | Allocation dates respect collection and invoice dates. Statement credit is derived at the cutoff and uncleared bounces are excluded. Verified by historical reports and both bounce cases. |
| High 4 · Bank overmatching and invalid gross/net | Serialized statement and target caps, two-decimal fees, direction-aware gross, replay, scoped suggestions and matching. Verified by overmatch, gross/net and actual upload/match tests. |
| High 5 · Authorization gaps | Preview checks the employee grant before parsing. Allocations, replays, lookups, summaries, exports and attributed data apply relevant financial scopes. Denial tests used valid isolated employee sessions. |
| High 6 · Production mode and Advance Request ceiling | Development/test policy and execution gate, eligible document ceiling, revocation and isolated simulation events. Verified through API and browser. |
| High 7 · Filtered lookup and linked payments | Use the schema's BillingAgreement.source. Verified by filtered lookups and a linked advance through the record-payment form. |
| Medium 1 · Allocation retry conflict | Replay identical operation and verify destination visibility. Changed requests conflict. Verified by durable event ID and concurrency checks. |
| Medium 2 · Collection dimensions | Claim-level attribution and stable training origin, with gross conserved and confidential labels filtered. Actual Project, Course and Internship payments asserted. |
| Medium 3 · Payment Ops diagnostic confidentiality | Financial route redaction and response correlation. Verified by private cache controls, redacted errors and correlation ID checks. |

The corrected candidate also enforces course and internship commencement per fee-paying enrolment. Unregistered agreements use the frozen enrolment amount. Free and stipend-based arrangements remain excluded. Bank matching uses a valid request key, and the statement suggestions query uses training placements to resolve scoped stipend payouts.

## Verification commands and results

- Backend Nest build, frontend type check and production Vite build passed. Frontend lint passed. Backend lint completed with existing repository warnings.
- Payment math, GST and parser unit suite passed **5/5**. The four-test version combined rounding into another test and omitted several original CSV assertions. The standalone rounding case and detailed CSV and XLSX assertions were restored.
- Phase 12 rounding, Phase 13 payments, defect regressions and extended coverage passed **14/14** tests.
- Phase 13 operations passed **4/4** tests in its own clean fixture schema. It verifies defaults and closes a period, so it uses an isolated clone separate from suites that intentionally leave pending requests.
- The authenticated browser suite passed **6/6** workflows, with representative layouts checked at 1366, 768 and 390 px. See [the browser log](../../verification/takeover-browser-acceptance.log). The six definitions and 24-row requirement mapping are in [acceptance](./phase13-acceptance.md).

[Clone verifier](../../verification/takeover-clone.cjs) restores a new guarded isolated target and verifies the migration ledger. [E2E launcher](../../verification/takeover-e2e.cjs) takes that target followed by the selected suite paths and redacts connection details from diagnostics. The preserved original candidate remains independent of this corrected source seal.

## Release prerequisites

Independent re-QA and separately authorized remediation of the previously exposed development database credential are required before deployment. Live gateway integration remains disabled. GST eligibility, official voucher numbering, organization identity and document configuration must be verified before statutory issuance. See the [gateway contract](./phase13-payment-gateway-contract.md), the [Phase 15 notification handoff](./phase13-notification-contract.md) and [supported GST limits](./phase13-acceptance.md#gst-support-and-limits).

