# Phase 16 widget registry

This document records the original Phase 16 candidate. The [corrected P3 acceptance](./phase16-p3-acceptance.md), [verification](./phase16-p3-verification.md), and [widget and report inventory](./phase16-p3-drilldowns.md) describe the corrected seal.

The source of truth is `backend/src/modules/insights/widget-registry.ts`. The registry provides default order and visualization, and the source query provides the numerical results. Dashboard labels describe the workflow area. Coverage limits and pending verification are recorded in [acceptance](phase16-acceptance.md).

## My Work

| Widget | Source | Metric group |
| --- | --- | --- |
| Attendance | attendance | today |
| My Tasks | tasks | queue |
| My Work Logs | work | personal |
| My Leave | leave | personal |
| My Projects | projects | personal |
| My Leads | leads | personal |
| My Deals | deals | personal |
| My Training | training | personal |
| My Support Tickets | support | personal |
| My Approvals | approvals | eligible |
| My Notifications | inbox | unread |
| Upcoming Activities | schedule | upcoming |
| Quick Actions | actions | links |
| My Performance | work | hours |

## Management Overview

| Widget | Source | Metric group |
| --- | --- | --- |
| Business Overview | deals | confirmed |
| Sales | leads | overview |
| Clients | clients | acquisition |
| Quotations | quotes | overview |
| Projects | projects | overview |
| Tasks | tasks | overview |
| Work Logs | work | hours |
| Courses | training | course |
| Internships | training | internship |
| Employees | employees | overview |
| Attendance | attendance | hours |
| Leave | leave | overview |
| Billing | billing | register |
| Payments | payments | collections |
| Support | support | overview |
| Notifications | notifications | deliveries |
| Management Attention and Approvals | approvals | eligible |

## Sales

| Widget | Source | Metric group |
| --- | --- | --- |
| Lead Overview | leads | overview |
| Lead Sources | leads | sources |
| Lead Conversion | leads | conversion |
| Follow-ups | leads | followups |
| Sales Pipeline | leads | pipeline |
| Deal Overview | deals | overview |
| Deal Value | deals | confirmed |
| Quotation Overview | quotes | overview |
| Client Acquisition and Repeat Business | clients | acquisition |
| Employee Sales Performance | deals | employee |
| Department Performance | deals | department |
| Service Performance | deals | service |
| Lost Opportunities | leads | lost |
| Sales Trends | deals | trend |

## Development

| Widget | Source | Metric group |
| --- | --- | --- |
| Project Overview | projects | overview |
| Project Progress | projects | progress |
| Project Deadlines | projects | deadlines |
| Milestones | projects | milestones |
| Deliverables | projects | deliverables |
| Tasks | tasks | overview |
| Employee Workload | tasks | workload |
| Work Log Analytics | work | hours |
| Estimated vs Actual Hours | projects | estimates |
| Project Costing | costs | recorded |
| Project Profitability | costs | profit |
| Change Orders | projects | changes |
| Project Financial Status | billing | register |
| Approval Queue | approvals | eligible |
| Team Performance | work | performance |
| Project Risk Indicators | projects | risks |

## Training

| Widget | Source | Metric group |
| --- | --- | --- |
| Training Overview | training | overview |
| Course Performance | training | course |
| Internship Performance | training | internship |
| Batch Overview | training | states |
| Enrollment Analytics | training | enrollment |
| Batch Capacity | training | capacity |
| Session Overview | training | sessions |
| Participant Attendance | training | attendance |
| Syllabus Progress | training | syllabus |
| Participant Activities | training | activities |
| Trainer Performance | training | trainers |
| Mentor Performance | training | mentors |
| Completion Eligibility | training | eligibility |
| Course Financials | trainingFinance | course |
| Internship Financials | trainingFinance | internship |
| Stipend Overview | trainingFinance | stipend |
| Upcoming Training Activities | training | upcoming |
| Training Trends | training | trend |

## HR

| Widget | Source | Metric group |
| --- | --- | --- |
| Employee Status | employees | overview |
| Department and Role Distribution | employees | distribution |
| Employee Availability | leave | available |
| Today's Attendance | attendance | today |
| Present, Absent and Late | attendance | presence |
| Missing Checkouts | attendance | missing |
| Attendance Trends | attendance | trend |
| Recorded Working Hours | attendance | hours |
| Attendance Corrections | attendance | corrections |
| Leave Balances | leaveBalances | balance |
| Currently on Leave | leave | current |
| Upcoming Approved Leave | leave | upcoming |
| Eligible Leave Approvals | approvals | leave |
| Department Workforce | employees | department |

## Finance

