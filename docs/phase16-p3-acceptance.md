# Phase 16 P3 acceptance

## Independent QA reconciliation

The authoritative Antigravity report contains 17 sections. Its summary gives 4 FULL, 13 PARTIAL and 1 DEFECTIVE. The detailed 18-row matrix gives **3 FULL, 14 PARTIAL and 1 DEFECTIVE**. Only requirements 1 through 3 are FULL. Requirement 15 is DEFECTIVE. This review uses the detailed counts. The byte-identical report is included in the seal and retains the original wording.

## Exact 18-requirement matrix

| # | Requirement | P2 detailed | Corrected P3 | Delivery and release evidence |
|---:|---|---|---|---|
| 1 | Hybrid centralized dashboard | FULL | FULL | Nine capability-filtered sections with manual refresh and preserved native routes. |
| 2 | Administrator & employee customization | FULL | FULL | Layout revision, mandatory visibility, reset, and scoped employee preview with paging and search. |
| 3 | Dynamic role, dept & employee configuration | FULL | FULL | Employee, department, role and system precedence with deterministic tie-breaking. Management administration requires ALL. |
| 4 | Personal employee dashboard (14 widgets) | PARTIAL | FULL | Personal Task and check-in performance, recorded and approved hours, own Leave balances and requests, assigned Training, actionable approvals and workflow links for due records. |
| 5 | Management dashboard (17 sections) | PARTIAL | FULL | Separate booked, invoiced and collected values, eligible approval queues, and source-scoped operational exception detail. |
| 6 | Sales dashboard (14 widgets) | PARTIAL | FULL | Potential Deal and Quotation values, UNQUALIFIED outcomes, current Lead and Quotation staff cohorts, and historical confirmation attribution limited to currently authorized Deals. |
| 7 | Development dashboard (16 widgets) | PARTIAL | PARTIAL | Project portfolio progress and costs, accepted Change Orders, estimated and actual hours, complete or incomplete costs, overdue and blocked records, and authorized pending milestone billing. Legacy milestone records without billing provenance cannot establish an unbilled obligation. Targeted tests do not establish parity for all risk and cost cohorts. |
| 8 | Training dashboard (18 widgets) | PARTIAL | PARTIAL | All Overview filters validate across both namespaces. Adds staff workload, linked work, fee and stipend separation, and portfolio eligibility via paged authoritative progress reads. Portfolio eligibility throughput still needs a representative large-training benchmark. |
| 9 | HR dashboard (14 widgets) | PARTIAL | PARTIAL | Current shifts, holidays, weekly offs, approved leave, WFH and overtime, plus historical attendance statuses and verified overtime. Historical classifications require an existing attendance record. Effective past rules for missing records cannot always be reconstructed. |
| 10 | Finance dashboard (18 widgets) | PARTIAL | PARTIAL | Authorized outstanding portfolio, recorded project costs, GST, adjustments and catalog-based attributed financial amounts. Whole-document outstanding balances and client statements lack authoritative project-level allocation. Certain specialized chart points still use their widget-level report. |
| 11 | Support dashboard (13 widgets) | PARTIAL | FULL | Client scope gates names and records. Ticket age, linked work, reopened cycles and response/resolution detail use authorized contributors. |
| 12 | Notification dashboard (13 widgets) | PARTIAL | FULL | Source-authorized history, attempts, states, prior windows, module/channel/event filters and exact paging. SMTP acceptance is labelled as its own state. |
| 13 | Common authorized filters | PARTIAL | FULL | Fixes Training Overview, historical Sales reassignment, pending Payments and authorized project selection. Adds Billing, Notification and searchable scoped lookup filters. |
| 14 | Period comparisons | PARTIAL | FULL | Activity projections add prior windows for Lead sources and outcomes, Sales staff, Training attendance and sessions, GST, adjustments, refunds and Support response and resolution. Snapshot labels identify current-state metrics. |
| 15 | Authorized drill-down navigation | DEFECTIVE | PARTIAL | All authorized Payment widgets have a configured route. 131 widgets have centralized mappings, with six documented point or workflow exceptions. Some complex chart points still lack an exact contributor-specific route. |
| 16 | Centralized reports | PARTIAL | FULL | 50 registered reports with scoped rows and paging, including outstanding and aging, refunds and reversals, cheques, advances, Project costs and profitability, stipend disbursements, and approval queues. |
| 17 | CSV, Excel & PDF exports | PARTIAL | FULL | Shared report summaries and counts, exact signed decimal strings, formula escaping for spreadsheet exports, applicable module permission checks and row caps. |
| 18 | Performance optimization | PARTIAL | PARTIAL | Payment date selection precedes limits. Notification source checks use bounded batches. Shared registers and batched UI lookups reduce repeated work. Focused rerun latency improved. Management and Finance query counts remain higher than P2 and the Management timing was sensitive to competing compilation. |

