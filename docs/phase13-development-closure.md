# Phase 13 development closure

**Deployed and verified on 3 December 2026.** Independent Antigravity QA passed before the controlled cutover.

## Credential and recovery evidence

- Rotated the affected local MySQL credential and verified both connection paths, Prisma CLI connectivity and retirement of the old credential. Credential remediation through startup verification took 4m 57s. The two affected diagnostic transcripts have restricted access. Existing privileges, the rotated configuration, and the existing CurrentUser DPAPI key were preserved during deployment.
- Revalidated all 118 sealed entries and both SQL checksums. Verified all 112 repository entries after publication. The other six entries are release verification files. Manifest SHA-256 is e2dc2751ca751323982fedc0eaded589a317824825a8ff0b0dcfffc02a630ec7.
- Verified the quiesced backup pre-phase13-development.sql (49,94,443 bytes, SHA-256 0cad659dddbff7190087c63f46c11cd5d81045f30ce866e18e63f0997d8c0361). Restored it in slash_legacy_test_phase13_restore_c6373d7ebe and matched all 154 original table fingerprints and the migration ledger. MySQL replay normalized three trigger terminators in memory and preserved the original backup bytes.
- Rehearsed only the two approved migrations in slash_legacy_test_phase13_rehearsal_de0412f99c. The live quiescent snapshot matched the saved backup fingerprints.

## Applied migrations

| Migration | SHA-256 |
| --- | --- |
| 20261201180000_add_centralized_payments | 91e26805b97ad76e0d20d98ee7f2af310503f0310a3c9a0b1ead48c625f8bdff |
| 20261201181000_guard_centralized_payments | d271211e4351d8f9567feaabc02dc62790650dd3959ac375703f2518a28aca66 |

- Development has **36 successful migrations**, one historical rollback, zero failed or pending migrations and **175 business tables**. All 154 original business tables and historical migration checksums were preserved. The schema matches the isolated upgrade.
- Existing access and numbering remained intact. There are 283 permission definitions, including 14 additive definitions, 497 existing role grants, zero direct grants, one protected active Super Admin, and four verified active Media files. Smoke checks consumed zero official numbers and created zero financial records.
- Prisma Client regenerated successfully and both builds passed. The backend was started through the existing DPAPI launcher on port 5000. The frontend used the existing Vite setup on port 5173. Both returned HTTP 200 at 3 Dec 2026, 10:57:58 am IST.
- Passed 23 authenticated API checks, 8 unauthenticated API rejections, 3 authenticated permission rejections and 12 browser checks. Coverage included login and dashboard, Phase 12 billing and Work Logs, Phase 13 payment lookup, approval settings, aging and collection reports, Client statements, reconciliation, stipends, periods, receipts and gateway settings. The smoke sessions were closed. The post-smoke database check matched all business data outside authentication bookkeeping.
- The compiled ClamAV guard returned HTTP 503 before touching storage. Credential configuration, DPAPI, Media, grants and official numbering passed the post-smoke preservation check.

## Operational conditions

- Live payment gateway integration and simulation remain disabled. Automatic billing remains disabled. Keep the optional Project commencement payment gate disabled until its effective-date cutoff behavior is verified.
- Permission grants, official numbering, payment approval rules, and operational thresholds require separate operator configuration. Statutory issuance requires verified GST eligibility, numbering and organization configuration. Unsupported special GST supplies and IRN-required statutory issuance remain outside this release.
- ClamAV infrastructure remains deferred. Evidence uploads fail closed when scanning cannot complete.
- Phase 17 production readiness retains 19 unrelated pre-existing TypeScript diagnostics and 78 pre-existing backend lint warnings.

## Timing and handoff

The resumed cutover through post-smoke verification took **5m 20s**. The measured service interruption from confirmed quiescence until both listeners returned HTTP 200 was **3m 15s**. Both listeners were already stopped at resumption. Any earlier outage falls outside the measured window. The overnight pause falls outside active cutover time.

Phase 14 is scoped to Basic Support and Ticket Management V1. Advanced SLA, AMC, warranty, paid support and knowledge base are deferred. [Phase 14 extension contract](./phase14-support-extension-contract.md)

Restricted release and recovery evidence is in C:/Users/Slash/AppData/Local/Temp/slash-phase13-deployment-8a7ada8822ae. [Final candidate verification](./phase13-final-verification.md) · [Original 24-requirement acceptance matrix](./phase13-acceptance.md)
