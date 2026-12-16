# Slash CRM Phase 11.1 implementation report

## Verdict

The Phase 11.1 implementation is in a private release candidate. It adds Development Projects, Internal and Development Work Logs, centralized Task context, private costing and additive Change Orders. The normal development installation remains on Phase 10.2. A separate approval is required for deployment.

## Project and commercial execution

- A Project can be created manually from an exact accepted quotation, a confirmed Development Deal or direct terms for an existing Client. The source and original agreement are retained. Direct terms are labeled as staff-entered terms.
- Quotation allocations reserve complete selected lines by acceptance and line key. Exact revision references, quantities, rates, tax treatment, GST, discounts, accepted amounts and hashes are preserved. Concurrent claims for the same line resolve to one allocation. The agreement's advance and final payment terms stay at agreement level.
- Multiple operational Projects may reference a confirmed Deal. A single Project can claim the indivisible Deal value. An accepted primary quotation takes precedence when creating Projects. Cancelling a Project preserves its allocations.
- The configured PROJECT policy assigns the official number on DRAFT → PLANNED. Numbering commits with the status update and an exact retry returns the existing number. The other transitions are PLANNED → IN_PROGRESS or ON_HOLD, IN_PROGRESS → ON_HOLD or IN_REVIEW, ON_HOLD → IN_PROGRESS, IN_REVIEW → IN_PROGRESS or COMPLETED, COMPLETED → CLOSED or IN_PROGRESS, and CLOSED → IN_PROGRESS. DRAFT, PLANNED, IN_PROGRESS, ON_HOLD and IN_REVIEW can be cancelled. Holds, cancellations, review returns and reopenings require reasons. Required milestones and approved deliverables gate completion. Active timers must be resolved before a terminal transition.
- Team assignments use eligible employees, department context, effective dates, recorded effort estimates and operational labels. Ending an assignment preserves its history. Project and milestone dependencies reject cycles. Milestones support optional Development presets. Deliverables retain textual evidence, independent review and revision history.
- Project progress can use the rounded mean of active Tasks, weighted milestones or a reasoned manual override. Cancelled and archived Tasks are excluded. Weighted milestones must total 100 percent before activation. Progress and lifecycle are independent.

## Tasks, Work Logs and costing

- Project and centralized Task views use the same Task ID. Creation and editing validate the Project, optional milestone and employee eligibility. Existing Task history remains linked. Tasks with recorded work cannot move to another execution context. Scoped lists and related labels respect Task and Project access.
- New timer operations use one Work Log system across Internal work, Projects, milestones and Tasks. Start, pause, resume and stop persist server-timed intervals. An employee-row lock and a unique running slot serialize new timers. The existing legacy writer takes the same employee lock, and a database guard rejects a competing legacy running timer. The legacy Task history and Internal timer API remain available for compatibility.
- Manual work requires a start and either an end or validated duration. It rejects future or overlapping intervals, including overlaps with legacy time entries. Draft, submission, approval, rejection and historical correction preserve the original evidence. Independent approval prevents double-counting corrected work. Scoped managers can reconcile a running or paused timer, including one left by a deactivated employee. Long intervals require reasons.
- Effective-dated employee rates are snapshotted on approval. Missing rates and currency mismatches remain visible as unresolved costs. Rates use the entry's starting Asia/Kolkata work date. Project estimates, approved labor and recorded expenses stay distinct. Immutable quotation estimates linked to allocated lines are attributable to the Project. Other quotation estimates are shown at agreement level. Authorized profitability uses net Project revenue excluding GST and accepted Change Orders. Margin is undefined at zero revenue.
- Project, deliverable and expense files use the existing scan and checksum controls. Expense attachments have a separate authorization check. With ClamAV deferred, textual evidence remains usable and the file path fails closed.

## Change Orders and sharing

