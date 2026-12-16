# Phase 16 P3 widget, report and navigation inventory

137 widgets are registered across 9 dashboard sections. 131 have centralized widget-level mappings. 50 centralized reports are registered. Runtime visibility depends on grants, the selected filters, and available data.

| Section | Widgets | Centralized widget mappings |
|---|---:|---:|
| `my-work` | 14 | 11 |
| `management` | 17 | 16 |
| `sales` | 14 | 14 |
| `development` | 16 | 16 |
| `training` | 18 | 18 |
| `hr` | 14 | 14 |
| `finance` | 18 | 18 |
| `support` | 13 | 13 |
| `notifications` | 13 | 11 |

## All 137 widgets

| Widget | Time basis | Centralized report | Contributor coverage |
|---|---|---|---|
| `my-work.attendance` | snapshot | `attendance` | Uses current grants and supported filters. |
| `my-work.my-tasks` | snapshot | `tasks` | Uses current grants and supported filters. |
| `my-work.my-work-logs` | activity | `work-logs` | Uses current grants and supported filters. |
| `my-work.my-leave` | snapshot | `my-leave-records` | Request and balance points select Pending, Upcoming or Balances for the signed-in employee. |
| `my-work.my-projects` | snapshot | `projects` | Uses current grants and supported filters. |
| `my-work.my-leads` | snapshot | `sales` | Uses current grants and supported filters. |
| `my-work.my-deals` | snapshot | `deals` | Uses current grants and supported filters. |
| `my-work.my-training` | snapshot | `my-training-records` | Assigned batches and scheduled sessions use their own point cohorts. |
| `my-work.my-support-tickets` | snapshot | `support` | Uses current grants and supported filters. |
| `my-work.my-approvals` | snapshot | `eligible-approvals` | Uses current grants and supported filters. |
| `my-work.my-notifications` | snapshot | Source workflow or point links | Opens the recipient-authorized personal inbox. |
| `my-work.upcoming-activities` | snapshot | Source workflow or point links | Each displayed record opens its source workflow. |
| `my-work.quick-actions` | snapshot | Source workflow or point links | Authorized commands and workflow links. There is no underlying record set. |
| `my-work.my-performance` | activity | `personal-performance` | Uses current grants and supported filters. |
| `management.business-overview` | activity | `deals` | Uses current grants and supported filters. |
| `management.sales` | activity | `sales` | Uses current grants and supported filters. |
| `management.clients` | activity | `clients` | Uses current grants and supported filters. |
| `management.quotations` | snapshot | `quotations` | Uses current grants and supported filters. |
| `management.projects` | snapshot | `projects` | Uses current grants and supported filters. |
| `management.tasks` | snapshot | `tasks` | Uses current grants and supported filters. |
| `management.work-logs` | activity | `work-logs` | Uses current grants and supported filters. |
| `management.courses` | snapshot | `courses` | Uses current grants and supported filters. |
| `management.internships` | snapshot | `internships` | Uses current grants and supported filters. |
| `management.employees` | snapshot | `employees` | Uses current grants and supported filters. |
| `management.attendance` | activity | `attendance` | Uses current grants and supported filters. |
| `management.leave` | activity | `leave` | Uses current grants and supported filters. |
| `management.billing` | activity | `billing` | Uses current grants and supported filters. |
| `management.payments` | activity | `payments` | Uses current grants and supported filters. |
| `management.support` | activity | `support` | Uses current grants and supported filters. |
| `management.notifications` | activity | `notifications` | Uses current grants and supported filters. |
| `management.management-attention-and-approvals` | snapshot | Source workflow or point links | Queue points open Eligible Approvals. Exception points open Management Operational Exceptions. |
| `sales.lead-overview` | activity | `sales` | Uses current grants and supported filters. |
| `sales.lead-sources` | activity | `sales` | Uses current grants and supported filters. |
| `sales.lead-conversion` | activity | `sales` | Uses current grants and supported filters. |
| `sales.follow-ups` | snapshot | `sales-followups` | Uses current grants and supported filters. |
| `sales.sales-pipeline` | snapshot | `sales` | Uses current grants and supported filters. |
| `sales.deal-overview` | snapshot | `deals` | Uses current grants and supported filters. |
| `sales.deal-value` | activity | `deals` | Uses current grants and supported filters. |
| `sales.quotation-overview` | snapshot | `quotations` | Uses current grants and supported filters. |
| `sales.client-acquisition-and-repeat-business` | activity | `clients` | Uses current grants and supported filters. |
| `sales.employee-sales-performance` | activity | `deals` | Uses current grants and supported filters. |
| `sales.department-performance` | activity | `deals` | Historical Deals use the widget link. Current Lead and Quotation points use separate cohorts. |
| `sales.service-performance` | activity | `deals` | Uses current grants and supported filters. |
| `sales.lost-opportunities` | activity | `sales-outcomes` | Uses current grants and supported filters. |
| `sales.sales-trends` | activity | `deals` | Uses current grants and supported filters. |
| `development.project-overview` | snapshot | `projects` | Uses current grants and supported filters. |
| `development.project-progress` | snapshot | `project-records` | Uses current grants and supported filters. |
| `development.project-deadlines` | snapshot | `projects` | Uses current grants and supported filters. |
| `development.milestones` | snapshot | `project-records` | Uses current grants and supported filters. |
| `development.deliverables` | snapshot | `project-records` | Uses current grants and supported filters. |
| `development.tasks` | snapshot | `tasks` | Uses current grants and supported filters. |
| `development.employee-workload` | snapshot | `tasks` | Uses current grants and supported filters. |
| `development.work-log-analytics` | activity | `work-logs` | Uses current grants and supported filters. |
| `development.estimated-vs-actual-hours` | snapshot | `project-hours` | Project estimates and correction-aware Work Log totals are displayed together. |
| `development.project-costing` | snapshot | `project-costs` | Uses current grants and supported filters. |
| `development.project-profitability` | snapshot | `project-profitability` | Uses current grants and supported filters. |
| `development.change-orders` | snapshot | `project-records` | Uses current grants and supported filters. |
| `development.project-financial-status` | activity | `billing` | Uses current grants and supported filters. |
| `development.approval-queue` | snapshot | `eligible-approvals` | Uses current grants and supported filters. |
| `development.team-performance` | activity | `work-logs` | Uses current grants and supported filters. |
| `development.project-risk-indicators` | snapshot | `project-risks` | Each risk point opens the scoped records for its risk type. |
| `training.training-overview` | snapshot | `training-batches` | Batch portfolio widget link. Linked Tasks and Work Logs use the applicable point cohort. |
| `training.course-performance` | snapshot | `courses` | Uses current grants and supported filters. |
| `training.internship-performance` | snapshot | `internships` | Uses current grants and supported filters. |
| `training.batch-overview` | snapshot | `training-batches` | Uses current grants and supported filters. |
| `training.enrollment-analytics` | snapshot | `training-batches` | Uses current grants and supported filters. |
| `training.batch-capacity` | snapshot | `training-batches` | Uses current grants and supported filters. |
| `training.session-overview` | activity | `training-activity` | Uses current grants and supported filters. |
| `training.participant-attendance` | activity | `training-activity` | Uses current grants and supported filters. |
| `training.syllabus-progress` | snapshot | `training-activity` | Uses current grants and supported filters. |
| `training.participant-activities` | snapshot | `training-activity` | Uses current grants and supported filters. |
| `training.trainer-performance` | snapshot | `training-staff` | Uses current grants and supported filters. |
| `training.mentor-performance` | snapshot | `training-staff` | Uses current grants and supported filters. |
| `training.completion-eligibility` | snapshot | `training-eligibility` | Uses current grants and supported filters. |
| `training.course-financials` | activity | `training-course-fees` | Uses current grants and supported filters. |
| `training.internship-financials` | activity | `training-internship-fees` | Uses current grants and supported filters. |
| `training.stipend-overview` | snapshot | `training-stipends` | Uses current grants and supported filters. |
| `training.upcoming-training-activities` | snapshot | `training-activity` | Uses current grants and supported filters. |
| `training.training-trends` | activity | `training-batches` | Uses current grants and supported filters. |
| `hr.employee-status` | snapshot | `employees` | Uses current grants and supported filters. |
| `hr.department-and-role-distribution` | snapshot | `employees` | Uses current grants and supported filters. |
| `hr.employee-availability` | snapshot | `workforce-roster` | Uses current grants and supported filters. |
| `hr.today-s-attendance` | snapshot | `attendance` | Uses current grants and supported filters. |
| `hr.present-absent-and-late` | snapshot | `attendance` | Uses current grants and supported filters. |
| `hr.missing-checkouts` | snapshot | `attendance` | Uses current grants and supported filters. |
| `hr.attendance-trends` | activity | `attendance` | Uses current grants and supported filters. |
| `hr.recorded-working-hours` | activity | `attendance` | Uses current grants and supported filters. |
| `hr.attendance-corrections` | snapshot | `attendance-corrections` | Uses current grants and supported filters. |
| `hr.leave-balances` | snapshot | `leave-balances` | Uses current grants and supported filters. |
| `hr.currently-on-leave` | snapshot | `leave` | Uses current grants and supported filters. |
| `hr.upcoming-approved-leave` | snapshot | `leave` | Uses current grants and supported filters. |
| `hr.eligible-leave-approvals` | snapshot | `eligible-approvals` | Uses current grants and supported filters. |
| `hr.department-workforce` | snapshot | `employees` | Uses current grants and supported filters. |
| `finance.issued-invoices-and-net-invoiced` | activity | `billing` | Uses current grants and supported filters. |
| `finance.billing-status-and-approvals` | snapshot | `billing` | Uses current grants and supported filters. |
| `finance.gst-breakdown` | activity | `billing` | Uses current grants and supported filters. |
| `finance.verified-and-approved-collections` | activity | `payments` | Uses current grants and supported filters. |
| `finance.payment-methods` | activity | `payments` | Uses current grants and supported filters. |
| `finance.advances-and-unapplied-amounts` | activity | `payment-advances` | Uses current grants and supported filters. |
| `finance.outstanding-balances` | snapshot | `payment-aging` | Uses current grants and supported filters. |
| `finance.aging-buckets` | snapshot | `payment-aging` | Uses current grants and supported filters. |
| `finance.overdue-invoices` | snapshot | `payment-overdue` | Uses current grants and supported filters. |
| `finance.pending-payment-verification-and-approval` | snapshot | `payment-pending` | Uses current grants and supported filters. |
| `finance.refunds-and-reversals` | activity | `payment-adjustments` | Uses current grants and supported filters. |
| `finance.credit-and-debit-notes` | activity | `billing` | Uses current grants and supported filters. |
| `finance.cheque-status-and-holds` | snapshot | `payment-cheques` | Uses current grants and supported filters. |
| `finance.client-statements-and-balances` | activity | `payment-statements` | Uses current grants and supported filters. |
| `finance.stipend-obligations-and-payments` | snapshot | `training-stipends` | Uses current grants and supported filters. |
| `finance.service-wise-financial-performance` | activity | `billing` | Uses current grants and supported filters. |
| `finance.recorded-project-costs-and-profitability` | snapshot | `project-profitability` | Uses current grants and supported filters. |
| `finance.financial-trends` | activity | `billing` | Uses current grants and supported filters. |
| `support.ticket-volume` | activity | `support` | Uses current grants and supported filters. |
| `support.open-and-waiting-tickets` | activity | `support` | Uses current grants and supported filters. |
| `support.resolved-closed-reopened-and-cancelled` | activity | `support` | Uses current grants and supported filters. |
| `support.category-and-priority-distribution` | activity | `support` | Uses current grants and supported filters. |
| `support.department-and-employee-workload` | activity | `support` | Uses current grants and supported filters. |
| `support.unassigned-tickets` | activity | `support` | Uses current grants and supported filters. |
| `support.ticket-age` | snapshot | `support-age` | Open ticket snapshot with a point for each age bucket. |
| `support.first-public-employee-response` | activity | `support` | Uses current grants and supported filters. |
| `support.resolution-elapsed-time` | activity | `support` | Uses current grants and supported filters. |
| `support.reopen-statistics` | activity | `support` | Uses current grants and supported filters. |
| `support.client-ticket-statistics` | activity | `support` | Uses current grants and supported filters. |
| `support.linked-tasks-and-work-logs` | activity | `support-work` | Separate linked task, recorded work and approved work cohorts. |
| `support.support-trends` | activity | `support` | Uses current grants and supported filters. |
| `notifications.recorded-events` | activity | `notifications` | Uses current grants and supported filters. |
| `notifications.pending-and-scheduled-deliveries` | activity | `notifications` | Uses current grants and supported filters. |
| `notifications.processing-deliveries` | activity | `notifications` | Uses current grants and supported filters. |
| `notifications.in-app-availability` | activity | `notifications` | Uses current grants and supported filters. |
| `notifications.smtp-accepted-email` | activity | `notifications` | Uses current grants and supported filters. |
| `notifications.failed-deliveries` | activity | `notifications` | Uses current grants and supported filters. |
| `notifications.retryable-deliveries` | activity | `notifications` | Uses current grants and supported filters. |
| `notifications.suppressed-deliveries` | activity | `notifications` | Uses current grants and supported filters. |
| `notifications.uncertain-outcomes` | activity | `notifications` | Uses current grants and supported filters. |
| `notifications.delivery-attempts` | activity | `notifications` | Uses current grants and supported filters. |
| `notifications.channel-and-module-distribution` | activity | `notifications` | Uses current grants and supported filters. |
| `notifications.active-rules-and-reminders` | snapshot | Source workflow or point links | Notification administration opens existing rule and reminder configuration. |
| `notifications.processing-email-and-retention` | snapshot | Source workflow or point links | Notification administration opens effective policy and runtime settings. |

