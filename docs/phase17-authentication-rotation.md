# Phase 17.2 controlled authentication rotation

Treat the former development signing key as compromised. The two verification candidates use independent random hexadecimal keys in `JWT_SECRET` and `OTP_HMAC_SECRET`. Windows runtime keys can be loaded from a CurrentUser DPAPI vault. The Settings vault, `SLASH_SETTINGS_KEY_VERSION`, and `SLASH_SETTINGS_KEYS` are separate and must retain their existing values.

## Isolated rehearsal

The guarded authentication-rotation test verified a live old session and a pending email OTP against a dedicated 39-migration MySQL target. It stopped the old app, revoked active refresh sessions and cancelled pending OTP challenges in one transaction, started the app with a new random key pair, and verified the old access token, refresh token and OTP each returned 401. A new OTP login and refresh succeeded. Employee, grant, official numbering and payment policy comparisons matched. A preexisting synthetic Settings encrypted value decrypted with its original key. The separate Windows rehearsal provisioned and loaded two independent 32-byte keys through a disposable CurrentUser DPAPI file. [QA handoff](phase17-security-qa-handoff.md)

## Custody

The signing key was confirmed in historical source trees for `35813de2371e3f18cb3191d08fb655f0a76d1f58` and `cd6d0256b0ac9c3e733de1afccb14137f0e2d450`. The local `origin/hari-dev` tracking ref contains both. Treat any copies distributed from that history as affected. Current server-side refs and other recipients remain unverified. The earlier candidate baseline and `3cb0a7fa4372` contain the exposed file. The sealed `f64c4271810c` tree removes it but its parents keep it.

Independent QA located four affected archives. Keep each under restricted local recovery custody with its existing SHA-256 and access log. Restrict backup folders and history containing the material to authorized recovery operators.

- `scratch/phase17.1c/sealed/slash-crm-phase17.1c-candidate.zip`
- `scratch/phase17.1f/deployed-source-recovery.zip`
- `scratch/phase17.2/recovery/backend-baseline.zip`
- `scratch/phase17.2/recovery/backend-candidate-3cb0a7fa4372.zip`

Use the newer source-only archives for targeted QA. Keep historical archives intact. Any history rewrite, remote revocation or archive disposal requires its own approval. Share status and affected paths with operators without sharing the credential or its old environment file.

## Approved normal-development procedure

Proceed only after targeted independent QA passes and the operator explicitly approves the normal-development credential rotation and coordinated candidate deployment.

1. Record both candidate commit IDs and SHA-256 checks, the actual localhost normal schema, the legacy migration ledger, and the running writer supervisor and child identities. Prepare a fresh restricted backup. Restore it to an isolated target and compare ledger, business records, official numbers and operational flags. Preserve the existing Settings key file and verify one encrypted Settings record through an authorized application workflow.
2. Under the same Windows account that runs the backend, create an ACL-restricted `%LOCALAPPDATA%\SlashCRM\Authentication` directory. Provision a new versioned vault file using the candidate tool. Keep the new archive of that DPAPI blob in the same account’s restricted recovery custody.

   ```powershell
   $vault = Join-Path $env:LOCALAPPDATA 'SlashCRM\Authentication\development-approved-rotation.dpapi'
   & .\ops\SlashAuthenticationKeys.ps1 -VaultPath $vault -Provision
   ```

3. In the approved maintenance window, pause the normal backend supervisor and every other writer that can issue sessions or OTPs. Confirm port 5000 and its identified child are stopped before running the transaction. Promote only the approved source files. Keep the existing Settings variables and DPAPI store. Remove retired `JWT_SECRET` and `OTP_HMAC_SECRET` assignments from the normal environment file and process-only environment without printing the contents. Preserve all other settings. Quarantine any pre-rotation OTP queue in restricted custody and use a private empty queue directory on restart.
4. In the promoted backend workspace, run the transactional state invalidator once while writers are still paused. It verifies the exact loopback MySQL target and every applied migration checksum. Review only the number of revoked sessions and cancelled challenges.

   ```powershell
   node .\ops\invalidate-slash-authentication-state.cjs --normal-development --writers-paused --rotation-approved
   ```

5. Verify the normal preservation fingerprint. Allow changes only in the authentication state rows intentionally invalidated. Restart using the existing DPAPI launcher with the new auth vault path. Keep payment, notification and optional commencement settings at their previously recorded values.

   ```powershell
   & .\ops\Start-SlashDevelopment.ps1 -AuthenticationVaultPath $vault
   ```

6. Using approved synthetic or operator-owned credentials, check that an access token and refresh token issued before the change return 401 and that a pending old OTP returns 401. Complete a new email OTP login, rotate refresh, and log out. Verify the existing Settings record still decrypts. Check expected liveness and start paused writers once the operator accepts the results.

If a post-rotation gate fails, keep affected writers paused. Recover compatible source with the newly provisioned signing and OTP keys and preserve the original Settings keys. A database restore can resurrect old refresh sessions and challenges. Reapply the invalidation transaction under the same verified procedure before opening the listener. Record any recovery as a separate authorized operation.