| Widget | Source | Metric group |
| --- | --- | --- |
| Issued Invoices and Net Invoiced | billing | register |
| Billing Status and Approvals | billing | states |
| GST Breakdown | billing | gst |
| Verified and Approved Collections | payments | collections |
| Payment Methods | payments | methods |
| Advances and Unapplied Amounts | payments | advances |
| Outstanding Balances | payments | outstanding |
| Aging Buckets | payments | aging |
| Overdue Invoices | payments | overdue |
| Pending Payment Verification and Approval | payments | pending |
| Refunds and Reversals | payments | refunds |
| Credit and Debit Notes | billing | adjustments |
| Cheque Status and Holds | payments | cheques |
| Client Statements and Balances | payments | statement |
| Stipend Obligations and Payments | trainingFinance | stipend |
| Service-wise Financial Performance | billing | services |
| Recorded Project Costs and Profitability | costs | profit |
| Financial Trends | billing | trend |

## Support

| Widget | Source | Metric group |
| --- | --- | --- |
| Ticket Volume | support | overview |
| Open and Waiting Tickets | support | open |
| Resolved, Closed, Reopened and Cancelled | support | closed |
| Category and Priority Distribution | support | distribution |
| Department and Employee Workload | support | workload |
| Unassigned Tickets | support | unassigned |
| Ticket Age | support | age |
| First Public Employee Response | support | response |
| Resolution Elapsed Time | support | resolution |
| Reopen Statistics | support | reopen |
| Client Ticket Statistics | support | clients |
| Linked Tasks and Work Logs | support | links |
| Support Trends | support | trend |

## Notifications

| Widget | Source | Metric group |
| --- | --- | --- |
| Recorded Events | notifications | events |
| Pending and Scheduled Deliveries | notifications | pending |
| Processing Deliveries | notifications | processing |
| In-app Availability | notifications | in-app |
| SMTP-Accepted Email | notifications | smtp |
| Failed Deliveries | notifications | failed |
| Retryable Deliveries | notifications | retry |
| Suppressed Deliveries | notifications | suppressed |
| Uncertain Outcomes | notifications | uncertain |
| Delivery Attempts | notifications | attempts |
| Channel and Module Distribution | notifications | deliveries |
| Active Rules and Reminders | notificationConfig | rules |
| Processing, Email and Retention | notificationConfig | policy |

## Formula and date semantics

- **Leads**. Lead date defines the cohort. Conversion counts Leads with a recorded conversion in the cohort and divides by the cohort size. A zero denominator returns unavailable. Pipeline is current. Follow-ups come from pending Lead FollowUp records.
- **Deals**. Confirmation time defines confirmed-count and value periods. Commercial value is customer payable in the recorded currency. Sales attribution uses the immutable confirmation snapshot and the recorded Deal confirmation audit. Sales performance filters use current authorized ownership. Categories are separate from Leads and Quotations.
- **Clients**. Acquisition is client creation time. Repeat activity counts scoped clients with multiple confirmed Deals in the period.
- **Quotations**. One current revision per quotation. Quotation approvals reuse current valid submissions, policy coverage, permission scope and independent reviewer eligibility.
- **Projects and Work Logs**. Project and Task states are current. The Work Logs cohort uses work date and excludes superseded approved logs. Recorded hours and approved hours are separate from attendance. Costing uses the selected project's existing calculation, including approved cost snapshots and incomplete costs. Estimate coverage is shown separately.
- **Training**. Batch status is current. Active placements are unique per enrollment and avoid duplicates on batch transfers. Session reporting uses session start, participant attendance uses attendance day, and enrollment fees use enrollment creation. Course fees and fee-based internships are separate from free and stipend-based terms.
- **HR**. Attendance uses authoritative daily records and reconciled sessions. Absence counts come from recorded attendance classifications. Leave is scoped independently. Leave summaries exclude reasons and evidence.
- **Billing and Payments**. Billing uses issued timestamps and immutable financial snapshots. Net invoiced is gross plus debit notes less credit notes. GST is separate. Payment collection uses cleared cheque dates where applicable, and existing financial reports govern allocation, refunds, reversals, aging and cheque holds. Profitability is scoped to the selected project.
- **Support**. Support response time comes from measured public employee response events. Resolution uses recorded elapsed cycle time. A ticket cohort is based on creation and identifies current status within the cohort. Ticket age uses open records and the current clock. Private notes and requester details are excluded.
- **Notifications**. Source records are checked before database aggregation. SMTP acceptance is distinct from in-app availability and uncertain outcomes have their own state. Inbox unread delegates to the existing inbox service. Delivery metrics omit recipient identities, message bodies, links, tokens and failure details.
