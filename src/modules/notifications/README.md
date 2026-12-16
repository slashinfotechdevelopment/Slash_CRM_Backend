# Notifications

Inbox and event history, preferences, channels, reminders, leases and retention.

Separate ingest, recipient, policy, history and delivery providers check visible message sources. The worker and leases own delivery coordination.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/notifications.controller.ts`](controllers/notifications.controller.ts) |
| Nest module registration, controller order and exports | [`notifications.module.ts`](notifications.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/notification-events.repository.ts`](repositories/notification-events.repository.ts) |
| Route and permission declarations | [`routes/notifications.routes.ts`](routes/notifications.routes.ts) |
| Business workflows and authorization | [`services/notification-config.service.ts`](services/notification-config.service.ts), [`services/notification-email.service.ts`](services/notification-email.service.ts), [`services/notification-history.service.ts`](services/notification-history.service.ts), [`services/notification-inbox.service.ts`](services/notification-inbox.service.ts), [`services/notification-ingest.service.ts`](services/notification-ingest.service.ts), [`services/notification-leases.service.ts`](services/notification-leases.service.ts), [`services/notification-recipients.service.ts`](services/notification-recipients.service.ts), [`services/notification-record-access.service.ts`](services/notification-record-access.service.ts), [`services/notification-records.service.ts`](services/notification-records.service.ts), [`services/notification-reminder-sources.service.ts`](services/notification-reminder-sources.service.ts), [`services/notification-reminders.service.ts`](services/notification-reminders.service.ts), [`services/notification-retention.service.ts`](services/notification-retention.service.ts), [`services/notification-worker.service.ts`](services/notification-worker.service.ts) |
| Shared type contracts | [`types/notification-envelope.types.ts`](types/notification-envelope.types.ts) |
| Reusable validation, projection or computation | [`utils/notification-config-input.util.ts`](utils/notification-config-input.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`services/notification-record-access.service.ts`](services/notification-record-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/notifications` | Authenticated actor and applicable service scope | [`NotificationsController.list`](controllers/notifications.controller.ts#L18) |
| GET | `/api/notifications/count` | Authenticated actor and applicable service scope | [`NotificationsController.count`](controllers/notifications.controller.ts#L21) |
| PATCH | `/api/notifications/read-all` | Authenticated actor and applicable service scope | [`NotificationsController.readAll`](controllers/notifications.controller.ts#L24) |
| GET | `/api/notifications/preferences` | Authenticated actor and applicable service scope | [`NotificationsController.preferences`](controllers/notifications.controller.ts#L27) |
| PATCH | `/api/notifications/preferences` | Authenticated actor and applicable service scope | [`NotificationsController.preference`](controllers/notifications.controller.ts#L30) |
| GET | `/api/notifications/:id/open` | Authenticated actor and applicable service scope | [`NotificationsController.open`](controllers/notifications.controller.ts#L33) |
| PATCH | `/api/notifications/:id/:action` | Authenticated actor and applicable service scope | [`NotificationsController.state`](controllers/notifications.controller.ts#L36) |
| GET | `/api/notification-admin/overview` | Authenticated actor and applicable service scope | [`NotificationAdminController.overview`](controllers/notifications.controller.ts#L49) |
| GET | `/api/notification-admin/metadata` | Authenticated actor and applicable service scope | [`NotificationAdminController.metadata`](controllers/notifications.controller.ts#L52) |
| GET | `/api/notification-admin/rules` | Authenticated actor and applicable service scope | [`NotificationAdminController.rules`](controllers/notifications.controller.ts#L55) |
| PATCH | `/api/notification-admin/rules/:id` | Authenticated actor and applicable service scope | [`NotificationAdminController.rule`](controllers/notifications.controller.ts#L58) |
| GET | `/api/notification-admin/templates` | Authenticated actor and applicable service scope | [`NotificationAdminController.templates`](controllers/notifications.controller.ts#L61) |
| PATCH | `/api/notification-admin/templates/:id` | Authenticated actor and applicable service scope | [`NotificationAdminController.template`](controllers/notifications.controller.ts#L64) |
| POST | `/api/notification-admin/templates/preview` | Authenticated actor and applicable service scope | [`NotificationAdminController.preview`](controllers/notifications.controller.ts#L67) |
| GET | `/api/notification-admin/reminders` | Authenticated actor and applicable service scope | [`NotificationAdminController.reminders`](controllers/notifications.controller.ts#L70) |
| PATCH | `/api/notification-admin/reminders/:id` | Authenticated actor and applicable service scope | [`NotificationAdminController.reminder`](controllers/notifications.controller.ts#L73) |
| GET | `/api/notification-admin/channels` | Authenticated actor and applicable service scope | [`NotificationAdminController.channels`](controllers/notifications.controller.ts#L76) |
| PATCH | `/api/notification-admin/channels` | Authenticated actor and applicable service scope | [`NotificationAdminController.channel`](controllers/notifications.controller.ts#L79) |
| GET | `/api/notification-admin/retention` | Authenticated actor and applicable service scope | [`NotificationAdminController.retentionPolicy`](controllers/notifications.controller.ts#L82) |
| PATCH | `/api/notification-admin/retention` | Authenticated actor and applicable service scope | [`NotificationAdminController.retentionSettings`](controllers/notifications.controller.ts#L85) |
| GET | `/api/notification-admin/retention/preview` | Authenticated actor and applicable service scope | [`NotificationAdminController.previewCleanup`](controllers/notifications.controller.ts#L88) |
| GET | `/api/notification-admin/history` | Authenticated actor and applicable service scope | [`NotificationAdminController.history`](controllers/notifications.controller.ts#L91) |
| POST | `/api/notification-admin/history/:id/retry` | Authenticated actor and applicable service scope | [`NotificationAdminController.retry`](controllers/notifications.controller.ts#L94) |

## Imports and exports

**NotificationsModule** imports `AuthModule`, `DatabaseModule`, `EmailModule`, `SettingsModule`, `ClientModule`, `LeadsModule`, `DealsModule`, `BillingModule`, `PaymentsModule`, `ProjectAccessModule`, `ProjectsModule`, `QuotationModule`, `SupportModule` and exports `NotificationInboxService`.

## Transactions and locking

Preserve event and delivery idempotency, leases, scoped sources and disabled deployment gates. This phase used structural movement only.

## Tests

- Use the isolated integration suites and downstream module tests for this feature.
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
