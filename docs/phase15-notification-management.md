# Phase 15 centralized notification management V1

Phase 15 records supported business events, resolves eligible recipients and processes delivery asynchronously. The deployment migration appends the notification schema and ten permission definitions. Rules, templates, grants, worker activation, external sending and cleanup require separate operator decisions.

## Event ownership

Transactional MySQL triggers capture bounded status and reference fields for lifecycle events. An operation rollback also rolls back its notification event. Support remains the sole writer of Support business events. Notifications consume the existing event IDs with a Support namespace. Reminder events use a stable hash of rule, version, occurrence, source and due time. Delivery deduplication binds the event, recipient kind, recipient and channel.

## Rules and recipient access

The precedence is processing and channel policy, current authorization and eligibility, an active matching rule, mandatory classification, optional employee preference, and channel availability. Mandatory rules take precedence when multiple rules target the same recipient and channel. Configuration changes have optimistic version checks and transactional audit. Recipient scope and record access are also checked when a delivery is prepared and when an inbox record or history item is accessed.

The engine uses the application mail transporter. OTP and direct quotation, invoice and payment receipt sends continue through their owning services. A customer Support notification uses an eligible linked contact and the existing secure tracking-link policy. Training participant mail carries a generic event notice. The administrative API and history omit rendered delivery content, raw link tokens and transport credentials.

## Inbox and delivery history

Authenticated employees with the inbox permission can see unread counts, filter records, mark them read or unread and archive or restore them. Record links recheck current access. The header queries the authenticated count endpoint at the server-supplied cadence while the tab is visible and cancels polling when the session ends. SMTP acceptance records handoff to the mail provider.

## Deferred scope

WhatsApp, SMS and FCM use a provider-neutral extension point. Live integrations, Flutter, web push, WebSockets, marketing, visual automation, scripting, generated AI content and additional queue infrastructure are deferred. Advanced Support, live payments, automatic approvals and financial actions, multi-branch and multi-tenant architecture, Phase 16 dashboard implementation and Phase 17 deployment are deferred.
