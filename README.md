# Slash CRM Backend

Enterprise CRM & Workforce Management Backend built with NestJS, Prisma ORM 7.10.1, and MariaDB/MySQL 8.0.

## Commands

| Command | Purpose |
|---|---|
| `powershell ops/Start-SlashDevelopment.ps1` | Start development service with Windows DPAPI key custody |
| `npm run dev` | Development server with watch mode |
| `npm run build` | Compile TypeScript for production |
| `npm run start:prod` | Run compiled production application |
| `npm run lint` | Check code quality via oxlint |
| `npm test` | Run unit tests |
| `npm run test:e2e` | Run isolated E2E tests against test target database |
| `npx tsx scripts/verify-all-table-counts.ts` | Verify table counts (87 expected) |
| `npx tsx scripts/seed-superadmin.ts` | Provision initial Super Admin in fresh environment |

## Active Documentation
- **Architecture & Auth:** [docs/architecture-and-auth.md](docs/architecture-and-auth.md)
- **Migration Checksums:** [docs/migration-checksums-manifest.md](docs/migration-checksums-manifest.md)
- **Recovery Runbook:** [docs/recovery-runbook.md](docs/recovery-runbook.md)
- **Project Roadmap:** [docs/active-roadmap.md](docs/active-roadmap.md)
- **Phase 9 Closure Report:** [docs/phase9-final-closure-report.md](docs/phase9-final-closure-report.md)
- **Phase 9C Closure Report:** [docs/phase9c-final-closure-report.md](docs/phase9c-final-closure-report.md)
- **Historical Evidence Archive:** Preserved under `D:\Slash-Projects\Slash_CRM_Archive\Backend\`
