# Phase 14 Basic Support V1 development closure

**Deployed and closed on 3 December 2026.** Independent Antigravity QA passed all 15 acceptance requirements with zero blocking defects before the authorized cutover. Independent QA took 29m 39s.

## Sealed release and recovery

- Verified all 116 manifest entries and published the exact 86 approved backend and frontend files. Prisma generation and both production builds passed. All 86 published checksums matched again after generation and builds. Manifest SHA-256 is `50b65b0fdeadf02e04bead50621dfc73af854e23eec22225588895bf6cd693fb`.
- The quiesced backup `pre-phase14-development.sql` is 5,060,874 bytes and restored into `slash_legacy_test_phase14_restore_db2fd463ea`. The restore matched all 175 original table fingerprints, the migration ledger and schema objects. Backup SHA-256 is `e4a23a6adc33e1b1a3a9443e274647a36bd31fee1105cc39df48a905f4d57fc7`.
- Rehearsed the restricted migration in `slash_legacy_test_phase14_cutover_284ddfde57`. The live quiescent database matched the verified backup after the temporary Phase 13 restart. The original backup bytes were retained and the live schema matched the isolated upgrade.
- Applied only `20261203123000_add_basic_support` with SHA-256 `e2f056de057d4b42f7981ed5a67c9af64b208289de7b79f352845fae2b71c724`. The historical ledger and every historical migration checksum matched.

## Database preservation

- Development has 186 business tables, 187 total tables, 37 successful migrations, one historical rollback and zero failed or pending migrations.
- All 175 original business-table fingerprints matched at cutover after excluding the 13 expected additive permission rows. The resulting 296 definitions include the new `support_tickets.*` namespace. All 497 role grants, including the 14 legacy `support.*` grants, and zero direct grants were preserved. The new definitions have zero grants.
- Verified the protected active Super Admin, four active Media files and their SHA-256 values, the rotated credential configuration and the existing DPAPI key. Existing document numbering policies and allocations remained at zero. No TICKET policy was configured and no official ticket number was allocated.
- Read-only smoke left the eleven new Support tables empty. Post-smoke row fingerprints differed only in approved authentication bookkeeping (audit_logs, otp_requests, user_sessions). Existing user data outside the authentication fields matched.

## Development smoke and timing

- Backend port 5000 restarted through `ops/Start-SlashDevelopment.ps1` with the existing CurrentUser DPAPI key. Frontend port 5173 restarted through the existing Vite development command. Both reported HTTP 200 at 12:51:49 pm IST.
- Passed 15 authenticated API checks, 7 unauthenticated or invalid-link rejections, 4 ungranted-employee API rejections and 12 browser checks. Coverage included the existing OTP login/dashboard, Billing, Payments and Work Logs, and the Support overview, queues, configuration, master lookups, reports, unconfigured TICKET numbering, public-link rejection and permission-controlled navigation. The two legitimate smoke sessions were closed.
- Cutover and post-smoke preservation took 312.2 seconds from the first cutover stop command. The earlier backup preparation interruption was 91 seconds. Actual cutover interruption was 163.7 seconds, with a combined interruption of 254.7 seconds. Each interruption was measured from confirmation that both listeners had closed until both returned HTTP 200.

## Operational limits and handoff

- Ticket numbering and Support permission grants require separately authorized operator configuration. Customer links require a trusted public origin.
- ClamAV remains deferred. The compiled upload guard returned HTTP 503 before touching storage. Successful attachment QA used isolated scanner fixtures. Live malware-signature detection remains a production verification requirement.
- Automatic billing, the live payment gateway and simulation remain disabled. Keep the optional Project commencement payment gate disabled pending effective-date cutoff verification.
- Automatic assignment, advanced SLA and escalation, warranty, AMC, paid support, knowledge base, customer ratings, automatic closure, and a full customer portal remain deferred.
- Phase 17 also tracks the low-severity XLSX defense-in-depth recommendation to normalize formula-like strings. CSV sanitizes formula prefixes. XLSX cells use explicit inline-string types, and independent QA demonstrated no formula execution. The 19 pre-existing unrelated TypeScript diagnostics and 78 backend lint warnings remain tracked under Phase 17.
- Phase 15 can use the existing immutable `support_events` and the documented transactional event and deduplication contract. Notification scheduling and delivery remain future scope.

Restricted verification evidence is in `C:/Users/Slash/AppData/Local/Temp/slash-phase14-deployment-927893e76fb5`. [Acceptance matrix](./phase14-acceptance.md) · [Deferred enhancements](./phase14-future-enhancements.md) · [Phase 15 event contract](./phase15-notification-extension-contract.md)
