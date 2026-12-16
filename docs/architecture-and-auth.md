# Slash CRM — System Architecture & Authentication Specification

## 1. Overview & Core Tenets

Slash CRM is an enterprise CRM and resource management application built for high-integrity operations.
- **Backend**: NestJS, Prisma ORM 7.10.1, MariaDB/MySQL 8.0, DPAPI key protection.
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, modular component design ($\le 300$ lines per file).
- **Database Engine**: MariaDB 11 / MySQL 8.0 running on port 3306 with strict ACID transactions and table locks.

---

## 2. Authentication & Account Architecture

Following Phase 9C cutover and contraction:
- **Active User Types**: Exactly two active user types exist in the system:
  1. `SUPER_ADMIN`: Root administrator with comprehensive emergency bypass capabilities, singleton protected status.
  2. `EMPLOYEE`: All company personnel (leadership, management, developers, sales, accounts, HR, support).
- **Retired Account Types**:
  - Legacy `ADMIN` user type has been permanently retired. All previous `ADMIN` accounts (e.g. `A001`, `A002`) were migrated to `EMPLOYEE` with `EmployeeProfile` records and assigned the `ADMIN` role with primary Management membership.
  - Legacy `CLIENT` user type has been permanently retired. Client login endpoints and obsolete authentication paths have been removed. Client organizations and contacts are managed strictly as business entities via the Clients module.
- **Session & Token Flow**:
  - Email OTP verification (`POST /api/auth/send-otp` and `POST /api/auth/verify-otp`).
  - Short-lived JWT Access Tokens paired with rotating Refresh Tokens stored in `user_sessions`.
  - Immediate revocation capability upon user deactivation or status change.

---

## 3. Authorization & Permissions Architecture

- The Phase 10 development release has 215 permission definitions across the CRM domains. New commercial permissions are provisioned separately from role and direct grants.
- **Data Scopes**:
  - `ALL`: Unrestricted organization-wide access.
  - `DEPARTMENT`: Scoped strictly to assigned department memberships.
  - `OWN`: Scoped strictly to records owned or created by the actor.
  - `ASSIGNED` applies to eligible records assigned to the actor in modules that support assignments.
- **Grant Evaluation**:
  - Role-based permissions assigned via `RolePermission`.
  - Direct user-level overrides (`UserPermission`) supporting explicit `ALLOW` and `DENY` effects.
  - Explicit `DENY` takes absolute precedence over role `ALLOW`.

---

## 4. Settings Subsystem & Cryptographic Custody

- **Organization Settings**:
  - Singleton configuration tables for Profile, General, Finance, Tax Rules, Bank Accounts, Payment Terms, Audit Preferences.
- **Document Settings**:
  - Numbering policies (`organization_document_numbering`), preferences (`organization_document_preferences`), allocated counters (`organization_document_numbers`).
  - Numbering policies validate format and reset rules. Each official allocation is transactional and tied to a stable issuance key.
- **Cryptographic Custody**:
  - Sensitive banking secrets encrypted at rest via AES-256-GCM.
  - Key versioning (`dev-v1`) managed through Windows DPAPI (`development-dev-v1.dpapi`) under `%LOCALAPPDATA%\SlashCRM\Settings`.
  - Service launched using `ops/Start-SlashDevelopment.ps1` to ensure environment isolation and secure key custody.

## 5. Commercial Documents and Acceptance

Quotations and Proposals keep stable identities and separately issued revisions. Issuance binds the exact commercial snapshot to a published template version. A rendering lease controls production of the private, immutable PDF and its SHA-256. Draft preview leaves numbering untouched.

Public document access uses an opaque bearer link scoped to the exact revision and capabilities. The application stores a token hash, uses a fragment at the web entry point, and checks active, expired, superseded and revoked state on each public request. Staff access continues to use scoped RBAC and explicit DENY.

Acceptance preserves the exact selected items, final amounts, GST, payment obligations and approval evidence. The acceptance write serializes on the quotation and any related Deal. Database uniqueness protects one primary acceptance per Deal. [Operational details and the downstream acceptance contract](./phase10-final-closure.md)

## 6. Backend feature boundaries

The backend uses a NestJS modular monolith. Each feature module owns its controller registration order and public provider surface. Its README lists its route handlers, dependencies, permission sources and existing tests. Order matters where literal paths overlap captured parameters.

- Routes and permission constants feed native NestJS decorators. Controllers bind typed requests, validated DTOs or the feature’s explicit validation parser and produce HTTP responses.
- Services own business workflows, access predicates, transactions, retries and audit. Repositories take the caller’s Prisma transaction when a write or snapshot requires a consistent view.
- Generated Prisma code, the schema, the lockfile and migration SQL follow their own tool conventions. The shared Prisma service provides the application database client.
- Name feature files by responsibility using the feature, job and layer. Match the primary class to the filename. Place all feature layer files in their matching folders. Use `controllers/`, `services/`, `repositories/`, `dto/`, `types/`, `utils/`, `constants/`, `routes/`, `guards/`, `decorators/` and framework folders such as `interceptors/`, `filters/`, `pipes/`, `config/` when the layer exists. Apply the same rule within domains such as `settings/documents/` and `tasks/storage/`. Keep module registration and READMEs at the feature or domain root and preserve the existing spec locations.
- Maintain a 300-code-line maximum. Blank and comment-only lines are excluded. Split by responsibility and keep useful comments. Use constructor injection for business methods and reuse authoritative calculations.

Run `npm run check:architecture` for file-size, naming, primary-class, placement, controller ownership, inline route or permission literals, operation binding and emitted or Nest module cycle checks. Placement findings include the current and expected paths. Put route metadata declarations in `routes/` and controller implementations, including abstract HTTP handler and constructor support classes, in `controllers/`.

The exact Nest storage adapter `src/modules/tasks/storage/local-storage.provider.ts` stays at the storage domain root as a named provider exception. A guard co-located with its controller follows that file’s primary controller responsibility. Fixtures run via `npm run test:architecture`.

The authorization layer preserves direct DENY, data scope and protected Super Admin. Definitions and grant decisions are separate. Session and work lifecycle boundaries preserve token rotation, timer state and locking. Guarded test targets use isolated databases with matching historical migration checksums. Normal development uses the Windows launcher and its existing DPAPI key.

Use the [Phase 17.1C verification record](phase17-architecture-verification.md) and [acceptance matrix](phase17-architecture-acceptance.md) for the candidate scope and independent QA handoff.

The application shell registers these two API operations alongside its 26 feature modules.

| Method | Path | Permission | Handler |
| --- | --- | --- | --- |
| GET | /api | Public | AppController.getHello |
| GET | /api/health | Public | HealthController.checkHealth |