- Change Orders have their own identity, revisions, approval history, issued PDF and unique acceptance. They extend the original scope with additional requirements, effort, scheduling, milestones, deliverables, and commercial terms.
- The existing pricing and GST engine calculates additive Catalog and custom items, discounts, advance and final obligations. Issuance checks independent approval eligibility and current approval coverage, assigns a configured CHANGE_ORDER number, and freezes the issued snapshot. It uses existing templates, render leases, PDF limits and immutable bytes. Prior released revisions remain available to authorized staff.
- Existing delivery controls cover secure links, expiration, revocation, email and manual WhatsApp preparation. The public page exposes the issued commercial terms and required confirmations without staff or cost data. Public identity is self-reported. Manual acceptance retains recorder, customer-reported details, method and date, notes and scanned evidence references. The accepted order adds Project revenue while the original agreement remains immutable.

## APIs and web routes

| Area | API paths under /api |
| --- | --- |
| Project dashboard and oversight | GET projects/overview, projects, projects/lookups, projects/:id and projects/:id/history. POST projects. PATCH projects/:id. |
| Project operations | Project-scoped lifecycle, commercial, progress, team, team/:member/end, milestones, presets, dependencies, deliverables, deliverable responses and documents. |
| Costing | GET or PATCH projects/:id/costing, POST projects/:id/expenses, and verified document upload/download routes for Projects, deliverables and expenses. |
| Tasks | Existing Task list, detail, create and update paths with workType, projectId and milestoneId. |
| Work Logs | GET or POST work-logs, GET work-logs/active and work-logs/review, POST work-logs/timers, PATCH work-logs/:id, and POST actions for submit, review, correct, timer and reconcile-timer. Employee cost rates are under work-logs/cost-rates. |
| Change Orders | List and detail under change-orders, creation and preview under projects/:id/change-orders, change-orders/:id/actions, and revision-scoped PDF routes. Sharing reuses commercial-documents. Public and staff Change Order confirmations use change-order selection, accept and response paths. |

The web pages are under /execution, /execution/projects, /execution/work-logs and /execution/change-orders. Project and Change Order lists include detail and creation routes. Work Log reviews use /execution/work-logs/review. The existing /tasks, /tasks/my, /tasks/:id and /public/documents pages provide access to the new workflows. Client, Deal, accepted quotation and employee profiles include scoped Project summaries.

The migration defines 25 capabilities in the execution_projects, work_logs and change_orders namespaces. It assigns no grants. Dormant projects.* permissions were kept distinct so existing grants would not activate the new module. The application honors OWN, ASSIGNED, DEPARTMENT and ALL scopes and explicit DENY. Commercial access, costing, estimate editing, profitability, expenses and employee rates use distinct checks.

## Migration and data preservation

- Migration is 20261130160000_add_service_execution. SHA-256 is 52d6b3cae3394a60a79a9f18b34a64115f068862786cce3ce88db70fa7485856.
- The 16 new tables are projects, project_allocations, project_members, project_milestones, project_dependencies, project_milestone_dependencies, project_deliverables, project_deliverable_revisions, project_documents, work_logs, work_intervals, employee_cost_rates, project_expenses, change_orders, change_order_revisions and change_order_acceptances.
- Existing Tasks receive work_type with default INTERNAL and optional restrictive Project and milestone references. The migration extends commercial document ownership to include a Change Order revision, appends CHANGE_ORDER to existing document Settings enums, and adds the legacy timer guard and permission definitions.
- Fresh replay applied all 30 migrations and produced 121 business tables. The isolated upgrade restored a consistent backup and applied only the Phase 11.1 migration. All 30 successful checksums verified on both targets. The running development ledger had 29 successful migrations throughout the rehearsal.
- The restored upgrade preserved all 105 existing business tables. It compared original columns for Tasks, commercial documents and existing permission entries and checked content and counts of other tables, including users, retirement markers, roles, grants, Settings and Media.
- The isolated backup was 4,847,200 bytes. SHA-256 was ea266ad21eb2e3e182486ddbffe56920b3919ecb0ae0cadeda98cc9ca81ded3f. The dump remains in the restricted candidate directory.

## Verification

