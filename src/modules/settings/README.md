# Settings

Organization, banking, tax, document preferences, numbering and branding settings.

Separate settings services own protected settings, secrets custody, audit reads and numbering preview. The schema guard gates document settings on the required deployment.

## Files and folders

| Responsibility | Files |
| --- | --- |
| Fixed business vocabulary and policies | [`constants/settings-permissions.constants.ts`](constants/settings-permissions.constants.ts), [`documents/constants/document-permissions.constants.ts`](documents/constants/document-permissions.constants.ts) |
| HTTP request validation and responses | [`documents/controllers/document-settings.controller.ts`](documents/controllers/document-settings.controller.ts), [`controllers/settings-brand.controller.ts`](controllers/settings-brand.controller.ts), [`controllers/settings.controller.ts`](controllers/settings.controller.ts) |
| Nest module registration, controller order and exports | [`settings.module.ts`](settings.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/commercial-tax-context.repository.ts`](repositories/commercial-tax-context.repository.ts) |
| Route and permission declarations | [`documents/routes/document-settings.routes.ts`](documents/routes/document-settings.routes.ts), [`routes/settings-brand.routes.ts`](routes/settings-brand.routes.ts), [`routes/settings.routes.ts`](routes/settings.routes.ts) |
| Business workflows and authorization | [`documents/services/document-numbering.service.ts`](documents/services/document-numbering.service.ts), [`documents/services/document-preferences.service.ts`](documents/services/document-preferences.service.ts), [`documents/services/document-settings-preview.service.ts`](documents/services/document-settings-preview.service.ts), [`services/finance-settings.service.ts`](services/finance-settings.service.ts), [`services/organization-settings.service.ts`](services/organization-settings.service.ts), [`services/settings-audit.service.ts`](services/settings-audit.service.ts), [`services/settings-branding.service.ts`](services/settings-branding.service.ts), [`services/settings-secrets.service.ts`](services/settings-secrets.service.ts), [`services/settings-store.service.ts`](services/settings-store.service.ts), [`services/tax-settings.service.ts`](services/tax-settings.service.ts) |
| Reusable validation, projection or computation | [`utils/settings-input.util.ts`](utils/settings-input.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`constants/settings-permissions.constants.ts`](constants/settings-permissions.constants.ts), [`documents/constants/document-permissions.constants.ts`](documents/constants/document-permissions.constants.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/settings/experience` | Authenticated actor and applicable service scope | [`SettingsController.experience`](controllers/settings.controller.ts#L24) |
| GET | `/api/settings/profile` | Authenticated actor and applicable service scope | [`SettingsController.profile`](controllers/settings.controller.ts#L27) |
| PATCH | `/api/settings/profile` | Authenticated actor and applicable service scope | [`SettingsController.updateProfile`](controllers/settings.controller.ts#L30) |
| GET | `/api/settings/general` | Authenticated actor and applicable service scope | [`SettingsController.general`](controllers/settings.controller.ts#L33) |
| PATCH | `/api/settings/general` | Authenticated actor and applicable service scope | [`SettingsController.updateGeneral`](controllers/settings.controller.ts#L36) |
| GET | `/api/settings/finance` | Authenticated actor and applicable service scope | [`SettingsController.finance`](controllers/settings.controller.ts#L39) |
| PATCH | `/api/settings/finance` | Authenticated actor and applicable service scope | [`SettingsController.financeUpdate`](controllers/settings.controller.ts#L42) |
| GET | `/api/settings/bank-accounts` | Authenticated actor and applicable service scope | [`SettingsController.banks`](controllers/settings.controller.ts#L45) |
| GET | `/api/settings/bank-accounts/:id` | Authenticated actor and applicable service scope | [`SettingsController.bank`](controllers/settings.controller.ts#L50) |
| POST | `/api/settings/bank-accounts` | Authenticated actor and applicable service scope | [`SettingsController.createBank`](controllers/settings.controller.ts#L53) |
| PATCH | `/api/settings/bank-accounts/:id` | Authenticated actor and applicable service scope | [`SettingsController.updateBank`](controllers/settings.controller.ts#L56) |
| GET | `/api/settings/payment-methods` | Authenticated actor and applicable service scope | [`SettingsController.methods`](controllers/settings.controller.ts#L61) |
| GET | `/api/settings/payment-terms` | Authenticated actor and applicable service scope | [`SettingsController.terms`](controllers/settings.controller.ts#L66) |
| POST | `/api/settings/payment-methods` | Authenticated actor and applicable service scope | [`SettingsController.createMethod`](controllers/settings.controller.ts#L71) |
| PATCH | `/api/settings/payment-methods/:id` | Authenticated actor and applicable service scope | [`SettingsController.updateMethod`](controllers/settings.controller.ts#L76) |
| POST | `/api/settings/payment-terms` | Authenticated actor and applicable service scope | [`SettingsController.createTerms`](controllers/settings.controller.ts#L81) |
| PATCH | `/api/settings/payment-terms/:id` | Authenticated actor and applicable service scope | [`SettingsController.updateTerms`](controllers/settings.controller.ts#L86) |
| GET | `/api/settings/tax-codes` | Authenticated actor and applicable service scope | [`SettingsController.codes`](controllers/settings.controller.ts#L91) |
| POST | `/api/settings/tax-codes` | Authenticated actor and applicable service scope | [`SettingsController.createCode`](controllers/settings.controller.ts#L96) |
| GET | `/api/settings/tax-codes/:code/versions` | Authenticated actor and applicable service scope | [`SettingsController.versions`](controllers/settings.controller.ts#L99) |
| POST | `/api/settings/tax-codes/:code/versions` | Authenticated actor and applicable service scope | [`SettingsController.createVersion`](controllers/settings.controller.ts#L105) |
| PATCH | `/api/settings/tax-versions/:versionId` | Authenticated actor and applicable service scope | [`SettingsController.updateVersion`](controllers/settings.controller.ts#L110) |
| POST | `/api/settings/tax-versions/:id/activate` | Authenticated actor and applicable service scope | [`SettingsController.publish`](controllers/settings.controller.ts#L115) |
| POST | `/api/settings/tax-versions/:id/retire` | Authenticated actor and applicable service scope | [`SettingsController.retire`](controllers/settings.controller.ts#L121) |
| POST | `/api/settings/tax-preview` | Authenticated actor and applicable service scope | [`SettingsController.preview`](controllers/settings.controller.ts#L127) |
| GET | `/api/settings/audit` | Authenticated actor and applicable service scope | [`SettingsController.audit`](controllers/settings.controller.ts#L131) |
| GET | `/api/settings/branding/logos` | Authenticated actor and applicable service scope | [`SettingsBrandController.list`](controllers/settings-brand.controller.ts#L28) |
| GET | `/api/settings/branding/logo` | Authenticated actor and applicable service scope | [`SettingsBrandController.logo`](controllers/settings-brand.controller.ts#L33) |
| GET | `/api/settings/experience/logo` | Authenticated actor and applicable service scope | [`SettingsBrandController.shellLogo`](controllers/settings-brand.controller.ts#L41) |
| POST | `/api/settings/branding/logo` | Authenticated actor and applicable service scope | [`SettingsBrandController.upload`](controllers/settings-brand.controller.ts#L49) |
| POST | `/api/settings/branding/logo/:id/promote` | Authenticated actor and applicable service scope | [`SettingsBrandController.promote`](controllers/settings-brand.controller.ts#L54) |
| POST | `/api/settings/branding/logo/:id/rescan` | Authenticated actor and applicable service scope | [`SettingsBrandController.rescan`](controllers/settings-brand.controller.ts#L60) |
| GET | `/api/settings/documents/numbering` | Authenticated actor and applicable service scope | [`DocumentSettingsController.list`](documents/controllers/document-settings.controller.ts#L43) |
| PATCH | `/api/settings/documents/numbering/:type` | Authenticated actor and applicable service scope | [`DocumentSettingsController.saveNumbering`](documents/controllers/document-settings.controller.ts#L46) |
| GET | `/api/settings/documents/preferences/:kind` | Authenticated actor and applicable service scope | [`DocumentSettingsController.preference`](documents/controllers/document-settings.controller.ts#L51) |
| PATCH | `/api/settings/documents/preferences/:kind` | Authenticated actor and applicable service scope | [`DocumentSettingsController.savePreference`](documents/controllers/document-settings.controller.ts#L56) |
| GET | `/api/settings/documents/options` | Authenticated actor and applicable service scope | [`DocumentSettingsController.options`](documents/controllers/document-settings.controller.ts#L61) |
| POST | `/api/settings/documents/preview` | Authenticated actor and applicable service scope | [`DocumentSettingsController.preview`](documents/controllers/document-settings.controller.ts#L64) |

## Imports and exports

**SettingsModule** imports `AuthModule`, `DatabaseModule`, `TasksModule` and exports `DocumentNumberingService`, `SettingsStoreService`, `SettingsSecretsService`.

## Transactions and locking

Preserve the installation and record locks, version checks, DPAPI-backed secrets and immutable official numbering. Preview remains read-only.

## Tests

- Use the isolated integration suites and downstream module tests for this feature.
- Relevant guarded suites include [`document-settings-browser.e2e-spec.ts`](../../../test/document-settings-browser.e2e-spec.ts), [`document-settings.e2e-spec.ts`](../../../test/document-settings.e2e-spec.ts), [`settings-browser.e2e-spec.ts`](../../../test/settings-browser.e2e-spec.ts), [`settings.e2e-spec.ts`](../../../test/settings.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
