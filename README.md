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

Run these commands from the backend directory in Windows CMD or a VS Code terminal. In PowerShell, use `npm.cmd` if script execution policy blocks `npm`. Both development commands load the existing Windows CurrentUser DPAPI vaults and bind the API to loopback by default. Start the frontend separately with `npm run dev` in the frontend directory.

Complete database setup, Prisma generation and [Windows DPAPI setup](docs/recovery-runbook.md#3-cryptographic-key-custody-windows-dpapi) before the first start. The launcher uses the single existing `development-current.dpapi` or `development-approved-rotation.dpapi` in `%LOCALAPPDATA%\SlashCRM\Authentication`. If both exist, set the Windows user variable `SLASH_DEV_AUTH_VAULT` to the approved filename and reopen the terminal.

## Shared development on two PCs

Run the backend on `192.168.0.28`. Each developer runs Vite locally and opens `http://localhost:5173`. Both frontends use the same API and existing MySQL database.

Add these settings to the backend's ignored `.env`, preserving the existing MySQL, SMTP, key, and storage settings.

```dotenv
NODE_ENV=development
HOST=192.168.0.28
PORT=5000
SLASH_CORS_TRUSTED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://192.168.0.28:5173,http://192.168.0.30:5173
DEV_DEFAULT_OTP_ENABLED=false
DEV_DEFAULT_OTP=123456
SLASH_ENABLE_ADMIN_BOOTSTRAP=false
SLASH_API_DOCS_ENABLED=false
```

Set the same API URL in the ignored frontend `.env` on both PCs.

```dotenv
VITE_API_BASE_URL=http://192.168.0.28:5000
```

Run `npm run dev` or `npm run start:stable` in the backend checkout. Run `npm run dev` in each frontend checkout. Vite serves the UI locally and handles hot reload. Use `HOST=127.0.0.1` and `VITE_API_BASE_URL=http://127.0.0.1:5000` for a single-PC setup.

### Developer sign-in

Use the same sign-in screen for first-time and returning accounts. Both modes retain the two-minute expiry, resend cooldown, attempt limits and single-use checks. Production rejects fixed OTP.

- **Common OTP (`NODE_ENV=development` and `DEV_DEFAULT_OTP_ENABLED=true`)**: Every registered, active account can verify with `DEV_DEFAULT_OTP` (default `123456`) and no OTP email is sent.
- **Normal email OTP (`DEV_DEFAULT_OTP_ENABLED=false` or omitted)**: A random 6-digit OTP is sent by email, and `123456` is rejected.

### Windows Firewall

Allow TCP 5000 on `192.168.0.28` only from `192.168.0.30`. Block MySQL classic and X Protocol ports on the office adapter and keep Vite local. Run the following once in elevated PowerShell on the backend PC. These rules apply only to the configured Ethernet interface. The API block takes precedence over any existing broad Node.js allow rule on port 5000.

```powershell
$nodeProgram = (Get-Command node.exe -ErrorAction Stop).Source
New-NetFirewallRule -Name 'SlashCRM-Office-Block-MySQL' -DisplayName 'Slash CRM - Block MySQL on Office Ethernet' -Direction Inbound -Action Block -Profile Any -InterfaceAlias 'Ethernet' -Protocol TCP -LocalPort 3306,33060
New-NetFirewallRule -Name 'SlashCRM-Office-Block-Other-API' -DisplayName 'Slash CRM - Block other office API sources' -Direction Inbound -Action Block -Profile Any -InterfaceAlias 'Ethernet' -Protocol TCP -LocalAddress 192.168.0.28 -RemoteAddress '0.0.0.1-192.168.0.27','192.168.0.29','192.168.0.31-255.255.255.254' -LocalPort 5000
New-NetFirewallRule -Name 'SlashCRM-Office-Allow-Developer-API' -DisplayName 'Slash CRM - Allow office developer API' -Direction Inbound -Action Allow -Profile Any -InterfaceAlias 'Ethernet' -Protocol TCP -LocalAddress 192.168.0.28 -RemoteAddress 192.168.0.30 -LocalPort 5000 -Program $nodeProgram -EdgeTraversalPolicy Block
```

Use the HTTP development endpoints on the trusted office network and keep router port forwarding disabled.

## Active Documentation
- **Architecture & Auth:** [docs/architecture-and-auth.md](docs/architecture-and-auth.md)
- **Migration Checksums:** [docs/migration-checksums-manifest.md](docs/migration-checksums-manifest.md)
- **Recovery Runbook:** [docs/recovery-runbook.md](docs/recovery-runbook.md)
- **Project Roadmap:** [docs/active-roadmap.md](docs/active-roadmap.md)
- **Phase 9 Closure Report:** [docs/phase9-final-closure-report.md](docs/phase9-final-closure-report.md)
- **Phase 9C Closure Report:** [docs/phase9c-final-closure-report.md](docs/phase9c-final-closure-report.md)
- **Historical Evidence Archive:** Preserved under `D:\Slash-Projects\Slash_CRM_Archive\Backend\`
