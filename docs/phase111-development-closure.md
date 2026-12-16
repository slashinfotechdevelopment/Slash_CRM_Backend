# Phase 11.1 development closure

**Deployed and verified on 1 December 2026.** Independent QA was accepted. This release covers Development Projects, shared Work Logs and Change Orders. Phase 11.2 remains queued.

## Release and recovery evidence

- Verified the approved 145-file candidate. The refreshed 147-file manifest includes the timer fix and focused test. SHA-256 `93c0708e805ceb8cc64c52a21be3ae8e6058326231e0f9342a87f06ce1ca840a`.
- Legacy Task Play and Resume now return HTTP 409 for a running shared Work Log timer or a Development Task. The employee lock, transaction and MySQL trigger are retained. Eight targeted API tests passed, including both timer scenarios, successful legacy resume after the conflict clears, and scanner-unavailable HTTP 503.
- Verified the baseline of 29 successful migrations, one historical rolled-back attempt and 105 business tables on `localhost:3306/slash_infotech_crm`. Stopped the development listeners at 11:09:54 IST.
- Took a 4,847,200-byte consistent backup in a CurrentUser ACL-protected recovery directory. SHA-256 `4c260d560bbc465b631e1de41212c2a7d2af699d50cde44bcd95e298a25a1b37`. Restored to `slash_legacy_test_phase111_upgrade_c860085218`, verified the complete ledger and 105 pre-existing business-table fingerprints, then rehearsed the restricted migration successfully.
- Applied `20261130160000_add_service_execution` at 11:10:54 IST. SHA-256 `52d6b3cae3394a60a79a9f18b34a64115f068862786cce3ce88db70fa7485856`. The ledger contains 30 successful migrations, one historical rolled-back attempt, zero failed, and zero pending. Verified all successful checksums against the published files and preserved the historical rollback entry.
- Verified 121 business tables (122 including the ledger), all 105 pre-existing tables and their existing data, six local Media checksums, users, the protected Super Admin, and all existing grants. Added 25 permission definitions and zero grants. The 16 new business tables remained empty through smoke checks.
- Recovery evidence, including the backup, restored ledger proof and source preimages, is in the private release directory `slash-phase111-784873587384-deployment-1a230176cfe`.

## Runtime and configuration

- Backend and frontend builds passed for both the candidate and the published code. Maintained files in the release reached at most 291 backend, 296 frontend and 220 test lines.
- API port 5000 and web port 5173 responded. Verified 10 authenticated API responses, 4 unauthenticated rejections, and the Projects, Work Logs and Change Orders browser routes. Closed the temporary application session. No live commercial test records or document numbers were created.
- The DPAPI launcher validated the existing key and the environment file hashes matched. ClamAV remains deferred and the scanner path remains fail closed.
- PROJECT and CHANGE_ORDER numbering policies are absent. Set PROJECT numbering before planning a Project and CHANGE_ORDER numbering before issuance.
- PROJECT uses lifecycle permission checks and has no commercial template or approval-rule configuration. Change Orders have no custom or saved default template and use the built-in Corporate layout. No quotation approval rule covers Development Change Orders. Confirm approval coverage and authorize any necessary grants before rollout.
- Added concise AGENTS.md instructions in both repositories. Both listeners were confirmed back within 3m 58s of quiescence. Recorded verification time was 14m 2s.
