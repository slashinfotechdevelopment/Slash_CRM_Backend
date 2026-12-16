# Leads

Enquiry intake, scoped lead records, assignments, follow-ups, activities and pipeline reporting.

Read and write services own record operations. Pipeline queries and assignment services have direct callers. Qualification and status remain in the pipeline service.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/leads-activity.controller.ts`](controllers/leads-activity.controller.ts), [`controllers/leads-catalog.controller.ts`](controllers/leads-catalog.controller.ts), [`controllers/leads-import-export.controller.ts`](controllers/leads-import-export.controller.ts), [`controllers/leads-pipeline.controller.ts`](controllers/leads-pipeline.controller.ts), [`controllers/leads-public.controller.ts`](controllers/leads-public.controller.ts), [`controllers/leads.controller.ts`](controllers/leads.controller.ts) |
| Validated request contracts | [`dto/assign-lead.dto.ts`](dto/assign-lead.dto.ts), [`dto/create-lead-activity.dto.ts`](dto/create-lead-activity.dto.ts), [`dto/create-lead-followup.dto.ts`](dto/create-lead-followup.dto.ts), [`dto/create-lead.dto.ts`](dto/create-lead.dto.ts), [`dto/import-leads.dto.ts`](dto/import-leads.dto.ts), [`dto/lead-catalog-query.dto.ts`](dto/lead-catalog-query.dto.ts), [`dto/lead-classification.dto.ts`](dto/lead-classification.dto.ts), [`dto/lead-qualification.dto.ts`](dto/lead-qualification.dto.ts), [`dto/lead-response.dto.ts`](dto/lead-response.dto.ts), [`dto/lead.dto.ts`](dto/lead.dto.ts), [`dto/public-inquiry.dto.ts`](dto/public-inquiry.dto.ts), [`dto/query-leads.dto.ts`](dto/query-leads.dto.ts), [`dto/update-lead.dto.ts`](dto/update-lead.dto.ts) |
| Nest module registration, controller order and exports | [`leads.module.ts`](leads.module.ts) |
| Caller-owned Prisma reads and writes | [`repositories/lead-enquiry.repository.ts`](repositories/lead-enquiry.repository.ts) |
| Route and permission declarations | [`routes/leads-activity.routes.ts`](routes/leads-activity.routes.ts), [`routes/leads-catalog.routes.ts`](routes/leads-catalog.routes.ts), [`routes/leads-import-export.routes.ts`](routes/leads-import-export.routes.ts), [`routes/leads-pipeline.routes.ts`](routes/leads-pipeline.routes.ts), [`routes/leads-public.routes.ts`](routes/leads-public.routes.ts), [`routes/leads.routes.ts`](routes/leads.routes.ts) |
| Business workflows and authorization | [`services/lead-activities.service.ts`](services/lead-activities.service.ts), [`services/lead-assignment.service.ts`](services/lead-assignment.service.ts), [`services/lead-catalog.service.ts`](services/lead-catalog.service.ts), [`services/lead-code.service.ts`](services/lead-code.service.ts), [`services/lead-followups.service.ts`](services/lead-followups.service.ts), [`services/lead-imports.service.ts`](services/lead-imports.service.ts), [`services/lead-pipeline-queries.service.ts`](services/lead-pipeline-queries.service.ts), [`services/lead-pipeline.service.ts`](services/lead-pipeline.service.ts), [`services/lead-reads.service.ts`](services/lead-reads.service.ts), [`services/lead-sources.service.ts`](services/lead-sources.service.ts), [`services/lead-writes.service.ts`](services/lead-writes.service.ts), [`services/leads.service.ts`](services/leads.service.ts) |
| Reusable validation, projection or computation | [`utils/lead-date.util.ts`](utils/lead-date.util.ts), [`utils/lead-phone.util.ts`](utils/lead-phone.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| GET | `/api/leads/catalog/categories` | `catalog.select` | [`LeadsCatalogController.categories`](controllers/leads-catalog.controller.ts#L17) |
| GET | `/api/leads/catalog/offerings` | `catalog.select` | [`LeadsCatalogController.offerings`](controllers/leads-catalog.controller.ts#L22) |
| POST | `/api/leads/public/inquire` | Public or pre-authentication workflow checks | [`LeadsPublicController.submitInquiry`](controllers/leads-public.controller.ts#L22) |
| POST | `/api/leads/:id/activities` | `leads.update` | [`LeadsActivityController.createActivity`](controllers/leads-activity.controller.ts#L34) |
| GET | `/api/leads/:id/timeline` | `leads.view` | [`LeadsActivityController.getTimeline`](controllers/leads-activity.controller.ts#L54) |
| POST | `/api/leads/:id/follow-ups` | `leads.update` | [`LeadsActivityController.createFollowUp`](controllers/leads-activity.controller.ts#L65) |
| GET | `/api/leads/follow-ups/my` | `leads.view` | [`LeadsActivityController.getMyFollowUps`](controllers/leads-activity.controller.ts#L85) |
| PUT | `/api/leads/follow-ups/:id` | `leads.update` | [`LeadsActivityController.updateFollowUp`](controllers/leads-activity.controller.ts#L105) |
| POST | `/api/leads/import` | `leads.import` | [`LeadsImportExportController.importLeads`](controllers/leads-import-export.controller.ts#L28) |
| GET | `/api/leads/export` | `leads.export` | [`LeadsImportExportController.exportLeads`](controllers/leads-import-export.controller.ts#L39) |
| GET | `/api/leads/pipeline/stages` | `leads.view` | [`LeadsPipelineController.getStages`](controllers/leads-pipeline.controller.ts#L14) |
| GET | `/api/leads/metrics/summary` | `leads.view` | [`LeadsPipelineController.getSummaryMetrics`](controllers/leads-pipeline.controller.ts#L25) |
| GET | `/api/leads/metrics/pipeline` | `leads.view` | [`LeadsPipelineController.getPipelineMetrics`](controllers/leads-pipeline.controller.ts#L36) |
| POST | `/api/leads` | `leads.create` | [`LeadsController.create`](controllers/leads.controller.ts#L45) |
| GET | `/api/leads` | `leads.view` | [`LeadsController.findAll`](controllers/leads.controller.ts#L66) |
| GET | `/api/leads/:id` | `leads.view` | [`LeadsController.findOne`](controllers/leads.controller.ts#L81) |
| PUT | `/api/leads/:id` | `leads.update` | [`LeadsController.update`](controllers/leads.controller.ts#L96) |
| DELETE | `/api/leads/:id` | `leads.delete` | [`LeadsController.remove`](controllers/leads.controller.ts#L120) |
| POST | `/api/leads/:id/restore` | `leads.restore` | [`LeadsController.restore`](controllers/leads.controller.ts#L137) |
| POST | `/api/leads/:id/assign` | `leads.assign` | [`LeadsController.assign`](controllers/leads.controller.ts#L159) |
| POST | `/api/leads/:id/qualify` | `leads.update` | [`LeadsController.qualify`](controllers/leads.controller.ts#L184) |
| POST | `/api/leads/:id/status` | `leads.update` | [`LeadsController.changeStatus`](controllers/leads.controller.ts#L205) |

## Imports and exports

**LeadsModule** imports `DatabaseModule`, `AuditModule`, `AuthModule` and exports `LeadCatalogService`, `LeadReadsService`, `LeadWritesService`, `LeadCodeService`, `LeadsService`, `LeadActivitiesService`, `LeadFollowUpsService`, `LeadSourcesService`, `LeadPipelineService`.

## Transactions and locking

Preserve enquiry uniqueness, lead lock, bounded transaction retries, validation and audit order. Continue to verify data scope when resolving targets.

## Tests

- Existing unit suites include [`leads.service.spec.ts`](leads.service.spec.ts).
- Relevant guarded suites include [`lead-classification.e2e-spec.ts`](../../../test/lead-classification.e2e-spec.ts), [`lead-expansion.e2e-spec.ts`](../../../test/lead-expansion.e2e-spec.ts), [`leads-e2e-spec.ts`](../../../test/leads-e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
