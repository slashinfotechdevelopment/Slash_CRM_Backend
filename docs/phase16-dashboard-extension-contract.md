# Phase 16 dashboard extension contract

Phase 16 can call notification-owned queries for the authenticated inbox unread count and permission-scoped delivery metrics. Notification metrics should include processing state, channel, time range and eligible source scope. A dashboard can distinguish in-app availability, SMTP acceptance, retries, permanent failure and uncertain outcome without reading confidential message content or raw contact data.

Reuse the current domain services for financial and business metrics. Billing, Payments, Work Logs, Support and existing catalog and execution reporting remain the authorities for their records. Use notification data for delivery operations and source references. Apply source authorization before joining or aggregating business records and keep explicit denies effective.

Preserve hidden-tab polling behavior, server-supplied refresh bounds and existing module navigation. Provider expansion and Phase 17 production decisions remain deferred.

## Phase 15 development handoff

Phase 15 is deployed and closed in normal development. The 4 December recovery verified both services, restored processing to disabled and preserved the subsequent business changes and existing notification event. Phase 16 is ready for requirements and design. Implementation requires separate authorization. The notification policy, delivery states, source references and existing domain reporting provide the Phase 16 dashboard integration foundation. Apply source-record authorization before aggregating. Keep notification activation, external sending and retention as separate operator decisions. [Phase 15 development closure](./phase15-development-closure.md)
