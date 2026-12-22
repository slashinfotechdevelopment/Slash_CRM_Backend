# Deals

Scoped deal reads, status, commercial records and accepted-quote conversion.

Dedicated access, audit, commercial, conversion and read providers preserve existing data ownership and status rules.

## Files and folders

| Responsibility | Files |
| --- | --- |
| Fixed business vocabulary and policies | [`constants/deal-permissions.constants.ts`](constants/deal-permissions.constants.ts), [`constants/deal-lifecycle.constants.ts`](constants/deal-lifecycle.constants.ts) |
| HTTP request validation and responses | [`controllers/deals.controller.ts`](controllers/deals.controller.ts), [`controllers/lead-business-conversion.controller.ts`](controllers/lead-business-conversion.controller.ts) |
| Validated request contracts | [`dto/deal.dto.ts`](dto/deal.dto.ts) |
| Nest module registration, controller order and exports | [`deals.module.ts`](deals.module.ts) |
| Route and permission declarations | [`routes/deals.routes.ts`](routes/deals.routes.ts), [`routes/lead-business-conversion.routes.ts`](routes/lead-business-conversion.routes.ts) |
| Business workflows and authorization | [`services/deal-access.service.ts`](services/deal-access.service.ts), [`services/deal-audit.service.ts`](services/deal-audit.service.ts), [`services/deal-commercial.service.ts`](services/deal-commercial.service.ts), [`services/deal-conversion.service.ts`](services/deal-conversion.service.ts), [`services/deal-reads.service.ts`](services/deal-reads.service.ts), [`services/deal.service.ts`](services/deal.service.ts) |
| Reusable validation, projection or computation | [`utils/deal-pricing.util.ts`](utils/deal-pricing.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

Feature access and permission sources include [`services/deal-access.service.ts`](services/deal-access.service.ts), [`constants/deal-permissions.constants.ts`](constants/deal-permissions.constants.ts).

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/deals` | `deals.view` | [`DealsController.list`](controllers/deals.controller.ts#L24) |
| GET | `/api/deals/archived` | `deals.view`, `deals.view_archived` | [`DealsController.archived`](controllers/deals.controller.ts#L27) |
| GET | `/api/deals/lookups/departments` | Authenticated actor and applicable service scope | [`DealsController.departments`](controllers/deals.controller.ts#L30) |
| GET | `/api/deals/lookups/employees` | `deals.assign` | [`DealsController.employees`](controllers/deals.controller.ts#L35) |
| POST | `/api/deals` | `deals.create` | [`DealsController.create`](controllers/deals.controller.ts#L40) |
| POST | `/api/deals/preview` | `deals.create` | [`DealsController.preview`](controllers/deals.controller.ts#L43) |
| GET | `/api/deals/:id` | `deals.view` | [`DealsController.detail`](controllers/deals.controller.ts#L46) |
| PATCH | `/api/deals/:id` | `deals.update` | [`DealsController.update`](controllers/deals.controller.ts#L51) |
| PATCH | `/api/deals/:id/assignment` | `deals.assign` | [`DealsController.assign`](controllers/deals.controller.ts#L54) |
| PATCH | `/api/deals/:id/pricing` | `deals.manage_pricing` | [`DealsController.price`](controllers/deals.controller.ts#L57) |
| POST | `/api/deals/:id/confirm` | `deals.approve` | [`DealsController.confirm`](controllers/deals.controller.ts#L60) |
| POST | `/api/deals/:id/complete` | `deals.change_status` | [`DealsController.complete`](controllers/deals.controller.ts#L63) |
| POST | `/api/deals/:id/cancel` | `deals.change_status` | [`DealsController.cancel`](controllers/deals.controller.ts#L66) |
| DELETE | `/api/deals/:id` | `deals.archive` | [`DealsController.archive`](controllers/deals.controller.ts#L71) |
| POST | `/api/deals/:id/restore` | `deals.restore`, `deals.view_archived` | [`DealsController.restore`](controllers/deals.controller.ts#L74) |
| GET | `/api/deals/:id/activities` | `deals.view` | [`DealsController.activity`](controllers/deals.controller.ts#L77) |
| GET | `/api/deals/:id/audit` | `deals.view` | [`DealsController.audit`](controllers/deals.controller.ts#L83) |
| POST | `/api/leads/:id/convert` | `leads.update`, `deals.convert_lead` | [`LeadBusinessConversionController.convert`](controllers/lead-business-conversion.controller.ts#L20) |
| POST | `/api/leads/:id/reconcile-conversion` | `leads.update`, `deals.reconcile_conversion` | [`LeadBusinessConversionController.reconcile`](controllers/lead-business-conversion.controller.ts#L25) |
| GET | `/api/leads/:id/conversion/deals` | `leads.update`, `deals.convert_lead` and applicable Lead, Client and Deal scope | [`LeadBusinessConversionController.eligibleDeals`](controllers/lead-business-conversion.controller.ts#L32) |
| GET | `/api/leads/:id/conversion/clients` | Authenticated actor and applicable service scope | [`LeadBusinessConversionController.clients`](controllers/lead-business-conversion.controller.ts#L37) |

## Imports and exports

**DealsModule** imports `AuthModule`, `AuditModule`, `ClientModule`, `LeadsModule` and exports `DealAccessService`, `DealCommercialService`.

## Transactions and locking

A qualified Lead can create a new Client and draft Deal, create a draft Deal for an existing Client, or link an existing Deal for the same opportunity. Linking requires an active Client, an eligible Deal with matching recorded catalog classification, a reason for the link, and the existing record permissions. The conversion locks the Lead and target Deal and preserves the Deal's commercial terms and lifecycle status.

## Tests

- Use the isolated integration suites and downstream module tests for this feature.
- Relevant guarded suites include [`commercial-browser.e2e-spec.ts`](../../../test/commercial-browser.e2e-spec.ts), [`deal-conversion.e2e-spec.ts`](../../../test/deal-conversion.e2e-spec.ts), [`deal-integration-phase88.e2e-spec.ts`](../../../test/deal-integration-phase88.e2e-spec.ts), [`deal-management.e2e-spec.ts`](../../../test/deal-management.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
