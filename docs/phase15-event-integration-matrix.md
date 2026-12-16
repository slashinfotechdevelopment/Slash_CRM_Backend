# Phase 15 event integration matrix

Specific eligible employees and role-based recipients can be selected in rules. Every employee recipient must pass the inbox permission and the source record scope. Availability of an email channel remains subject to policy, safe recipient checks and the owning module’s direct-email rules. A source inspection records the mapped operation and predicate. Counts refer to the event kind across both isolated databases. Shared event IDs can appear on multiple operation rows. Runtime evidence is tracked separately in the verification record.

| Event ID | Source operation | Recipient strategies | Channels | Evidence scope |
| --- | --- | --- | --- | --- |
| `leads.created` | Lead creation, import and inquiry (leads INSERT) | Owner, assignee, manager, department | In-app and eligible email | 7 observed across isolated suites; focused assertion |
| `leads.assigned` | Initial Lead assignment (leads INSERT) | Owner, assignee, manager, department | In-app and eligible email | 1 observed across isolated suites; focused assertion |
| `leads.assigned` | Lead assignment (leads UPDATE) | Owner, assignee, manager, department | In-app and eligible email | 1 observed across isolated suites; focused assertion |
| `leads.reassigned` | Lead reassignment (leads UPDATE) | Owner, assignee, manager, department | In-app and eligible email | 1 observed across isolated suites; focused assertion |
| `deals.confirmed` | Deal lifecycle (deals UPDATE) | Owner, assignee, manager, department | In-app and eligible email | 4 observed across isolated suites; focused assertion |
| `deals.completed` | Deal lifecycle (deals UPDATE) | Owner, assignee, manager, department | In-app and eligible email | 1 observed across isolated suites; focused assertion |
| `deals.cancelled` | Deal lifecycle (deals UPDATE) | Owner, assignee, manager, department | In-app and eligible email | 1 observed across isolated suites; focused assertion |
| `clients.assigned` | Client assignment transaction | Owner, assignment, manager, department | In-app and eligible email | 1 observed across isolated suites; focused assertion |
| `clients.reassigned` | Client manager replacement transaction | Owner, assignment, manager, department | In-app and eligible email | 1 observed across isolated suites; focused assertion |
| `tasks.assigned` | Task creation and assignment (tasks INSERT) | Creator, assignee, manager, department | In-app and eligible email | 24 observed across isolated suites; focused assertion |
| `tasks.assigned` | Task reassignment (tasks UPDATE) | Creator, assignee, manager, department | In-app and eligible email | 24 observed across isolated suites; focused assertion |
| `tasks.completed` | Task completion (tasks UPDATE) | Creator, assignee, manager, department | In-app and eligible email | 1 observed across isolated suites |
| `work_logs.submitted` | Work Log review workflow (work_logs UPDATE) | Employee, reporting manager, department | In-app and eligible email | 3 observed across isolated suites |
| `work_logs.approved` | Work Log review workflow (work_logs UPDATE) | Employee, reporting manager, department | In-app and eligible email | 3 observed across isolated suites |
| `work_logs.rejected` | Work Log review workflow (work_logs UPDATE) | Employee, reporting manager, department | In-app and eligible email | Source inspection and successful trigger installation |
| `work_logs.correction_requested` | Work Log correction request (work_logs INSERT) | Employee, reporting manager, department | In-app and eligible email | Source inspection and successful trigger installation |
| `attendance.correction_status` | Attendance correction review (attendance_correction_requests UPDATE) | Employee, reporting manager | In-app and eligible email | Source inspection and successful trigger installation |
| `leave.requested` | Leave request (leave_requests INSERT) | Employee, reporting manager, approver | In-app and eligible email | Source inspection and successful trigger installation |
| `leave.approved` | Leave review and cancellation lifecycle (leave_requests UPDATE) | Employee, reporting manager, approver | In-app and eligible email | Source inspection and successful trigger installation |
| `leave.rejected` | Leave review and cancellation lifecycle (leave_requests UPDATE) | Employee, reporting manager, approver | In-app and eligible email | Source inspection and successful trigger installation |
| `leave.cancelled` | Leave review and cancellation lifecycle (leave_requests UPDATE) | Employee, reporting manager, approver | In-app and eligible email | Source inspection and successful trigger installation |
| `projects.assigned` | Initial Project ownership (projects INSERT) | Creator, project manager, responsible employee, members | In-app and eligible email | 22 observed across isolated suites |
| `projects.assigned` | Project ownership changes (projects UPDATE) | Creator, project manager, responsible employee, members | In-app and eligible email | 22 observed across isolated suites |
| `projects.status_changed` | Project lifecycle (projects UPDATE) | Creator, project manager, responsible employee, members | In-app and eligible email | 14 observed across isolated suites |
| `projects.assigned` | Project member assignment (project_members INSERT) | Creator, project manager, responsible employee, members | In-app and eligible email | 22 observed across isolated suites |
| `training.enrolled` | Course or Internship placement (training_placements INSERT) | Enrollment participant, trainer, mentor | In-app and eligible email | 8 observed across isolated suites |
| `training.completed` | Course or Internship completion (training_enrollments UPDATE) | Enrollment participant, trainer, mentor | In-app and eligible email | 1 observed across isolated suites |
| `quotations.approval_required` | Quotation approval lifecycle (quotation_revisions UPDATE) | Creator, assignee, independent approver | In-app and eligible email | 11 observed across isolated suites |
| `quotations.approved` | Quotation approval lifecycle (quotation_revisions UPDATE) | Creator, assignee, independent approver | In-app and eligible email | 9 observed across isolated suites |
| `quotations.rejected` | Quotation approval lifecycle (quotation_revisions UPDATE) | Creator, assignee, independent approver | In-app and eligible email | 2 observed across isolated suites |
| `quotations.accepted` | Quotation acceptance (quotation_acceptances INSERT) | Creator, assignee, independent approver | In-app and eligible email | 11 observed across isolated suites |
| `agreements.registered` | Immutable Billing agreement registration (billing_agreements INSERT) | Creator, department | In-app and eligible email | 6 observed across isolated suites |
| `billing.approval_required` | Billing submission for approval (billing_invoices UPDATE) | Creator, department, independent approver | In-app and eligible email | 7 observed across isolated suites |
| `billing.invoice_issued` | Billing issuance (billing_invoices UPDATE) | Creator, department, independent approver | In-app and eligible email | 7 observed across isolated suites |
| `payments.verification_required` | Payment submission for verification (payment_records UPDATE) | Creator, department, independent verifier or approver | In-app and eligible email | 4 observed across isolated suites |
| `payments.approved` | Payment approval (payment_records UPDATE) | Creator, department, independent verifier or approver | In-app and eligible email | 4 observed across isolated suites |
| `payments.receipt_generated` | Payment receipt generation (payment_receipts INSERT) | Creator, department, independent verifier or approver | In-app and eligible email | 4 observed across isolated suites |
| `payments.cheque_bounced` | Cheque return workflow (payment_records UPDATE) | Creator, department, independent verifier or approver | In-app and eligible email | 1 observed across isolated suites |
| `payments.refund_status` | Refund request (payment_refunds INSERT) | Creator, department, independent verifier or approver | In-app and eligible email | 3 observed across isolated suites |
| `payments.refund_status` | Refund lifecycle (payment_refunds UPDATE) | Creator, department, independent verifier or approver | In-app and eligible email | 3 observed across isolated suites |
| `leads.followup_due` | Lead follow-up schedule scan | Owner, assignee, manager, department | In-app and eligible email | Source inspection; runtime verification pending |
| `tasks.due` | Task due or overdue schedule scan | Creator, assignee, manager, department | In-app and eligible email | 4 observed across isolated suites; focused assertion |
| `projects.milestone_due` | Project milestone due schedule scan | Creator, project manager, responsible employee, members | In-app and eligible email | Source inspection; runtime verification pending |
| `attendance.missing_checkout` | Missing checkout schedule scan | Employee, reporting manager | In-app and eligible email | Source inspection; runtime verification pending |
| `training.upcoming_session` | Course or Internship upcoming session schedule scan | Enrollment participant, trainer, mentor | In-app and eligible email | Source inspection; runtime verification pending |
| `quotations.expiry` | Quotation expiry schedule scan | Creator, assignee, independent approver | In-app and eligible email | Source inspection; runtime verification pending |
| `billing.payment_due` | Invoice payment due or overdue schedule scan | Creator, department, independent approver | In-app and eligible email | Source inspection; runtime verification pending |
| `quotations.approval_reminder` | Pending quotation approval schedule scan | Creator, assignee, independent approver | In-app and eligible email | Source inspection; runtime verification pending |
| `billing.approval_reminder` | Pending invoice approval schedule scan | Creator, department, independent approver | In-app and eligible email | Source inspection; runtime verification pending |
| `payments.approval_reminder` | Pending payment approval or verification schedule scan | Creator, department, independent verifier or approver | In-app and eligible email | Source inspection; runtime verification pending |
| `support.created` | Deployed Support event CREATED | Requester, creator, assigned employee, linked customer contact | In-app and eligible email | 8 observed across isolated suites; focused assertion |
| `support.assigned` | Deployed Support event ASSIGNED | Requester, creator, assigned employee, linked customer contact | In-app and eligible email | 1 observed across isolated suites |
| `support.reassigned` | Deployed Support event REASSIGNED | Requester, creator, assigned employee, linked customer contact | In-app and eligible email | 1 observed across isolated suites |
| `support.customer_replied` | Deployed Support event CUSTOMER_REPLIED | Requester, creator, assigned employee, linked customer contact | In-app and eligible email | 1 observed across isolated suites |
| `support.public_reply` | Deployed Support event EMPLOYEE_REPLIED | Requester, creator, assigned employee, linked customer contact | In-app and eligible email | 2 observed across isolated suites; focused assertion |
| `support.resolved` | Deployed Support event RESOLVED | Requester, creator, assigned employee, linked customer contact | In-app and eligible email | 2 observed across isolated suites |
| `support.closed` | Deployed Support event CLOSED | Requester, creator, assigned employee, linked customer contact | In-app and eligible email | 2 observed across isolated suites |
| `support.reopened` | Deployed Support event REOPENED | Requester, creator, assigned employee, linked customer contact | In-app and eligible email | 2 observed across isolated suites |

The localized Task and invoice reminder IDs serve both before-due and overdue schedules. Courses and Internships share the training enrollment, completion and scheduled-session records.

Commercial agreement registration is captured when an immutable Billing agreement is created. Standalone agreement approval and expiry remain unsupported pending a source lifecycle with an approval or expiry value. Signature or document-issue actions elsewhere do not imply that a commercial agreement entered an approval state.

## Targeted Leave QA evidence

The Leave probe uses real apply, approve, reject and cancel requests. Approval-recipient evidence covers same-department and ALL grants, other-department exclusion even with ALL read access, explicit DENY, inactive users, OWN and self-approval restrictions, and the current level-one reviewer for ASSIGNED scope. Delayed deliveries recheck the active grant, requester department, reviewer assignment and pending state. REQUESTER and MANAGER retain their separate visibility rules and the same event still deduplicates the recipient and channel.

The corrected reproduction asserts that the unauthorized cross-department recipient has zero planned or available deliveries. The existing Leave review endpoint retains its permission and lifecycle behavior.
