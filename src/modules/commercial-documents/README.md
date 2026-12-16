# Commercial Documents

Commercial templates and private PDF rendering and storage.

Template, issuance, PDF and Commercial Media services scope and store immutable documents. Content projection produces the public-safe document shape.

## Files and folders

| Responsibility | Files |
| --- | --- |
| Fixed business vocabulary and policies | [`constants/document-permissions.constants.ts`](constants/document-permissions.constants.ts) |
| HTTP request validation and responses | [`controllers/document-templates.controller.ts`](controllers/document-templates.controller.ts) |
| Native transport middleware | [`interceptors/commercial-privacy.interceptor.ts`](interceptors/commercial-privacy.interceptor.ts) |
| Nest module registration, controller order and exports | [`commercial-documents.module.ts`](commercial-documents.module.ts) |
| Route and permission declarations | [`routes/document-templates.routes.ts`](routes/document-templates.routes.ts) |
| Business workflows and authorization | [`services/commercial-media.service.ts`](services/commercial-media.service.ts), [`services/commercial-pdf.service.ts`](services/commercial-pdf.service.ts), [`services/document-templates.service.ts`](services/document-templates.service.ts), [`services/issued-documents.service.ts`](services/issued-documents.service.ts) |
| Reusable validation, projection or computation | [`utils/commercial-pdf-markup.util.ts`](utils/commercial-pdf-markup.util.ts), [`utils/document-projection.util.ts`](utils/document-projection.util.ts), [`utils/document-template-config.util.ts`](utils/document-template-config.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`constants/document-permissions.constants.ts`](constants/document-permissions.constants.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/document-templates` | Authenticated actor and applicable service scope | [`DocumentTemplatesController.list`](controllers/document-templates.controller.ts#L20) |
| GET | `/api/document-templates/choices` | Authenticated actor and applicable service scope | [`DocumentTemplatesController.choices`](controllers/document-templates.controller.ts#L23) |
| POST | `/api/document-templates` | Authenticated actor and applicable service scope | [`DocumentTemplatesController.create`](controllers/document-templates.controller.ts#L26) |
| POST | `/api/document-templates/system-default` | Authenticated actor and applicable service scope | [`DocumentTemplatesController.systemDefault`](controllers/document-templates.controller.ts#L29) |
| POST | `/api/document-templates/preview` | Authenticated actor and applicable service scope | [`DocumentTemplatesController.preview`](controllers/document-templates.controller.ts#L32) |
| POST | `/api/document-templates/:id/:action` | Authenticated actor and applicable service scope | [`DocumentTemplatesController.change`](controllers/document-templates.controller.ts#L44) |

## Imports and exports

**CommercialDocumentsModule** imports `DatabaseModule`, `AuthModule`, `SettingsModule`, `TasksModule` and exports `CommercialPdfService`, `DocumentTemplatesService`, `IssuedDocumentsService`, `CommercialMediaService`.

## Transactions and locking

The caller owns issuance and numbering. Rendering leases coordinate file creation and compensate private storage on failure. Scanner outcomes remain fail closed.

## Tests

- Existing unit suites include [`document-rendering.spec.ts`](document-rendering.spec.ts).
- Relevant guarded suites include [`commercial-browser.e2e-spec.ts`](../../../test/commercial-browser.e2e-spec.ts), [`commercial-document.e2e-spec.ts`](../../../test/commercial-document.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