- Prisma validation and generation passed. Backend Nest and frontend TypeScript/Vite builds passed.
- 37 focused unit tests passed for execution invariants, Task visibility and quotation calculations.
- All 48 focused API integration and compatibility tests passed across Projects and Work Logs, Change Orders, quotation acceptance and legacy Task timers. The Change Order suite covered stale approval, failed issuance with no consumed number, and immutable acceptance. The Project suite covered a scanner-unavailable 503 and verified upload, access and download using the isolated scanner test double.
- The three browser workflows passed. The first covered accepted quotation allocation, Project planning, team and milestone setup, centralized Task creation, shared timer control, independent Work Log approval and a visible update of Project progress to 60 percent. The second covered Internal and Development creation from the centralized Task list, manual work, reset of dependent milestone choices and the same Task ID in both views. The third covered Change Order approval, official PDF, secure sharing and public acceptance. The four representative pages were checked at 1366, 768 and 390 px, with 12 screenshots captured under the isolated browser test workspace.
- A read-only check on December 1 reconfirmed the normal development target, all 29 deployed checksums, 105 business tables, no failed migration records and the absence of Phase 11.1.
- The legacy Task test had an outdated retired-Client expectation. Phase 10.2 independently reproduced 401 on the isolated 29-migration baseline. The candidate updates only the retired-session assertion to follow that contract.

## Release and follow-up

Before rollout, configure the PROJECT and CHANGE_ORDER numbering policies if they are absent, verify commercial templates and approval rules, and provision only separately approved permissions. ClamAV remains deferred and live scanning was outside this phase. Course and Internship execution remain Phase 11.2 work.

### Phase 11.2 extension contract

Add real foreign keys for batches, sessions and enrollments when those models exist, and update the Task and Work Log context constraints in the same migration. The centralized Task resolver must validate the selected offering, batch and optional session or enrollment as one relationship. Work Logs should derive context from the linked Task when present and retain the existing employee lock, interval rules, review lifecycle and cost snapshot. Each new execution context needs its own scoped list and write checks. Participant exercises and intern activities belong to their enrollments and may reference an internal supervision Task. The future enrollment and scheduling models also need to preserve internship FREE, FEE_BASED and STIPEND_BASED provenance.

### Phase 12 billing contract

See the [Phase 12 billing extension contract](./phase12-billing-extension-contract.md) for the deployed Phase 11.2 Course and Internship additions.

| Provenance | Input to billing |
| --- | --- |
| Accepted quotation | Exact QuotationAcceptance and issued revision IDs, accepted configuration and hashes, and selected line allocations. Agreement-level payment obligations remain on the original acceptance. |
| Confirmed Deal | Frozen confirmation snapshot and the optional unique Deal revenue allocation. Operational Projects with no allocation do not add receivables. |
| Direct Project terms | Explicitly entered terms, currency and net/tax amounts with direct provenance. |
| Accepted Change Order | Independent ChangeOrderAcceptance and issued revision IDs, PDF and snapshot hashes, exact terms, accepted amounts, GST, discounts and separate advance or final obligations. |

Billing should reconcile allocated and unallocated source value from those records and preserve the original amount and GST components of each accepted item. Project completion, project profitability and employee cost rates carry no settlement or accounting implications.

## Candidate custody

Candidate path is `C:/Users/Slash/AppData/Local/Temp/slash-phase111-784873587384`. The source manifest, checksum evidence, rehearsal script, isolated test runner and backups stay under this restricted path. The runtime code and migration were staged only in the candidate. No new permissions, files or financial obligations were created in the normal development database.

The source manifest contains 145 changed or new files, including generated Prisma sources. The largest manually maintained backend source is 291 physical lines, the largest frontend source is 296, and the largest test is 220. The manifest SHA-256 is `9b8da3828f503654f0d9c627edd6282f4d13ff749b44bbb55d3ab8c111b84d7a`.

Active implementation and verification took about 90 minutes across both sessions. Candidate creation to report closure took about 18 hours and 34 minutes, including the overnight interruption.