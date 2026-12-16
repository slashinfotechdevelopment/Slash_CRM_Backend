# Phase 15 notification extension contract

Ticket operations append immutable rows to `support_events` in the same transaction as ticket and audit changes. Each row has a stable ID, ticket ID, event kind, actor ID for staff actions, creation timestamp and narrowly scoped metadata. Consumers should deduplicate deliveries using the event ID and delivery destination. Order a ticket timeline by creation timestamp and ID.

The notification integration can consume these event kinds.

| Event | Reference data |
| --- | --- |
| `CREATED` | Ticket ID, ticket type and source |
| `ASSIGNED`, `REASSIGNED` | Ticket ID, prior and current assignment and status |
| `CUSTOMER_REPLIED`, `EMPLOYEE_REPLIED` | Ticket ID and public message ID |
| `RESOLVED` | Ticket ID, status transition and elapsed cycle duration |
| `CLOSED`, `REOPENED` | Ticket ID, status transition and customer confirmation flag where applicable |

Use the event ID as the durable idempotency key and persist consumer progress or delivery receipts in Phase 15. Recheck active recipient authorization, visibility and Client/contact relationship when preparing a delivery. Consumers should select the fields required by their notification template. Event metadata can include internal lifecycle reasons and staff assignment details, so it must stay behind staff authorization. Never forward raw event JSON to customers. Private notes, private attachments, financial information, audit records and bearer tokens stay outside customer notification payloads.

Phase 14 deployed the event foundation to normal development on 3 December 2026. The schema and transactional persistence are ready for the Phase 15 design handoff. Notification scheduling, subscriptions, external delivery retries, automatic dispatch and escalation belong to the later phase. [Phase 14 development closure](./phase14-development-closure.md)
