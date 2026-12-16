# Phase 10.1 Quotation Core and Commercial Management

Implemented and verified in a private backend and frontend candidate on 30 November 2026. The normal development application remains on its deployed schema. The next step requires separate approval for a controlled development deployment.

## Commercial workflow

- Create a draft from an eligible Deal or business Client. The editor also opens the existing Client creation form with its scope checks and duplicate warnings. Deal imports retain the agreed pricing basis and show differences without changing the Deal or its status.
- Quote identities retain their draft reference and one official number. Revisions carry item, recipient, ownership, term, tax, price and commercial snapshots. Issued revisions are immutable through the application. An open draft leaves the previous issued revision in force. Replacement issuance supersedes it in the same transaction.
- The seven tables are `quotations`, `quotation_revisions`, `quotation_items`, `quotation_costs`, `quotation_approval_rules`, `quotation_approvals`, `quotation_activities`. Restrictive foreign keys retain source references. Identity locks serialize lifecycle operations and optimistic versions reject stale changes.
- Private estimates are stored independently. Cost viewing, cost editing and profitability are separate permissions. Normal quotation detail and the issued commercial snapshot omit costs and margin. Gross profit uses net selling revenue excluding output GST. Margin is undefined at zero revenue.

## Calculation and approval

- The backend calculates weighted line amounts with Decimal. Monetary amounts use two-place half-up rounding and rates support four decimal places. Fixed and negotiated items use one unit, hourly items use estimated hours, and duration pricing multiplies rate, units and duration.
- Line discounts are applied first. The overall discount is allocated across selected payable amounts using the largest fractional remainder, with display order and line key as a stable tie-breaker. Required and potential optional amounts are shown before overall discount. Only selected add-ons affect payable, taxes, advance and approval.
- GST resolution shares the Settings classification, jurisdiction and effective-date rules. Each line snapshots its applicable version and components. CGST and SGST apply to supported local supplies and IGST to supported interstate supplies. Unsupported scenarios require correction. Free and stipend internships have zero customer payable.
- Organization finance and quotation preferences supply defaults. Authorized overrides support none, percentage, fixed or full advance, with the exact remainder due on completion, delivery, a specified date or the configured payment term.
- A single matching rule wins by ascending unique priority. Amount thresholds use the selected grand total including output tax in the rule’s configured currency. Effective discounts include both discount levels. Department and business type narrow applicability, and AND or OR applies to configured thresholds.
- Independent active employee approvers must hold an eligible role and the scoped approval and view permissions. Submission and decisions record the evaluated rule and coverage hash. The creator, preparer and submitter cannot approve their own configuration. Stale rules, changed terms or selections, and loss of eligibility require reevaluation. A required rule without an eligible approver blocks issuance.
- Only successful first issuance allocates the base quotation number through the existing QUOTATION policy. Later revisions share that number and receive distinct R01-style labels. Failed issuance rolls back allocation and mandatory audit writes. Cancellation requires a reason. Expiration is an explicit action after validity ends.

## API and web routes

| Surface | Routes |
| --- | --- |
| Quotation reads | `GET /api/quotations`, `GET /api/quotations/:id?revision=`, `GET /api/quotations/pending-approvals`, `GET /api/quotations/lookups` |
| Drafts and calculation | `POST /api/quotations`, `PATCH /api/quotations/:id`, `POST /api/quotations/preview`, `POST /api/quotations/:id/preview` |
| Lifecycle | `POST /api/quotations/:id/actions/:action` for submit, approve, reject, issue, revise, expire and cancel |
| Private estimates | `GET /api/quotations/:id/costs`, `PUT /api/quotations/:id/costs` |
| Approval rules | `GET/POST /api/settings/quotation-approval-rules`, `PATCH /api/settings/quotation-approval-rules/:id`, `GET …/lookups`, `POST …/preview` |
| Web | `/quotations`, `/quotations/new`, `/quotations/:id`, `/quotations/:id/edit`, `/quotations/pending-approvals`, `/settings/quotation-approval-rules` |

