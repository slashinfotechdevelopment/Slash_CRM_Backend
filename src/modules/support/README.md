# Support

Support tickets, messages, assignments, evidence and linked task and work records.

Access, lifecycle, conversation, links, storage and settings providers own ticket operations and scoped customer context.

## Files and folders

| Responsibility | Files |
| --- | --- |
| Fixed business vocabulary and policies | [`constants/support-permissions.constants.ts`](constants/support-permissions.constants.ts) |
| HTTP request validation and responses | [`controllers/support.controller.ts`](controllers/support.controller.ts) |
| Validated request contracts | [`dto/support-input.dto.ts`](dto/support-input.dto.ts) |
| Nest module registration, controller order and exports | [`support.module.ts`](support.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/support-events.repository.ts`](repositories/support-events.repository.ts) |
| Route and permission declarations | [`routes/support.routes.ts`](routes/support.routes.ts) |
| Business workflows and authorization | [`services/support-access.service.ts`](services/support-access.service.ts), [`services/support-attachments.service.ts`](services/support-attachments.service.ts), [`services/support-conversation.service.ts`](services/support-conversation.service.ts), [`services/support-links.service.ts`](services/support-links.service.ts), [`services/support-reads.service.ts`](services/support-reads.service.ts), [`services/support-references.service.ts`](services/support-references.service.ts), [`services/support-settings.service.ts`](services/support-settings.service.ts), [`services/support-tickets.service.ts`](services/support-tickets.service.ts), [`services/support-work.service.ts`](services/support-work.service.ts) |
| Reusable validation, projection or computation | [`utils/support-lifecycle.util.ts`](utils/support-lifecycle.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`constants/support-permissions.constants.ts`](constants/support-permissions.constants.ts), [`services/support-access.service.ts`](services/support-access.service.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/support/tickets` | Authenticated actor and applicable service scope | [`SupportController.list`](controllers/support.controller.ts#L33) |
| POST | `/api/support/tickets` | Authenticated actor and applicable service scope | [`SupportController.create`](controllers/support.controller.ts#L36) |
| GET | `/api/support/settings` | Authenticated actor and applicable service scope | [`SupportController.configuration`](controllers/support.controller.ts#L39) |
| PATCH | `/api/support/settings/policy` | Authenticated actor and applicable service scope | [`SupportController.policy`](controllers/support.controller.ts#L42) |
| PATCH | `/api/support/settings/:kind/:key` | Authenticated actor and applicable service scope | [`SupportController.master`](controllers/support.controller.ts#L45) |
| GET | `/api/support/destinations` | Authenticated actor and applicable service scope | [`SupportController.destinations`](controllers/support.controller.ts#L50) |
| GET | `/api/support/clients` | Authenticated actor and applicable service scope | [`SupportController.clients`](controllers/support.controller.ts#L55) |
| GET | `/api/support/dashboard` | Authenticated actor and applicable service scope | [`SupportController.dashboard`](controllers/support.controller.ts#L60) |
| GET | `/api/support/reports` | Authenticated actor and applicable service scope | [`SupportController.reports`](controllers/support.controller.ts#L63) |
| GET | `/api/support/reports/export` | Authenticated actor and applicable service scope | [`SupportController.export`](controllers/support.controller.ts#L66) |
| POST | `/api/support/submission-links` | Authenticated actor and applicable service scope | [`SupportController.issueSubmission`](controllers/support.controller.ts#L69) |
| PATCH | `/api/support/links/:id/revoke` | Authenticated actor and applicable service scope | [`SupportController.revoke`](controllers/support.controller.ts#L72) |
| GET | `/api/support/tickets/:id` | Authenticated actor and applicable service scope | [`SupportController.detail`](controllers/support.controller.ts#L75) |
| PATCH | `/api/support/tickets/:id/assignment` | Authenticated actor and applicable service scope | [`SupportController.assign`](controllers/support.controller.ts#L78) |
| PATCH | `/api/support/tickets/:id/status` | Authenticated actor and applicable service scope | [`SupportController.transition`](controllers/support.controller.ts#L83) |
| GET | `/api/support/tickets/:id/history` | Authenticated actor and applicable service scope | [`SupportController.history`](controllers/support.controller.ts#L88) |
| GET | `/api/support/tickets/:id/messages` | Authenticated actor and applicable service scope | [`SupportController.messages`](controllers/support.controller.ts#L93) |
| POST | `/api/support/tickets/:id/replies` | Authenticated actor and applicable service scope | [`SupportController.reply`](controllers/support.controller.ts#L98) |
| POST | `/api/support/tickets/:id/notes` | Authenticated actor and applicable service scope | [`SupportController.note`](controllers/support.controller.ts#L103) |
| POST | `/api/support/tickets/:id/messages/:messageId/attachments` | Authenticated actor and applicable service scope | [`SupportController.upload`](controllers/support.controller.ts#L108) |
| GET | `/api/support/tickets/:id/attachments/:attachmentId` | Authenticated actor and applicable service scope | [`SupportController.download`](controllers/support.controller.ts#L114) |
| GET | `/api/support/tickets/:id/links` | Authenticated actor and applicable service scope | [`SupportController.trackingLinks`](controllers/support.controller.ts#L119) |
| POST | `/api/support/tickets/:id/links` | Authenticated actor and applicable service scope | [`SupportController.issueTracking`](controllers/support.controller.ts#L122) |
| GET | `/api/support/tickets/:id/references` | Authenticated actor and applicable service scope | [`SupportController.listReferences`](controllers/support.controller.ts#L127) |
| POST | `/api/support/tickets/:id/references` | Authenticated actor and applicable service scope | [`SupportController.addReference`](controllers/support.controller.ts#L130) |
| GET | `/api/support/tickets/:id/work` | Authenticated actor and applicable service scope | [`SupportController.linkedWork`](controllers/support.controller.ts#L135) |
| POST | `/api/support/tickets/:id/tasks/link` | Authenticated actor and applicable service scope | [`SupportController.linkTask`](controllers/support.controller.ts#L138) |
| POST | `/api/support/tickets/:id/tasks` | Authenticated actor and applicable service scope | [`SupportController.createTask`](controllers/support.controller.ts#L143) |
| GET | `/api/public/support/submission` | Public or pre-authentication workflow checks | [`PublicSupportController.submission`](controllers/support.controller.ts#L156) |
| POST | `/api/public/support/submission` | Public or pre-authentication workflow checks | [`PublicSupportController.submit`](controllers/support.controller.ts#L159) |
| GET | `/api/public/support/tracking` | Public or pre-authentication workflow checks | [`PublicSupportController.track`](controllers/support.controller.ts#L165) |
| POST | `/api/public/support/tracking/replies` | Public or pre-authentication workflow checks | [`PublicSupportController.reply`](controllers/support.controller.ts#L170) |
| POST | `/api/public/support/tracking/status` | Public or pre-authentication workflow checks | [`PublicSupportController.status`](controllers/support.controller.ts#L175) |
| POST | `/api/public/support/tracking/messages/:id/attachments` | Public or pre-authentication workflow checks | [`PublicSupportController.upload`](controllers/support.controller.ts#L180) |
| GET | `/api/public/support/tracking/attachments/:id` | Public or pre-authentication workflow checks | [`PublicSupportController.download`](controllers/support.controller.ts#L186) |

## Imports and exports

**SupportModule** imports `AuthModule`, `DatabaseModule`, `ClientModule`, `SettingsModule`, `CommercialDocumentsModule`, `EmailModule`, `LeadsModule`, `DealsModule`, `QuotationModule`, `ProjectAccessModule`, `ProjectsModule`, `BillingModule`, `TasksModule` and exports `SupportReadsService`, `SupportAccessService`, `SupportLinksService`.

## Transactions and locking

Preserve ticket locks, version checks, internal and customer visibility, audit, scanner outcomes and existing write order. This phase used structural movement only.

## Tests

- Use the isolated integration suites and downstream module tests for this feature.
- Relevant guarded suites include [`phase14-support.e2e-spec.ts`](../../../test/phase14-support.e2e-spec.ts), [`phase16-support-parity.e2e-spec.ts`](../../../test/phase16-support-parity.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
