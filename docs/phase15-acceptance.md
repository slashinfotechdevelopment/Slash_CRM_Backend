# Phase 15 confirmed acceptance matrix

Implementation and evidence are tracked separately. See the verification record for final test results.

| # | Confirmed requirement | Implementation | Evidence |
| --- | --- | --- | --- |
| 1 | In-app and email notifications. | Persisted inbox and shared SMTP adapter | Isolated API and browser suites |
| 2 | Event coverage across all relevant existing CRM modules. | Transactional triggers, Support event consumption and reminder scans | Event matrix and migration rehearsal. Runtime evidence varies by event. |
| 3 | Administrator-configurable notification rules. | Scoped, audited and versioned rule editor and API | Admin browser workflow and overlap test |
| 4 | Dynamic recipients and specific users. | Source projection and dynamic authorization independent of rule definitions | Owner and specific-user coverage in isolated suites. Other strategies require focused runtime evidence. |
| 5 | Configurable templates with preview. | Plain-text allowlisted variables and immutable revisions | Preview, rejection and configured template tests |
| 6 | Configurable before-due and overdue reminders. | Per-event due sources, organization timezone and capped occurrences | Before-due browser workflow and overdue recurrence, concurrent scan and reschedule API tests. Other reminder sources require runtime evidence. |
| 7 | Optional employee preferences and mandatory notifications. | Preference controls and mandatory precedence inside authorization | Isolated API and employee browser workflow |
| 8 | Customer email with secure authorized links. | Existing Support link policy and scoped linked contacts | Isolated Support contact, secure link, retry, redaction and revocation tests |
| 9 | Automatic limited retry and authorized manual retry. | Leases, backoff, retry cap, uncertain state and audited retry | Queue recovery, uncertain acceptance, transient backoff and browser retry tests |
| 10 | Lightweight polling for notification refresh. | Visible, authenticated count request and cancelable timer | Authenticated browser badge, polling cadence and logout tests |
| 11 | Read/unread, archive and delivery history. | Scoped inbox and redacted administrator history | Isolated API and authenticated browser workflows |
| 12 | WhatsApp, SMS and FCM adapter foundation only. | Provider-neutral interface | Source inspection |
| 13 | Configurable retention with safe cleanup. | Preview, bounded redaction and persistent deduplication | Isolated retention test and browser preview |
| 14 | Explicit operator activation with external sending disabled initially. | Environment and database policy gates | Migration defaults, isolated API and channel-control browser workflow |

## Targeted Antigravity QA correction

Requirement 4 now checks the Leave approval grant and its data scope separately from the Leave request read grant. The cross-department probe asserts that there is no unauthorized delivery row. Initial planning and delayed delivery both use this check. The requester and manager strategies continue to apply their own existing visibility rules.

Requirement 11 uses the personal Leave workspace for requesters and the existing guarded approvals queue for eligible approvers with role access to that page. The record action is hidden when no authorized destination exists. Leave remains readable in the inbox when the recipient independently qualifies for the notification and its record visibility.
