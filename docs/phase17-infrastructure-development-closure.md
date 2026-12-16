# Phase 17.4 infrastructure and reliability development closure

**PHASE 17.4 CLOSED — INFRASTRUCTURE AND RELIABILITY DEVELOPMENT DEPLOYED WITH DOCUMENTED PRODUCTION LIMITATIONS.**

The independent QA-approved backend d94ad03a384973ed3dc3e5766b7bacad95ef9cfe was promoted by applying the 65 approved files to the captured development worktree. Unrelated source and the original Git branches were preserved. The frontend remains at verified baseline 9d741178e656a8a9dd055dc560c57ace486fecbc. All approved and prior seals passed file-by-file verification.

- Backend source archive SHA-256 aac1bdf10c7f147e0f1105e1937e058458672a201e9bdc3184f7fb753831f4b2, 1,520 files.
- Backend source manifest SHA-256 4b72b0aa9a8f9e8554c6588e7b8be68e7395249bbffc07a2e6e66ab9e7ce8481.
- Frontend source archive SHA-256 2f70ae922e631901642cb16fc415db8089b4b885539347305291a0a8b30bbfd9, 457 files.

## Recovery and verification

A protected full MySQL backup was restored and compared on an isolated schema before the source overlay. The Media archive was reopened and its files matched again after deployment. All 198 tables, 52 triggers, 39 applied migration checksums and one historical rollback matched. Permission definitions, role grants, protected Super Admin, numbering, DPAPI vaults, settings decryption, historical custody and disabled flags were verified. Before restart all 198 table fingerprints matched. The post-smoke comparison proved the authorized authentication additions separately. Counts were user_sessions 2, otp_requests 2, audit_logs 4, activity_logs 0. Both smoke sessions were revoked through logout and all existing accounts were preserved.

- Fresh database backup SHA-256 1cd863f114f386ca30c38940f8ce646464b23902fab83d6e1d4957d8d16dffa8, 5182796 bytes.
- Fresh Media archive SHA-256 56c47ffa8755c6c4ae8e213b9c575f44f1684230eee765cd05c6d7a2813b117e, 6 files and 297703 bytes.
- Prisma generation, the standard Windows build, its SHA-256 build receipt, strict architecture, TypeScript, and lint passed.
- The ordered API matched all 727 operations and 88 overlaps, SHA-256 8e4317a81708e2324a5cfca2265bd0fde6435737e05c64a139df62c96b71c3df.
- Backend API, liveness, private readiness and the frontend returned HTTP 200. The readiness response had Cache-Control no-store. Each normal port had one intended loopback listener. Super Admin and restricted employee OTP, refresh, logout, Dashboard, representative business reads, and denied permission and data scope probes passed.
- The Stable launcher loaded the explicit approved authentication vault and bypasses the Windows Nest Watch restart path where taskkill returned 255. The triggering edit and process-tree timing cause remain unconfirmed.

Measured active verification and the successful maintenance window totaled at least 883 seconds. Elapsed time from creation of the fresh recovery workspace was 3276 seconds, including the Workbench interlock. Recorded 2026-12-14T15:13:04+05:30.

[Restricted verification evidence](../scratch/phase17.4-promotion/evidence) · [Remaining Phase 17.5 acceptance](phase17.5-remaining-acceptance.md)

Production limitations and the independent acceptance gates remain open. Phase 17.5 requires separate start approval.
