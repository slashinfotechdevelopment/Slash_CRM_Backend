# Phase 17 production readiness contract

This document records the original Phase 17 plan. The approved Phase 17.1C implementation governs the code-line cap, protected-module scope, verification split and deferred trusted-origin decision. See the [current architecture](architecture-and-auth.md#6-backend-feature-boundaries) and [candidate verification record](phase17-architecture-verification.md).

## Phase 17.1 backend architecture

Phase 17.1 will organize backend code by feature using native NestJS modules. The dependency direction is controller to service to repository to the shared Prisma client. Controllers own native NestJS route decorators, typed DTO validation, and request and response handling. Services own workflows and transaction boundaries. Repositories own persistence and scoped projections. Reuse existing feature APIs when they provide the required behavior.

Use the mandatory layer folders in the [architecture guide](architecture-and-auth.md) for each feature and nested domain. Keep module registrations and READMEs at their feature or domain root and preserve the existing test layout. Keep `routes/` for route and permission metadata and `controllers/` for HTTP handlers and their support classes. Keep native NestJS route registration and order. Co-locate focused tests and a module README that describes responsibilities, permissions, data scope, and dependencies. Name files for their feature, responsibility, and layer, and align the primary class name with its file.

Use constructor injection and registered NestJS providers for service and repository dependencies. Consolidate artificial `this`-bound splits and remove forwarding wrappers that add no behavior after verifying all callers and the provider graph. Keep pure functions for cohesive calculations that require no injected dependencies. Type authenticated requests with the shared current-user actor and validate query parameters, route parameters, and bodies with typed DTOs or the relevant validation pipes. Configure an explicit trusted-origin allowlist from the environment for credentialed CORS and validate it at startup.

## Preservation and verification

Preserve external API contracts, route order, workflows, explicit denies, effective scopes, the protected Super Admin, database transactions, lock order, guards, audit history, immutable snapshots, official numbering and financial calculations. Verify representative affected regressions and business-critical paths, including authorization, data writes, lifecycle changes, numeric and document parity, official numbering, failed or retried operations, and concurrent requests. Use guarded isolated databases and document the verification evidence before release.

Require an automated, CI-enforced limit of 300 physical lines for maintained source and test files. Prisma-generated files follow the generator. Record the permanent architecture, naming, request typing, CORS, test, and line-limit rules in the relevant AGENTS.md files.

## First checkpoint

Inventory feature boundaries, routes and registration order, provider dependencies, DTO and request-typing gaps, CORS configuration, test coverage and file lengths. Record the baseline build, type-check, lint and test outcomes. Propose an incremental migration plan with affected modules, compatibility checks and rollback points. Obtain operator approval for the plan before refactoring or proceeding to later checkpoints.

## Existing readiness items

- Reproduce and resolve the 19 historical TypeScript diagnostics and baseline lint findings.
- Reassess the three historical Task authorization assertions against the retired CLIENT and superseded `tasks.view_own` expectations.
- Apply the recorded XLSX formula-string hardening where still applicable.
- Review operational prerequisites for notification delivery, payments, ClamAV and public links with separately authorized changes.

This contract is the Phase 16 handoff. Implementation starts in the separately approved Phase 17 checkpoint.

## Phase 16 P5 production follow-up

- Profile Finance and Management query plans with realistic distributions of invoice allocations, refunds and reversals. Measure database work and latency under representative concurrent load.
- Profile Notification authorization and calendar cursor scans at production volume. Evaluate supporting indexes against representative data and verify exact scope and revocation behavior.
- If separately approved, design effective-dated shift policy evidence or an immutable grace snapshot at attendance capture. Define correction and historical reporting semantics before proposing a migration. Preserve existing historical attendance facts.
- Benchmark concurrent dashboard, report and export workloads and document capacity limits with the existing connection pool and transaction protection.

The earlier CORS, typed request, historical TypeScript and feature architecture checkpoints apply to this work.

## Phase 16 development handoff

Phase 16 is **CLOSED — DEVELOPMENT DEPLOYED WITH DOCUMENTED LIMITATIONS**. Independent P6 QA verified 16 FULL requirements and two accepted PARTIAL requirements. Controlled P7 deployment and normal development smoke passed on 5 December 2026. See [the Phase 16 development closure](./phase16-development-closure.md) for the release, verification evidence and accepted limitations.

The first Phase 17 deliverable is the architecture inventory and restructuring plan defined above. Include production infrastructure and recovery readiness, deployment and backup/restore rehearsal, monitoring and resource limits in that plan. Obtain operator approval before implementing it. Any future historical shift-grace change requires its own product and schema approval.
