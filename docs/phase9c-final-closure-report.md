# Phase 9C development closure

Phase 9C was deployed and verified on `localhost:3306/slash_infotech_crm` on 28 November 2026. The development API is running on port 5000 through the secure launcher, and the web application is running on port 5173.

## Deployment and recovery

- Development began with 25 successful migrations and one historical rolled-back attempt. Expand raised the count to 26. The account transaction ran after expand verification and before the separately approved contract. The final state has **27 successful migrations, zero failed and zero pending**.
- The private backup is `C:\Users\Slash\AppData\Local\Temp\slash-phase9c-deploy-2611c28d0a\pre-phase9c-development.sql`. It contains 47,84,424 bytes and has SHA-256 `69aa8035f87398401ceb982400e6ff8bbd56ff099f6c6fe02f0dd7102d89736d`. Its Windows ACL is restricted.
- The restored schema `slash_legacy_test_phase9c_upgrade_0c70190024` matched all 86 baseline table fingerprints and the 25-migration ledger. Its complete rehearsal passed the account transaction, both schema gates and all 27 checksums.
- Verified 119 backend and 13 frontend manifest paths before and after release. The final manifest SHA-256 is `f3a05585d14f276fa8d6f9c3977c7041e684cbee4acf2105923fde52acbec295`. Exact originals and reviewed manifests are in the private recovery directory.
- Regenerated Prisma Client 7.10.1 and built both applications. The largest changed manually maintained files are 294 backend lines and 287 frontend lines.

## Account and business records

- Retired CLI001 through CLI005 permanently and preserved their IDs, codes and historical references. The cutover audited the removal of only CLI005’s SALES assignment. The Sales role and its permissions were preserved.
- Transitioned A001 and A002 atomically to EMPLOYEE and created two minimal EmployeeProfiles. Both retained their Admin role, primary Management membership and 136 effective permissions. Task peer visibility passed in isolation.
- Preserved all 39 user IDs and codes, the protected Super Admin, and CLI006’s code, HR data, existing sessions and five Leave balances. The A and CLI code generators retained high-water marks of 2 and 6.
- Archived all six legacy ClientProfiles field for field. Verified zero business Client links and zero grants of `clients.manage_login` before contraction. The archive remains private.
- Preserved 5,270 prior audit records and added 7 cutover records. There were 0 eligible sessions and 0 eligible pending OTP challenges. No permission grants were added.
- Preserved 12 business Clients and their contacts, addresses and assignments, 24 Leads, 15 Deals and snapshots, Tasks, Attendance, Leave, Catalog and Settings. 75 tables matched their original fingerprints directly. Tables affected by the approved row or schema changes were compared separately.
- Preserved all six Media file checksums and four PENDING statuses. ClamAV remains deferred. The DPAPI key, environment files and database login grants matched their predeployment fingerprints.

## Verification

- 300/300 affected unit cases and 101/101 targeted isolated integration cases passed. The account suite used a separate restored clone to verify Management membership independently. Both Settings suites used dedicated fresh fixtures.
- The Super Admin, both former Admins, and an existing employee signed in through the application’s configured development OTP flow. Both former Admins and the existing employee refreshed successfully.
- Former Admins retained authorized Users, Tasks, Attendance, Leave, Leads, Clients, Deals and Settings shell access. Catalog, Document Settings and protected dashboard operations returned 403 for both.
- All eleven Settings pages returned successful application responses. Document preview rendered without consuming an allocation or advancing a numbering sequence.
- The Users page opens Create Employee with 8 selectable roles and 9 departments. Employee creation and scope mutations were tested in isolation.
- Client detail rendered without login-link controls. The obsolete login endpoints and archive probe returned 404. Each retired account received the generic OTP response without an issued challenge, and verification returned 401 without a session.
- Sign-ins appended normal authentication history. The protected account record, CLI006, business data and Media were rechecked afterward. Temporary browser contexts and verification processes were closed.

There are no remaining deployment blockers. ClamAV remains an existing operational deferral.

Elapsed from the first recorded regression run was 34m 6s (28 Nov 2026, 16:04:02 IST to 28 Nov 2026, 16:38:08 IST). See [phase9c-development-deployment.json](phase9c-development-deployment.json) for all 27 checksums, table counts, fingerprints and live API results.
