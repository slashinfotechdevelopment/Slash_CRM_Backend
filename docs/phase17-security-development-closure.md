# Phase 17.2 security hardening development deployment

**PHASE 17.2 CLOSED — SECURITY HARDENING DEVELOPMENT DEPLOYED WITH DOCUMENTED PRODUCTION LIMITATIONS**

The approved correction candidates were deployed to normal development on 10 December 2026. The live deployment, authentication and database preservation checks passed. The authorized administrator restricted the original backend Git directory, and final effective access and preservation verification passed. Both development services are available on loopback.

## Independent QA and candidate integrity

| Seal | Verified commit | Promoted manifest |
|---|---|---:|
| Original backend | `f64c4271810c4fb25a11ae0749cece0896a48889` | |
| Original frontend | `ae25896705ab6d1d6731ad8add8f5b4a0193904d` | |
| Approved correction backend | `e87e8fa1d5699eff61ba6be81bcd13e621774c29` | 1,480 files |
| Approved correction frontend | `1bcac28e3dc6555d823fba9064fe97f322820f9b` | 457 files |

Verified all four Git trees, package seals, manifest SHA-256 digests and archive SHA-256 digests against the retained verification records. Independent Antigravity targeted re-QA passed. A fresh pre-promotion comparison captured both actual branches, HEADs, Git status and source bytes. The correction wrote 85 backend and 11 frontend files with zero removals. All approved source bytes were rechecked after dependency installation and builds, before the authorized documentation updates. The working trees retain their original HEADs. [Independent re-QA](../scratch/phase17.2-reqa/reqa_final_verification.json) · [Correction seals](../scratch/phase17.2-correction/evidence/correction-integrity.json) · [Promotion](../scratch/phase17.2-deployment/evidence/promoted-sources.json) · [Post-build verification](../scratch/phase17.2-deployment/evidence/post-build-source-integrity.json)

## Recovery rehearsal

Captured and verified source recovery archives from all 1,454 backend and 453 frontend files in the actual pre-promotion working-tree snapshot. With the HTTP services and other normal database writers paused, backed up local MySQL schema `slash_infotech_crm`. The 5,165,001-byte backup has SHA-256 `e0ff6e5cd09c242e60abfb6e1290e62370f3c96ecc2b622841606e4649291d39`. The original database and source recovery materials are in private Windows CurrentUser and SYSTEM custody. [Source recovery evidence](../scratch/phase17.2-deployment/evidence/source-promotion-plan.json) · [Custody record](../scratch/phase17.2-deployment/evidence/recovery-custody.json)

The guarded isolated restore matched all 198 table data fingerprints, 2,271 column definitions and 52 trigger definitions. The raw restored DDL renders a redundant character-set clause for some columns. The comparison removed only clauses that duplicate the collation's charset and verified all remaining DDL text and actual column metadata. Verified all 39 applied migration checksums, one historical rollback, zero failed or pending migrations, grants, protected Super Admin, business rows, official numbering and disabled flags. [Database recovery evidence](../scratch/phase17.2-deployment/evidence/database-recovery.json)

## Credentials, invalidation and custody

Provisioned two independently generated 256-bit authentication secrets in the approved CurrentUser DPAPI vault at `SlashCRM/Authentication/development-approved-rotation.dpapi`. Removed the retired authentication assignments from the active environment file and preserved its other parsed settings. The actual development launcher loaded the approved vault. A fresh server-issued JWT verified with the new signing key and the new OTP HMAC matched the server-created challenge. The original Settings vault retained its original digest and decrypted a compatibility ciphertext created before rotation. The normal database contained no encrypted PAN or bank rows, so Settings compatibility was exercised with the pre-rotation ciphertext and an authenticated read of Settings. [Approved vault metadata](../scratch/phase17.2-deployment/evidence/approved-authentication-vault.json) · [Settings compatibility](../scratch/phase17.2-deployment/evidence/settings-compatibility-after.json)

The approved invalidation CLI verified the local schema and 39 migration checksums while writers were paused. It revoked **323 active sessions** and cancelled **four pending OTP challenges**. That total includes one pre-rotation legitimate smoke session and one pending probe challenge. The obsolete dispatch queue directory was absent. The replacement queue was created empty under restricted access. [Rotation results](../scratch/phase17.2-deployment/evidence/normal-rotation-result.json) · [Pre-start database verification](../scratch/phase17.2-deployment/evidence/pre-start-preservation.json)

Restricted all four identified historical archives and three additional affected source or log copies, with unchanged SHA-256 digests. Restricted the original sealed backend candidate's Git directory. The normal developer token initially received Access Denied when changing the original backend Git directory DACL. The authorized administrator later removed the broad inherited grants and final verification confirmed restricted effective access. The cached `origin/hari-dev` tracking history contains the two previously identified commits. Repository administrators must confirm remote access and coordinate historical exposure remediation separately. Recovery archives remain retained. Git histories and remote repositories were untouched. [Historical files](../scratch/phase17.2-deployment/evidence/historical-file-custody.json) · [Git custody](../scratch/phase17.2-deployment/evidence/historical-git-custody.json) · [Rotation runbook](phase17-authentication-rotation.md)

