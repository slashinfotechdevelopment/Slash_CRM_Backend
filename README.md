# Slash CRM Backend

Enterprise CRM & Workforce Management Backend built with NestJS, Prisma ORM 7.10.1, and MariaDB/MySQL 8.0.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the local backend and recompile on source changes |
| `npm run start:stable` | Start the local backend with a verified build, compiling only when needed |
| `npm run build` | Compile the backend and write its build receipt |
| `npm run start:prod` | Run compiled production application |
| `npm run lint` | Check code quality via oxlint |
| `npm test` | Run unit tests |
| `npm run test:e2e` | Run isolated E2E tests against test target database |
| `npx tsx scripts/verify-all-table-counts.ts` | Verify table counts (87 expected) |
| `npx tsx scripts/seed-superadmin.ts` | Provision initial Super Admin in fresh environment |

Run these commands from the backend directory in Windows CMD or a VS Code terminal. In PowerShell, use `npm.cmd` if script execution policy blocks `npm`. Both development commands load the existing Windows CurrentUser DPAPI vaults and bind the API to loopback. Start the frontend separately with `npm run dev` in the frontend directory.

Complete database setup, Prisma generation and [Windows DPAPI setup](docs/recovery-runbook.md#3-cryptographic-key-custody-windows-dpapi) before the first start. The launcher uses the single existing `development-current.dpapi` or `development-approved-rotation.dpapi` in `%LOCALAPPDATA%\SlashCRM\Authentication`. If both exist, set the Windows user variable `SLASH_DEV_AUTH_VAULT` to the approved filename and reopen the terminal.

## Active Documentation
- **Architecture & Auth:** [docs/architecture-and-auth.md](docs/architecture-and-auth.md)
- **Migration Checksums:** [docs/migration-checksums-manifest.md](docs/migration-checksums-manifest.md)
- **Recovery Runbook:** [docs/recovery-runbook.md](docs/recovery-runbook.md)
- **Project Roadmap:** [docs/active-roadmap.md](docs/active-roadmap.md)
- **Phase 9 Closure Report:** [docs/phase9-final-closure-report.md](docs/phase9-final-closure-report.md)
- **Phase 9C Closure Report:** [docs/phase9c-final-closure-report.md](docs/phase9c-final-closure-report.md)
- **Historical Evidence Archive:** Preserved under `D:\Slash-Projects\Slash_CRM_Archive\Backend\`