## All independent QA defects

| Severity | Defect | Corrected behavior and evidence |
|---|---|---|
| High 1 | Missing drill-downs | Replaces the original allowlist with metric-specific mappings and specialized reports. Isolated navigation checks emitted links. Remaining point coverage is recorded under requirement 15. |
| High 2 | Pending Payment status | Pending verification, approval, clearance and draft use effective-date lifecycle filtering independent of confirmation. Financial parity tests include draft and verification. |
| High 3 | Training Overview filters | Validates internship batch, offering and plan in Overview. The guarded Training fixture exercises all three. |
| High 4 | Lifetime Payment cap | SQL range selection uses the later of effective date and cheque clearance. The volume fixture tests 5,206 lifetime records and the IST boundary. |
| High 5 | Notification history cap | Source-authorized keyset paging handles 20,000 events and 20,000 deliveries with exact filtered totals and mid-session deny. |
| High 6 | Historical Sales reassignment | Confirming employee and department remain selectable inside current Deal scope. The Sales regression covers reassignment, cancellation, detail and revocation. |
| Medium 1 | Cancelled confirmed Deals | Active confirmed commercial totals use CONFIRMED and COMPLETED. Historical conversion activity explicitly includes subsequent cancellations and reports them separately. |
| Medium 2 | Personal performance duplicates Work Logs | Uses completed Task transitions, deadline snapshots, first accepted attendance punches and distinct reviewed Work Log hours. |
| Medium 3 | Support Client privacy | Client scope gates tickets, client display/identifiers, filters, links and exports. The same-session deny regression tests them. |
| Medium 4 | Redundant Finance queries | One Billing scan for both periods, SQL date-constrained Payment reads and shared section projections. Remeasured latency and remaining query overhead are in verification. |
| Medium 5 | Money visualization | Finite numeric values determine bar geometry. Visible labels preserve exact financial strings. |
| Medium 6 | TrainingFinance compatibility | Course and internship fee reports accept the correct widget and legacy compatible report keys after rechecking source permission. |
| Low 1 | Sequential report lookups | Scoped requests run in batches of up to four. |
| Low 2 | Payments project filter | Selects authorized projects from Payment and Billing relationships and shows attributed collection slices. Whole-document balance exclusions are documented. |
| Low 3 | Export summaries | A shared source supplies CSV, Excel and PDF summaries. Unit tests compare signed monetary amounts, header, count and formula protection. |
| Low 4 | Lookup and preview cap | Search, pagination and selected-label restoration beyond the first 80 rows. The isolated lookup test verifies page two, search, and revocation. |

## Specialized calculations

| Area | Corrected functionality | Evidence boundary |
|---|---|---|
| Personal | Task completion/on-time decisions, accepted check-in punctuality, recorded and approved corrected work, upcoming follow-ups, Training sessions, tasks and milestones. | Widget retains workflow-native links for personal inbox and upcoming items. |
| Management | Operational exceptions for projects, tasks, milestones, invoices, unassigned Support, missing checkouts and failed deliveries. Current approvals cover Attendance corrections, Overtime, WFH, Payments, Refunds, Reversals, Stipends and Change Orders. | Reviews reuse current authorization and independent reviewer eligibility. |
| Sales | Current employee and department Lead conversion and Quotation values, historical Deal confirmations, pipeline, UNQUALIFIED and cancellation activity. | Historic assignment comes from a confirmation audit within currently visible Deals. |
| Development | TASKS project progress, accepted Change Order value, portfolio costs and margins, estimated, recorded, approved and billable time in their respective projections, costing gaps and milestone risk. | Incomplete costs yield unavailable margin. Milestone billing needs existing provenance. |
| Training | Scoped trainer and mentor session, attendance and evaluation activity, linked task and hours, transfer deduplication and authoritative live eligibility across batches. | Recorded eligibility and current eligibility have different lifecycle meanings. |
| HR | Recorded attendance and overtime, effective roster shifts, Holiday and WeeklyOffPolicy, approved Leave/WFH/Overtime and SQL-bounded lateness. | Missing historical rows do not establish absence. |
| Finance | Register totals, verified collections, existing aging and client statements, adjustment and hold reports, and catalog/snapshot-based attribution with an unattributed category. | Whole-document balances remain whole-document. Legacy commercial descriptions cannot identify an offering by themselves. |
| Support | Age, response, resolution and reopen data, linked tasks and correction-aware work, privacy-safe assignee/activity reports. | Rejects denied Client filters and protects private notes. |
| Notifications | Recorded events/deliveries, attempt and outcome counts, prior comparisons and exact scoped pagination. | SMTP acceptance represents SMTP handoff. |

The existing business model excludes company-wide P&L, advanced Support SLA/AMC/CSAT, WhatsApp, SMS, FCM, external recipient interaction tracking, and Flutter.
