# Phase 16 Dashboard and Reports V1 development candidate

This candidate introduces the Dashboard and Reports workspaces in the NestJS API and the React application. Normal development continues to serve Phase 15. The prior module routes and business write workflows remain available.

## Layout and access

The widget catalog is defined in `src/modules/insights/widget-registry.ts`. Keys remain stable across display changes. A widget can appear only when its source permission is applicable. The server applies the owning module's record predicate before issuing the count, group, or detail query. The protected Super Admin bypasses grant lookup as in the existing source modules.

A user preference sets visibility and order for available widgets and can select a default section. A mandatory widget stays visible. Active administrator layouts resolve per widget, using employee, department, role, then system priority. Within the same target type, the highest numeric priority comes first and the ascending target ID breaks ties. The first applicable setting for each widget wins. The first available section in the same precedence order is the default when the employee has not set an available preference. My Work is the fallback when available.

Scope is resolved on each request. The API revalidates saved preferences at read and write time. It omits widgets the actor can no longer see and honors administrator-disabled entries. Layout writes use a revision check within a transaction and append an audit record. Reset preserves a monotonically increasing revision.

`insights.manage` requires an ALL grant. `insights.reports` and `insights.export` control workspace actions. Existing module permissions still govern the rows, aggregates and exports. Exporting Billing, Payments or Support also requires the applicable source export permission covering the matching report rows. The migration inserts three definitions and zero grants.

## API

All routes are relative to `/api/insights`. Reads and export responses use private, no-store caching.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/` | Effective layout, visible sections, available report categories and access flags |
| GET | `/dashboard/:section` | Scoped section metrics and per-source failure results |
| GET | `/dashboard/:section/filters` | Available choices from authorized report sources |
| PUT | `/preferences` | Save widget order, visibility, default section and revision |
| POST | `/preferences/reset` | Restore effective defaults using the current revision |
| GET | `/layouts/targets/:type` | Administrator target lookup, with optional search |
| GET, PUT | `/layouts/:type/:id` | Read or save an administrator layout |
| POST | `/layouts/:type/:id/reset` | Inactivate the layout and restore inheritance |
| POST | `/layouts/preview/:employee` | Resolve a proposed layout with the employee's live authorization |
| GET | `/reports/:key` | Matching total, safe detail rows, period and paging |
| GET | `/reports/:key/filters/:filter` | Valid filter choices for a report |
| GET | `/reports/:key/export/:format` | CSV, XLSX or PDF attachment with the same query and export permission checks |

The case-sensitive report keys are `sales`, `deals`, `clients`, `quotations`, `projects`, `tasks`, `work-logs`, `courses`, `internships`, `employees`, `attendance`, `leave`, `billing`, `payments`, `support`, and `notifications`. Sales has separate Lead and Deal reports.

Period activity applies the date field stated in the registry or report. Dashboard snapshots describe current records without projecting historical statuses. Date-only fields and timestamp fields use distinct bounds. Common presets use the organization timezone and fiscal-year start, with a 366-day maximum. The previous calendar period has the corresponding calendar bounds. Custom comparisons use the same number of local calendar days. Finance keeps the existing IST accounting dates for issued documents and payment effective dates.

Reports use an allowlisted projection, stable ordering and a maximum page size of 100. CSV and XLSX sanitize formula-like strings. Export limits are 5,000 tabular rows and 300 PDF rows. Files use static names. PDF uses the existing commercial document renderer and built-in layout with the configured organization name when available. Dashboard reports allocate no official numbers.

## Performance and operational boundaries

Each active dashboard section loads its metric results in one request with a bounded lookup request. A section shares scoped queries by source. Trend buckets, chart labels, lookup lists, report pages and exports are bounded. Notification operational analytics resolves reference authorization in batches before counting visible deliveries. The frontend clears session-sensitive data on workspace reload, visibility changes, and session updates. Refresh is manual while the page remains visible.

The candidate adds no analytics cache or infrastructure and introduces no indexes on existing business tables. Global throughput and representative high-volume query plans remain unverified. Personal inbox and quotation approval eligibility retain the existing record-level checks with dashboard bounds of 600 inbox candidates and 100 pending quotation candidates. A selected batch uses current eligibility checks for up to 25 placements. Existing Finance report calculations run within the caller's read transaction and reject results above their configured input limits.

Notification processing, external notification email, retention, live payments, simulation and the optional Project payment gate were left at the Phase 15 operational baseline. Existing ClamAV behavior, OTP and direct authorized email, and secure public links use their existing code paths. Advanced Support, WhatsApp, SMS, FCM and Flutter remain outside this release.

See [the metric registry](phase16-widget-metric-registry.md), [acceptance](phase16-acceptance.md), and [verification](phase16-verification.md).
