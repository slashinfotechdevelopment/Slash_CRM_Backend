# Phase 13 acceptance and re-QA

The requirement wording and numbering are from the original Phase 13 brief. The final evidence links below supplement the prior independent re-QA and staged verification.

| # | Business requirement | Candidate evidence |
| - | - | - |
| 1 | Manual payments and online payment foundation. | Manual payment and receipt browser workflow, payment E2E and gateway contract. |
| 2 | Configurable approval by amount and payment method. | Final approval API and Settings browser suites cover thresholds, methods, independent counts and stale review. |
| 3 | Provider-neutral gateway foundation; live integration deferred. | Provider adapter contract and simulated public checkout, with live integration disabled. |
| 4 | Secure no-login invoice payment links supporting full and permitted partial payment. | Public capability, payment maximum, expiry and revocation evidence in gateway and independent re-QA. |
| 5 | Advances against agreements, advance requests or directly against Clients. | Payment E2E, scope and obligation caps, and linked advance browser workflow. |
| 6 | Manual and optional automatic oldest-due-first allocation. | Payment allocation E2E and focused historical and concurrency checks. |
| 7 | Excess payments retained as customer credit for later application or refund. | Allocation, Credit Note refund browser workflow, and as-of balance checks. |
| 8 | Automatic receipt issuance after actual verification and required approval. | Authenticated invoice payment browser workflow, including receipt issuance and render. |
| 9 | Receipt PDF, email submission, manual WhatsApp sharing and secure public links. | Coverage E2E for PDF retry, isolated email and sharing, and independent link checks. |
| 10 | Cheque pending clearance, clearance confirmation and bounce handling. | Historical cutoff, independent reversal API and browser checks. |
| 11 | Optional configurable Project, Course and fee-based Internship commencement restrictions. | Existing Project and stipend exclusion coverage plus final quotation, Deal, direct, scoped override and disabled-gate checks. |
| 12 | Full and partial refunds with independent approval and manual disbursement confirmation. | Payments E2E and authenticated Credit Note refund workflow. |
| 13 | Authorized reversals with mandatory reason and independent approval. | Final cheque reversal API and browser checks, including rejection, replay, compensation and no self-approval. |
| 14 | Manual reconciliation and CSV/Excel bank statement import and matching. | Customer, stipend and refund match/unmatch API checks, existing Excel import and stock browser reconciliation workflow. |
| 15 | Manual stipend disbursement with approval and history. | Prior independent evidence, stipend browser workflow and isolated disbursement-to-bank matching. |
| 16 | Applicable GST advance receipt/refund vouchers and final tax invoice adjustment without double taxation. | GST units, five-slice reconciliation, historical rates, and advance-voucher browser workflow. |
| 17 | Configurable aging buckets, default 1–30, 31–60, 61–90 and 90+ days. | Finance policy and aging/reporting operations E2E. |
| 18 | Manual reminders now, automated notification foundation for Phase 15. | Reminder coverage, audit and [Phase 15 notification contract](phase13-notification-contract.md). |
| 19 | Corporate, Classic and Modern receipt templates with organization branding. | Receipt rendering and immutable branding snapshots in payment and browser evidence. |
| 20 | Daily, monthly, yearly and custom reports by Client, Project, Course, Internship and payment method, with applicable Excel, CSV and PDF exports. | Report filtering, attribution and export coverage, with final pending cheque exposure checks. |
| 21 | Provider-neutral gateway settings with simulation and live integration disabled. | Isolated settings and public workflow, including environment gating and zero real ledger impact. |
| 22 | Phase 12 nonzero invoice rounding Credit Note correction. | Rounding E2E and authenticated rounded-invoice correction and refund workflow. |
| 23 | Complete Client financial statements with invoices, notes, receipts, advances, allocations, refunds and running balances. | Client statement, historical cutoff and pending cheque exposure regressions. |
| 24 | Configurable financial period closing and authorized reopening with audit history. | Focused close/reopen API and browser workflows and competing posting controls. |

## Architectural safeguards

Finance actions apply server-side permissions, data scopes and explicit DENY. Protected Super Admin, original document and payment snapshots, audit, grant separation and database guards are tracked separately from the 24 business requirements. Candidate verification compares the upgraded database with the preserved baseline, checks Media and DPAPI identity, and confirms zero automatic grants. [Final candidate verification](phase13-final-verification.md)

## Browser workflows

1. Start from the issued invoice, record a partial bank payment, complete verification and independent approval, confirm, allocate, render the receipt and assert the remaining invoice balance.
2. Record a linked taxable advance, issue its voucher, allocate it to an invoice, verify the invoice GST offset and load a Client statement.
3. Open the real public demo capability, submit failed and successful attempts, inspect attempt history and compare the real ledger counts before and after.
4. Pay a rounded invoice, create and issue the Credit Note, disburse the released-credit refund and reconcile its bank debit. Reversal and cheque compensation are also exercised by API integration.
5. Submit two partial payouts against an approved stipend obligation, approve using a separate OTP session and confirm both. Verify the full balance is disbursed.
6. Preview and import a bank CSV, match the collection, verify the reconciled line and close and reopen a financial period with a recorded reason.

The tests authenticate via the application OTP flow and wait for the corresponding UI requests and persisted outcomes. The browser assets and authenticated route content are required. Unexpected authorization responses, server errors, missing assets and browser errors fail the suite.

## GST support and limits

The candidate supports ordinary domestic INR service advances with verified statutory organization and Client data, eligible effective tax evidence, and separately evaluated rate and nature fallbacks. It keeps the issued invoice financial snapshot and PDF immutable. The linked allocation ledger supplies the net advance GST offset to invoice Finance reads and the GST advance report. Releases compensate that offset. Credit returned from an issued invoice is commercial customer credit and ineligible for a statutory Refund Voucher. Configure and verify voucher numbering and GST eligibility before issuance.

Foreign supplies, reverse charge, unsupported Union Territory tax cases, goods, and IRN-required issuance are outside this candidate. The statutory evidence review remains the operator’s responsibility. ClamAV infrastructure remains deferred and evidence attachment remains fail closed when scanning is unavailable.
