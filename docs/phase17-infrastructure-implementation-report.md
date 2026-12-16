# Phase 17.4 infrastructure and reliability report

**Phase 17.4 candidate implementation verified locally. Independent infrastructure and reliability QA is pending.** The original repositories contain the deployed Phase 17.3 working trees. Phase 17.4 changes are in the independent backend candidate under the restricted workspace. The frontend candidate uses the captured frontend source without changes.

## Baseline and custody

- Byte-verified recovery ZIPs contain 1,484 backend and 457 frontend files, with tracked deletions and untracked files recorded. The two independent candidate Git roots have no remote or copied history. The [checkpoint record](phase17-infrastructure-checkpoint-progress.md) contains the baseline commits and archive hashes.
- Both original Git repositories passed integrity checks. The restricted backend Git ACL, seven historical items, and the authentication and Settings DPAPI vault hashes and ACLs matched. The final read-only comparison matched both original working trees and all 198 normal-MySQL table fingerprints. The ledger contains 39 applied migrations, one historical rollback, no failed or pending migrations, and consistent checksums. The 52 triggers, 309 permission definitions, 497 role grants, zero direct grants, protected Super Admin, numbering and operational flags were verified.
- After the baseline, the normal Backend port 5000 and Frontend port 5173 listeners became unavailable. The baseline process IDs were absent, both probes failed, and saved startup logs and checked Windows events supplied no cause. MySQL remained available. Candidate services used separate ports and disposable schemas. The operator authorized Phase 17.3 restoration and final candidate sealing on 12 December 2026. The original development services resumed on their standard loopback ports. The previous outage cause remains unknown.

## Request limits, security and dependencies

The existing global IP-and-handler bucket accounted for Phase 17.3 shared-office 429 responses. The candidate verifies the authoritative JWT, session and active user state before using employee quotas. Separate sessions use one employee counter. Public and invalid-token traffic still uses network quotas. Aggregate safeguards, explicit trusted-proxy configuration, bounded process-local counters and a shared-storage design are documented with exact limits and edge requirements. [Rate limits](phase17-infrastructure-rate-limits.md)

The guarded 50-employee test used actual OTP authentication and one loopback source. It returned all preplanned responses without unexpected 429s or 5xx. A repeated, deliberate Dashboard burst received 429 and Retry-After for one employee, while another employee received 200. Refresh rotated at 200 and replay returned 401. The earlier 50-employee run recorded eight HTTP 400s. Its receipt lacks the individual route and Prisma code. The five-second Dashboard transaction-start wait retained the existing repeatable-read isolation and yielded 150 successful responses on the repeat. [Connection-acquisition assessment](phase17-infrastructure-dashboard-acquisition.md) The mixed Windows test is a shared-office regression measurement.

| Concurrent employees | Responses | Requests per second | p50 | p95 | p99 |
| --- | --- | ---: | ---: | ---: | ---: |
| 10 | 30 HTTP 200 | 16.16 | 581 ms | 1,157 ms | 1,163 ms |
| 25 | 75 HTTP 200 | 26.81 | 751 ms | 1,350 ms | 1,358 ms |
| 50 | 150 HTTP 200 | 23.83 | 1,442 ms | 3,446 ms | 3,564 ms |

The candidate process peak was 352 MiB RSS, 213 MiB heap and 67.8 ms peak sampled event-loop p95. The single-second process CPU sample peaked at 4.11 CPU-seconds. The MySQL candidate account held 10 connections, and the 50-employee stage added 9,500 measured statement events. The representative production host has to demonstrate sustained response targets and appropriate MySQL budget.

The public OTP suites covered uniform responses, expiry, resend, attempt limits, concurrent challenge consumption, and retry. Isolated key rotation verified session revocation and Settings encryption. Dashboard E2E covered current scopes and explicit denial, including signed-in users. Proxy tests covered untrusted forwarded headers, malformed CIDRs and secured aggregate behavior. Earlier Phase 17.2 security evidence applies to unchanged protected permissions, financial checks and public capability contracts. Prior optional payment test exclusions remain in effect. See the [activation and acceptance record](phase17-infrastructure-qa-handoff.md).

The fresh baseline npm audit found 23 development findings. The scoped fixes and refreshed full/runtime reports returned zero. Frontend audits returned zero. Both candidate installs and builds passed. The lean runtime omitted optional Prisma CLI and other build tooling and loaded the built AppModule successfully. [Dependency disposition](phase17-infrastructure-dependencies.md)

Local Git evidence establishes that the retired signing credential's two known exposure boundaries are reachable from the local backend tracking ref. Hosted access, collaborators, mirrors, scanning and remediation need repository-administrator verification. [Historical custody plan](phase17-infrastructure-remote-custody.md)

## Production preparation and reliability

The single-host Linux reference pairs static React and Nginx with one supervised NestJS process, private MySQL, private Media/spool, ClamAV and authentication SMTP. Templates cover HTTPS and renewal, private readiness, process supervision, log rotation, backup scheduling, versioned releases and application rollback. Linux deployment details are prepared for the approved host. [Deployment runbook](phase17-infrastructure-deployment.md)

The candidate credential loader validates separate service credentials and Settings key versions. Synthetic production starts returned a failure exit for missing credentials, insecure trust and an unavailable MySQL target, with no credential material in output. Normal DPAPI remains the Windows development path. The release explicitly excludes deployment secrets, local application environment files and private evidence.