## Report catalog

| Report key | Label |
|---|---|
| `sales` | Sales · Leads |
| `deals` | Sales · Deals |
| `clients` | Clients |
| `quotations` | Quotations |
| `projects` | Projects |
| `tasks` | Tasks |
| `work-logs` | Work Logs |
| `courses` | Courses |
| `internships` | Internships |
| `employees` | Employees |
| `attendance` | Attendance |
| `leave` | Leave |
| `billing` | Billing |
| `payments` | Payments |
| `support` | Support |
| `notifications` | Notifications |
| `support-age` | Open Ticket Age |
| `support-work` | Linked Support Work |
| `project-risks` | Project Risk Records |
| `project-hours` | Project Estimates and Actual Hours |
| `payment-aging` | Outstanding and Aging |
| `payment-overdue` | Overdue Invoices |
| `payment-pending` | Pending Payment Records |
| `payment-cheques` | Cheque Status and Holds |
| `payment-advances` | Advances and Unapplied Credits |
| `payment-statements` | Client Statements and Portfolio Balances |
| `payment-adjustments` | Refunds and Reversals |
| `my-leave-records` | My Leave Requests and Balances |
| `my-training-records` | My Assigned Training Records |
| `personal-performance` | My Performance Records |
| `attendance-corrections` | Attendance Corrections |
| `workforce-roster` | Workforce Availability |
| `leave-balances` | Leave Balances |
| `project-records` | Project Progress and Related Records |
| `project-costs` | Recorded Project Costs |
| `project-profitability` | Recorded Project Profitability |
| `sales-staff-leads` | Sales Staff Lead Cohort |
| `sales-staff-quotes` | Sales Staff Quotation Cohort |
| `sales-followups` | Pending Lead Follow-ups |
| `sales-outcomes` | Lost Leads and Deal Cancellations |
| `management-exceptions` | Management Operational Exceptions |
| `eligible-approvals` | Eligible Approvals |
| `training-work` | Training Tasks and Work Logs |
| `training-batches` | Training Batch Portfolio |
| `training-eligibility` | Training Completion Eligibility |
| `training-staff` | Trainer and Mentor Records |
| `training-activity` | Training Activity |
| `training-course-fees` | Course Contractual Fees |
| `training-internship-fees` | Internship Contractual Fees |
| `training-stipends` | Stipends and Disbursements |

An isolated navigation test opens every emitted widget link and samples emitted point links on all nine sections. Live availability and exact contributor parity depend on data and are reported separately from this configuration inventory.