## Build and startup verification

Both `npm ci` runs completed from the verified lockfiles. Checked 775 installed backend packages and 351 installed frontend packages with zero missing required packages and zero version differences. Platform-optional packages were absent as expected. Backend `undici` is 6.29.1. The promoted build gates passed Prisma generation, TypeScript, strict architecture, lint and production builds. Strict architecture covered 1,124 maintained files, with a 293 code-line maximum and zero rejected findings.

The ordered API capture ran from an isolated copy of the freshly built backend, with no environment file. The result is byte-identical to the approved candidate across 726 operations, 88 overlaps and 75 bindings. The backend type check used a temporary config scoped to the normal source and test roots after the unscoped root config included historical candidate copies. The API metadata guard was respected by staging the built files for capture. [Backend lockfile verification](../scratch/phase17.2-deployment/evidence/backend-installed-lock.json) · [Frontend lockfile verification](../scratch/phase17.2-deployment/evidence/frontend-installed-lock.json) · [Build and API gates](../scratch/phase17.2-deployment/evidence/promotion-verification.jsonl)

The approved backend development launcher and Vite own exactly one listener each, on `127.0.0.1:5000` and `127.0.0.1:5173`. Backend `/api`, `/api/health` and the frontend returned HTTP 200. Development Swagger JSON returned 200 under the corrected development policy. Trusted loopback browser origin received the CORS allow header. An untrusted origin received no allow header. [Startup](../scratch/phase17.2-deployment/evidence/service-startup.json) · [Final loopback health](../scratch/phase17.2-deployment/evidence/final-service-health.json)

## Live smoke and database preservation

- The previously issued access and refresh tokens and pending OTP all returned 401. Legitimate fresh OTP login passed for Super Admin and a restricted employee using the configured local OTP behavior. Fresh refresh rotated the token. Known and unknown public OTP requests had uniform responses with the private no-store cache policy. Audited logout revoked every temporary post-rotation session, with subsequent access and refresh rejected.
- Read-only HTTP smoke passed Dashboard and Reports, Lead Detail and timeline, Tasks and Attendance shift schedules, Clients and Deals, Billing, Payments and collections. Chromium rendered three Lead activities and one scheduled follow-up with organization date and time formatting. Advanced filters and a keyboard-opened searchable dropdown passed.
- Anonymous Lead access returned 401. The employee's Lead list worked and the permitted pipeline-stage lookup loaded. Direct employee and department lookups returned 403, and the restricted Lead browser issued zero protected lookup requests. The smoke was read-only for business workflows.
- Post-smoke reconciliation matched all 198 normal table definitions and 195 table data fingerprints. The only changed tables were sessions, OTP requests and authentication audit records. Every preexisting row outside the approved status updates matched the isolated restore. Smoke appended five verified OTP requests, five audited and revoked sessions, and 14 auth audit records across the attempts. An initial smoke assertion expected only one cache directive, and a later attempt probed a standalone follow-up GET absent from the approved API. The final smoke used the approved two-directive cache policy and the actual Lead Detail payload.
- All 39 applied migration checksums and the one historical rollback matched. The 309 permission definitions, 497 role grants, zero direct grants, protected Super Admin, official numbering, and Settings data were preserved. Notification processing, centralized external email, retention, live payments, payment simulation and optional Project commencement remained disabled. No migration was applied. Flutter and the unrelated working-tree files were preserved.

[Live smoke](../scratch/phase17.2-deployment/evidence/live-smoke.json) · [Table preservation](../scratch/phase17.2-deployment/evidence/post-smoke-preservation.json) · [Authentication row reconciliation](../scratch/phase17.2-deployment/evidence/authentication-row-preservation.json)

## Remaining production acceptance and next work

Mandatory production work includes an approved React Router security upgrade, approved Vite and esbuild security upgrades, assessment of remaining development dependency advisories, and full regression verification after the major upgrades. Four optional payment activation cases remain scope-blocked. Historical remote credential custody remains a production follow-up. Phase 17.3 performance and scalability, Phase 17.4 infrastructure and reliability, and Phase 17.5 final UAT and production acceptance remain open. [Dependency decisions](phase17-security-dependency-decisions.md) · [Production contract](phase17-production-readiness-contract.md)

The next roadmap task is Phase 17.3 performance and scalability. Implementation awaits separate approval.

