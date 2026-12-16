# Phase 17 development Git checkpoint

The Phase 17.5 acceptance source is the local development baseline. The backend checkpoint extends the existing `hari-dev` history. The frontend checkpoint uses `hari-dev` from the verified frontend development baseline. The four final presentation fixes remain in the accepted frontend source.

The **16 December 2026** checkpoint covers application source, checked-in Prisma bindings and migrations, maintenance and deployment tools, reusable tests, and the closure documentation. The deployed source matched the approved backend and frontend manifests with the recorded documentation additions. TypeScript, lint, strict architecture, Stable backend freshness, the frontend build, and ordered API compatibility cover the source in this checkpoint. The source archive and outgoing Git evidence are retained in the restricted development checkpoint workspace.

## Local database accounts

The operator retained `root@localhost` on port 3306 for the local CRM and Ayngaran development applications. Enter the rotated root password privately and update the two local connection configurations together. Verify fresh authentication, Prisma reads, migration status, and administrative access in MySQL Workbench. Keep the shared local credential under restricted file access.

Dedicated application runtime and migration accounts are deferred until production preparation. Give each production runtime principal access only to its own schema and reserve administrative privileges for separately authorized tasks. Local Ayngaran lacks a Prisma migration ledger. Verify its imported schema on an isolated restore before any migration or baseline action. Record local credential rotation and its application and Workbench checks in the restricted environment closure receipt. Keep CRM authentication and Settings vaults in their protected custody.

## Deferred work

Production hosting is deferred by the operator. The [production requirements](phase17-production-readiness-contract.md) and the [development closure](phase17-final-development-closure.md) retain the outstanding deployment and operational requirements. The operator will handle the remaining historical storage and database cleanup manually using the approved inventory and retained resource ledger. The [temporary resource standard](temporary-resource-cleanup.md) governs future workspace disposal.

## Publishing result

The frontend branch was created from the verified frontend baseline and published as `origin/hari-dev` at `4645215c73f266bff3b683f52ebde376f40a20fc`. The checked-in frontend includes the four Phase 17.5 presentation fixes.

The backend checkpoint extends `hari-dev` from `71f4247e262bef57f8f67545de84e8bd5893ae1a`. The operator approved retaining the exact fixed developer OTP in the authentication implementation and its associated fixtures. The old guard accepted any environment label except `production`. Fixed OTP mode now requires an exact `development` or `test` label and an explicit supported opt-in. A configured override must be six digits. Fixed development challenges use a separate verification hash and require the same opt-in at verification. The normal SMTP challenge path keeps its existing verification hash. Production authentication configuration and its acceptance remain separate operator work.

The normal local API, liveness, private readiness, and frontend passed verification. The protected business records and database schemas matched before and after the Git operations, and the DPAPI vaults remained in custody.