Client and Deal details expose related quotation summaries. Sales & CRM contains Quotations and Pending Approvals. The web feature keeps the existing Pages → Hooks → Connectors → Shared Axios Client structure.

## Migration, permissions and preservation

- Proposed migration `20261128160000_add_quotation_core` has SHA-256 `5cf9fafd38df953e06686bd0225123d8bc446b644848140cade02c2cb605031d`. It creates seven empty tables and leaves all 27 historical migration files byte-for-byte unchanged. The Git ignore exception preserves historical and future Prisma migration SQL.
- The private backup is `C:\Users\Slash\AppData\Local\Temp\slash-phase101-4e521353971c\pre-phase101-development.sql` (47,95,934 bytes, SHA-256 `8d3578a6654427185594415ee4dd02b175ddffeac4dd6bf9b2881374676e00b4`). Its isolated restore matched all 86 table fingerprints and retained the 27 successful migration rows plus the historical rolled-back row.
- The fresh replay `slash_legacy_test_phase101_fresh_0513600ee7` and the restored upgrade `slash_legacy_test_phase101_upgrade_67b597ddc8` each verified 28 successful migration checksums. All 86 existing table fingerprints matched before definition provisioning, including accounts, role grants, Clients, Leads, Organization Settings and Document Settings. All 15 Deal snapshots were compared field for field.
- Reused `quotations.approve`, `quotations.create`, `quotations.update`, `quotations.view`. The upgrade adds `quotations.cancel`, `quotations.discount`, `quotations.edit_costs`, `quotations.issue`, `quotations.manage_approval_rules`, `quotations.override_payment_terms`, `quotations.override_rate`, `quotations.revise`, `quotations.submit`, `quotations.view_costs`, `quotations.view_history`, `quotations.view_profitability`. The fresh database received all 16 required definitions. Provisioning repeated with zero inserts and left role and direct grants unchanged. The existing reserved `quotations.delete` definition is unused by this module.
- Normal development still has 27 successful migrations, one historical rolled-back migration and zero failed or pending migrations. It contains zero quotation tables. 83 original table fingerprints still match. Since the backup, audit records and user department and role memberships changed during normal development (audit 5,283 → 5,290, memberships 34 → 39, role assignments 35 → 36). A deployment should use a fresh backup and its current grant and membership baseline.

## Verification and candidate evidence

- Unit tests 17/17 across commercial calculations, approval matching and the existing course pricing suite.
- Isolated MySQL 21/21 across quotations and existing Client and Deal behavior. Tests include real approval and issuance, stale approval invalidation, rollback under an audit write failure, concurrent issuance, immutable snapshots and atomic superseding.
- Existing Settings 6/6 and Document Numbering 7/7.
- Browser 1/1 at widths 1,366, 768 and 390 px. Verified responsive list, editor, approval queue and rule settings, then calculated and saved a draft through the browser without allocating a document number.
- Backend and frontend builds passed. The manifest covers 36 backend and 19 frontend paths. Maximum changed manually maintained source or test lines are 192 backend and 292 frontend.
- The candidate, full source manifest and verification evidence are in `C:\Users\Slash\AppData\Local\Temp\slash-phase101-4e521353971c`. Source manifest SHA-256 is `1cd4537888f48527a8c546d5f3c0eb89aa069e500b9c912b8c1caace1032857c`. The backup and test data remain in restricted storage.

## Phase 10.2 boundary

The issued snapshot and exact revision form the input contract for later public links, acceptance evidence, document templates and PDFs. A later acceptance transaction should lock the Deal, reference the exact issued revision, and enforce one accepted primary quotation with a database unique key on the Deal. The selection evaluator recomputes any allowed add-on selection server-side. Approval coverage binds to the selected keys, current commercial version and evaluated rule. A changed selection must be reevaluated before acceptance. Public delivery, acceptance, PDF rendering, template versions and downstream billing remain future work.

Active working time was approximately 48 minutes across 28 and 30 November. Wall-clock time including the interruption was 41 hours 46 minutes.