Measured automated activity was about **8 minutes 27 seconds** for the non-overlapping install interval, successful build gates, live smoke attempts and final comparisons. This is a lower bound that excludes other preparation, recovery, manual review and the service watcher startup. Elapsed verification was about **4 hours**, from the first recorded preflight at 13:48 IST to final database reconciliation at 17:47 IST on 10 December 2026, including the interruption after live smoke.

## Final local Git custody inspection

**Pre-remediation inspection.** Checked the original Git directory with the normal `DESKTOP-IC8MOP1\Slash` token. The token is unelevated and has effective Git read and write access, but Windows returned error 5 for `WRITE_DAC`. The existing owner is a different Windows SID. The root inherited all its ACEs, including Authenticated Users Modify and Users Read and Execute. All 4,900 children inherit permissions with no explicit ACEs or protected child ACLs. [ACL inventory](../scratch/phase17.2-git-custody/evidence/acl-before.json)

The authorized local administrator ran the guarded PowerShell commands below from an elevated Windows PowerShell window under `DESKTOP-IC8MOP1\Slash`. The operator confirmed the script hash matched and all ACL commands reported zero processing failures. The commands target only the original `.git` directory. The current developer receives Modify, SYSTEM and the existing local Administrators group retain Full Control, and the legacy owner retains Read Permissions without implied permission to rewrite the DACL. The local Administrators group contains the authorized developer and the disabled built-in Administrator. The grant and inheritance sequence passed on a non-sensitive scratch tree. [Exact administrator commands](../scratch/phase17.2-git-custody/restrict-original-git.ps1) · [ACL rehearsal](../scratch/phase17.2-git-custody/evidence/acl-rehearsal.json)

```powershell
$script = 'D:\Slash-Projects\Slash_CRM_Backend\scratch\phase17.2-git-custody\restrict-original-git.ps1'
if ((Get-FileHash -LiteralPath $script -Algorithm SHA256).Hash -ne '8ADF5E984D407E2FB269A59E07B7F8711C3EC028C83A9B98B813263122B6D742') {
    throw 'The administrator script does not match its verified hash.'
}
& $script
```

Final verification used the normal developer token. The evidence below records the original owner, effective access, descendant inheritance, and preservation checks.

Pre-remediation checks passed `git fsck --full`. Git status, all 4,901 Git storage entries, and both working trees matched the custody baseline, excluding the three custody report documents. Both loopback services returned HTTP 200. The seven restricted historical files retained their ACLs and hashes. The two read-only snapshots matched across all 198 normal database tables, including authentication and business data. [Preservation evidence](../scratch/phase17.2-git-custody/evidence/observations-inspection.json) · [Source and Git comparison](../scratch/phase17.2-git-custody/evidence/source-and-git-summary-inspection.json)

Measured custody inspection commands took about **2m 50s**. Elapsed time through the final pre-remediation snapshot was **6m 43s** from the recorded baseline on 10 December 2026.

## Final Git custody and formal closure

- Verified the protected root and every current Git child. The developer has Modify, SYSTEM and the existing elevated Administrators group have Full Control, and the owner-rights entry is limited to Read Permissions. The administrator group still contains only the authorized developer and the disabled built-in Administrator. Neither Authenticated Users nor Users has a grant on any current entry. Windows handle checks confirmed that the normal Slash token can list and create Git entries and read and write Git files. The original Git owner and all retained child owners match the baseline. [ACL verification](../scratch/phase17.2-git-custody/evidence/acl-after.json) · [Administrator membership](../scratch/phase17.2-git-custody/evidence/local-administrator-membership.json)
- The root and **4,905 current children** passed. Of the 4,900 baseline children, 4,894 remained and passed. Six expired Codex checkpoint entries were replaced by six checkpoint entries and five loose objects reachable only from Codex checkpoint refs. The project Git refs, index, persistent Git files and both development working trees match the baseline. Git status and `git fsck --full` passed. The three closure documents are the authorized reporting edits. [Git and source reconciliation](../scratch/phase17.2-git-custody/evidence/formal-closure-verification.json) · [Git integrity log](../scratch/phase17.2-git-custody/evidence/git-fsck-after.log)
- All seven historical files retained their restricted ACLs and verified hashes. Both read-only normal database snapshots match across all 198 tables, including authentication and business data. The backend and frontend each had a single verified loopback listener. Backend `/api`, `/api/health`, and the frontend returned HTTP 200. [Post-change preservation](../scratch/phase17.2-git-custody/evidence/observations-after.json)
- Formal verification completed on 10 December 2026 at 18:11 IST. The custody work recorded **5m 17s of measured verification** over **16m 35s elapsed**, including the administrator handoff. The operator's manual execution time was outside the measured command intervals. [Administrator execution receipt](../scratch/phase17.2-git-custody/evidence/administrator-execution-receipt.json)

Remote history containing the retired credential remains a separate repository-administration follow-up. The recorded dependency, infrastructure, and later production acceptance requirements remain open. Phase 17.3 awaits separate implementation approval.