Liveness retains the existing health response. Private readiness checks a bounded database probe, storage, scanner and drain state. Operating logs use safe route templates, request IDs, status, time and selected non-secret database codes. Local metrics cover HTTP distribution, event-loop delay, CPU and memory. The operations runbook covers private monitoring of MySQL/pool state, certificate, disk, backup and workers. [Operations runbook](phase17-infrastructure-operations.md)

OTP transaction retry exhaustion now remains retryable with jitter and age-bounded dispatch backoff. Leases remain fenced and the spool encryption format remains readable across candidate application rollback. A stale-lease unit verified an old worker could not finish a replacement lease. Graceful shutdown waits for existing workers and HTTP before Prisma disconnects. The local candidate completed a controlled drain. A guarded database relay verified bounded startup failure, normal readiness at 200, readiness loss at 503, and recovery to 200 while liveness stayed available. Multi-instance delivery and restart supervision require independent host testing. External delivery acceptance can remain uncertain across process failure.

## Recovery and regression

- The guarded MySQL rehearsal dumped synthetic fixtures in 2.07 seconds to a 63,843-byte gzip. Restoration took 13.12 seconds, verification 0.62 seconds, and startup plus authenticated smoke 7.81 seconds. All 198 table fingerprints and 52 triggers matched. The synthetic dataset contained zero routines and events and one protected Super Admin. The ledger and numbering tables matched. Four authenticated routes returned 200 on the restore.
- Bash syntax passed with the installed Git tools. A mocked Bash run exercised backup failure, overlapping work, atomic artifact publication and corrupted hash rejection. The actual Linux unit and shell integration, representative Media restore, and host-scale recovery remain independent QA items. Planning RPO is 24 hours and planning RTO is four hours. Actual production objectives require representative measurement.
- Strict architecture reported zero violations and a 293-line maximum. Backend and frontend TypeScript, lint and production builds passed. The backend complete suite covered 455 tests across 68 suites. Frontend units covered 25 tests. Focused runtime E2E covered eight OTP tests, one isolated key rotation case, and four targeted Insights cases. Verified browser checks covered anonymous protected-route redirect and authenticated Dashboard and Leads deep links.
- The candidate preserves all 726 existing ordered API operations and their available metadata, with all 88 overlap pairs identical. The only addition is `GET /api/health/ready`. Intentional rate-limit changes are documented. The earlier historical campaign recorded 669 passing cases applicable to unaffected flows. The initial combined authentication run shared records that the rotation case expected to be absent. The rotation case passed in a fresh guarded schema. The Insights suite also passed after using its required legacy-disposable namespace. Existing test guards and assertions remain in place. Five optional activation cases and three additional default-excluded training cases remain outside the authorized regression scope.

## Targeted independent QA corrections

Antigravity confirmed typed Prisma P2028 transaction-start failures were exposed as HTTP 400 on the Sales Dashboard. It also found two rescan routes without the documented limit and an unavailable normal backend after the Nest watcher failed to terminate a Windows process tree. The isolated correction supplies HTTP 503 for verified transaction-start timeouts and the enumerated infrastructure failures, retains safe HTTP 500 for other P2028 cases, applies the eight-request authenticated rescan policy, and adds Stable development execution alongside Watch. The focused contention reproduction and approved Phase 17.3 restoration are recorded separately. [Targeted correction assessment](phase17-infrastructure-targeted-corrections.md)

## Approval and independent QA

Linux Nginx and systemd runtime checks, representative storage and certificate renewal, true host capacity, automated alert delivery, external remote custody, production promotion, and optional service activations need the facilities or approvals identified in the [independent QA handoff](phase17-infrastructure-qa-handoff.md). This work prepared deployment and verified candidate behavior locally. Phase 17.5 acceptance remains separate.

## Final local verification receipt

The candidate recovered to HTTP 200 after a forced process termination and restart in 6.25 seconds. The final build passed serially with sufficient heap, and its final metadata capture matched the verified API manifest exactly.

Recorded at 11:33 IST on 12 December 2026. Elapsed time from the first source capture was 17 hours 22 minutes, including the overnight interruption. Measured active time was at least 8 minutes 34 seconds across source capture and non-overlapping unit and E2E runs. Other implementation and verification work was outside that measured subset.

## Original sealing and earlier approved restoration

The normal Phase 17.3 backend and frontend each run as a single verified application process on 127.0.0.1:5000 and 127.0.0.1:5173. The API root, backend health endpoint and frontend returned HTTP 200. The normal database snapshot taken after restoration matched the pre-start snapshot byte for byte. Both original repositories, environment-file hashes, Git ACLs, seven restricted historical files, and both DPAPI vault hashes and ACLs also matched. Startup used the existing launcher and approved vault and required only public HTTP probes. The separate targeted assessment records the later Watch outage and its observed Windows termination failure.

The isolated backend commit includes the verified Phase 17.4 source and sealing documentation. The frontend retains baseline commit `9d741178e656a8a9dd055dc560c57ace486fecbc` without application changes. The detached integrity receipt, exact changed-file inventory, source manifests and SHA-256 checks are beside the candidate source archives. Original recovery ZIPs were rechecked against all captured file hashes. The archives contain source only. Git history, credential files, database dumps, private environments, and operational logs are held outside the sealed source.

The follow-up reused the existing 455 backend and 25 frontend unit results and the scoped 13 E2E passes. It rechecked the recorded gates, archive inputs, and normal preservation. The local system rehearsals establish readiness behavior, shutdown, recovery, and backup safeguards in a guarded Windows environment. The Nginx and systemd configurations, Linux storage recovery, hosted Git credential review, and representative production capacity remain independent verification activities.
