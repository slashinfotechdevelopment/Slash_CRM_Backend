# Slash CRM operational recovery runbook

## 1. Database backup and preservation

Before a controlled schema change, verify the target and applied migration hashes. Quiesce the authorized development writers and confirm both application listeners are closed. Create a fresh single-transaction backup with binary values, routines, triggers and events preserved. Store it in an ACL-protected directory outside the repositories and record its timestamp, size and SHA-256.

## 2. Isolated restoration and integrity checks

Verify the backup contains no database-switch or database-creation statements. Restore into an explicitly named isolated schema. Compare the migration ledger and all existing business-table fingerprints, including grants, Settings and issued snapshots, against the quiescent baseline. Rehearse the one approved migration using a restricted bundle. Current development expectations are in the [Phase 11.1 development closure](./phase111-development-closure.md).

For a deployment failure, preserve the fresh backup, source recovery copies, migration ledger and logs. Review the exact applied state. A live restore, manual history repair or additional migration requires explicit authorization.

## 3. Cryptographic Key Custody (Windows DPAPI)

Development encryption keys protect sensitive banking configurations at rest.
- **Key Location**: `%LOCALAPPDATA%\SlashCRM\Settings\development-dev-v1.dpapi`
- **Protected Scope**: Windows CurrentUser DPAPI (AES-256-GCM symmetric key).
- Start the development backend with `npm run dev` for Watch or `npm run start:stable` for a verified build. The npm commands run the DPAPI launcher. Use `npm.cmd` in PowerShell if script execution policy blocks `npm`. The launcher loads the Settings key and the selected authentication vault from the current Windows user profile.
- Authentication custody uses `%LOCALAPPDATA%\SlashCRM\Authentication`. Provision `development-current.dpapi` once with `ops/SlashAuthenticationKeys.ps1 -VaultPath <restricted-local-path> -Provision` on a fresh installation. An existing office setup can use `development-approved-rotation.dpapi`. If both exist, set the Windows user variable `SLASH_DEV_AUTH_VAULT` to the approved filename and reopen the terminal.

  To check key validity without starting the server:
  ```powershell
  powershell -ExecutionPolicy Bypass -File ops\Start-SlashDevelopment.ps1 -CheckSettingsKey
  ```

---

## 4. Fresh Environment Bootstrap & Super Admin Seeding

1. Apply all Prisma migrations:
   ```powershell
   npx prisma migrate deploy
   ```
2. Seed the initial Super Admin:
   ```powershell
   npx ts-node scripts/seed-superadmin.ts
   ```
3. Initialize DPAPI vault:
   ```powershell
   powershell -ExecutionPolicy Bypass -File ops\Start-SlashDevelopment.ps1 -InitializeSettingsKey -CheckSettingsKey
   ```
4. Start development service:
   ```powershell
   npm.cmd run start:stable
   ```

## 5. Phase 10 commercial recovery

- Confirm the document state and original official number. Retry rendering the same revision after a failure or expired lease. Compare the stored PDF hash before giving it to an operator. Keep finalized bytes and the versioned layout intact.
- Keep the configured development public origin local. Archived links and communication history must remain scoped. Keep request bodies and authorized link payloads out of proxy and application logging.
- Review stale SMTP attempts with the mail operator. Confirm the last SMTP outcome before retrying a failed or interrupted attempt. A disconnect after SMTP acceptance can cause duplicate delivery if the operator retries without checking.
- Uploaded attachments and acceptance evidence remain unavailable when scanner verification cannot complete. Continue using the existing fail-closed Media path.

## Temporary development and QA resources

Use [Temporary resource cleanup](temporary-resource-cleanup.md) to record ownership, retention, and disposal when preparing isolated recovery and verification work.
