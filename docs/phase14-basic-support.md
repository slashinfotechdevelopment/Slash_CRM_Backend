# Phase 14 Basic Support and Ticket Management V1

Support serves internal staff through the authenticated CRM and customers through purpose-specific links. The private candidate adds a Support module and the matching React routes. Normal development stays on the closed Phase 13 release until a separately authorized deployment.

## Ticket operations

Customer tickets require an active Client and can identify an existing active Contact for that Client. Internal tickets identify an employee requester and can optionally reference a Client. Source metadata covers manual entry, phone, email, WhatsApp and web. Issuance allocates a stable TICKET number in the same transaction as ticket creation. The existing document settings screen manages the sequence. The migration creates no numbering policy or number.

Configuration covers categories, one level of subcategories, priorities, lifecycle display labels, link expiry and eligibility to reopen. Records retain their IDs and hierarchical parent after use. Staff assign a department and optionally an eligible employee within it. Ticket scopes and destination access are checked in the API.

Status changes compare the ticket version and serialize on the ticket row. Lifecycle events retain prior assignment, resolution and closure details. A customer link can confirm a resolved ticket or reopen it within the configured window. Employees may reopen outside the window with the distinct override permission. Conversation text is rendered as text in the web app. Messages and their visibility are immutable. Attachments accept verified PDF, PNG and JPEG files up to 5 MiB through the existing private Media and scanner service.

## Customer links and confidentiality

Submission links are scoped to a Client and optional Contact. Tracking links are scoped to one ticket. Opaque link tokens are passed in the frontend URL fragment and the request authorization header. The database stores their hashes. Issued links can expire or be revoked. Public responses contain the ticket’s public display data and public conversation only. The requester name is supplied by the customer. An initial tracking link is returned consistently when an identical submission is retried.

Staff can share links manually or explicitly request email delivery to the saved contact through the existing mail service. Verify the public origin and mail configuration before allowing operational email. ClamAV remains deferred. A disabled or unavailable scanner prevents attachment persistence.

## Integration and reporting

The CRM validates reference visibility separately from ticket access. Customer-specific records must belong to the ticket’s Client. Exact quotations are associated by revision ID with the existing version-history permission. Finance links expose a deliberately limited reference projection. Task attribution is unique and immutable. Task creation uses the existing Task transaction and Task lifecycle. Recorded work uses the existing Work Log access rules and returns elapsed seconds without cost information.

The dashboard uses scoped ticket counts and calculates elapsed first response and resolution times from recorded events. Employee public replies qualify for first response. The internal requester’s own reply does not qualify. Each completed resolution cycle contributes one duration. The ticket register and exports share the same filters and intersect report scope with export scope.

Thirteen new permission definitions use the `support_tickets.*` namespace. Existing `support.*` definitions and grants retain their original meaning. Grant the new permissions separately after approval. Existing dynamic scopes and explicit denies govern each operation, including related records. The protected Super Admin uses the established bypass.

[Acceptance](./phase14-acceptance.md) · [Verification](./phase14-verification.md) · [Future enhancements](./phase14-future-enhancements.md) · [Phase 15 event contract](./phase15-notification-extension-contract.md)
