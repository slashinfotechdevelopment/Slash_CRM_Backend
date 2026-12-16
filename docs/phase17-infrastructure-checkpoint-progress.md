# Phase 17.4 infrastructure and reliability

**Checkpoint 4.** The operator approved final candidate sealing and Phase 17.3 service restoration on 12 December 2026. The candidate evidence and approved restoration are recorded separately.

## Baseline

| Repository | Original HEAD | Candidate baseline commit | Source archive SHA-256 |
| --- | --- | --- | --- |
| Backend | `71f4247e262bef57f8f67545de84e8bd5893ae1a` | `f0f5f274956e02668d11ff8f3eb893d19bc225db` | `0f6db1955ea5b960b0e9a7e370ab2ca11c86adb6afc0cd963939a66721787360` |
| Frontend | `24068e65ce05176cd5e2ad0d84e77792e7b0fb0c` | `9d741178e656a8a9dd055dc560c57ace486fecbc` | `8982bf7e8b6da8832259d637db93c9d889fb8d55b4af51e92c9de6cb687070b8` |

Candidates are under `scratch/phase17.4/{backend,frontend}-candidate`. The source recovery ZIPs and the working-tree status and hash inventories are under the restricted Phase 17.4 directory. Both ZIPs and extracted workspaces passed byte-for-byte checks. The backend baseline has 1,484 files and records 82 absent tracked paths. The frontend baseline has 457 files and records 94 absent tracked paths. The separate candidate Git repositories have no remotes or historical object stores. The source capture took 34.98 seconds.

Original Git integrity, restricted backend Git ACL, unchanged frontend Git ACL, seven restricted historical file hashes and ACLs, and both DPAPI vault hashes and ACLs passed. Vaults were verified without loading their contents. The original backend and frontend listeners were present on ports 5000 and 5173. Candidate ports 5004 and 5174 were free at baseline.

The read-only normal database snapshot confirmed 197 business tables, 198 tables including the ledger, 39 applied migrations with matching checksums, one historical rollback, no failed or pending migrations, 52 triggers, 309 permission definitions, 497 role grants, zero direct grants, and one protected Super Admin. The Phase 17.3 development closure records the previous verified quiesced backup and restoration. Current production backup and restore tooling and an independent rehearsal remain open.

## Checkpoint 1 decisions and verification

The previous global guard counted requests by IP and handler before local JWT authentication. All nine dashboard sections shared one handler. The Phase 17.3 shared-IP 50-user test returned 12 HTTP 429s. Candidate work introduces authenticated employee quotas, explicit network and process quotas, bounded in-memory storage, finite dashboard section buckets, and validated proxy addresses. The focused regression and accepted burst verify the candidate behavior described below.

The user authorized the public npm inventory submission after automated approval review initially rejected it. The refreshed baseline confirmed 23 development findings and zero backend runtime or frontend findings. Scoped development-only dependency fixes reduced the refreshed backend full and runtime results to zero. Historical local tracking refs contain both documented exposure boundaries. Remote administrator evidence remains pending.

The first verification passed strict architecture, checker fixtures, Prisma generation, TypeScript, lint and production builds. Focused tests passed 71 cases and the full backend suite passed 453 before the final OTP reliability refinement. The unchanged frontend passed its standalone type check and all 25 unit tests. The API capture has 727 operations and 88 overlapping route pairs. The final comparison verified the original operation order and all overlap pairs.

## Checkpoints 2 and 3

Prepared source-only Nginx, TLS, systemd, environment, recovery and alerting templates. The candidate includes Linux credential-file validation, private readiness, request logging, graceful drain and worker lifecycle handling. Linux-specific runtime validation remains pending because the workstation lacks a Linux runtime with Nginx and systemd.

Guarded Windows recovery used synthetic data, matched all 198 table fingerprints and 52 triggers, rejected an altered compressed artifact, and passed four authenticated workflows on the restored candidate. This rehearses the equivalent MySQL recovery path. Linux backup and restore scripts passed Bash syntax checks.

## Checkpoint 4 results

The parallel OTP trial exposed a reliability issue where retry exhaustion could look like a resend throttle. The candidate now retries transient transaction conflicts and drains all already-claimed OTP work. All 50 synthetic employees completed OTP authentication. Their 10, 25 and 50-employee workloads returned 30, 75 and 150 successful responses. The intentional abuse probe blocked one employee while another remained authorized. The read-only dashboard connection acquisition deadline was extended to five seconds after the initial 50-employee run returned eight HTTP 400s. The final measured p95 at 50 employees was 3.45 seconds on Windows.

The complete latest backend suite passed 455 tests, the unchanged frontend suite passed 25, and the corrected focused OTP, rotation and Insights E2E runs passed 13. Chromium passed anonymous redirect, authenticated Dashboard and Leads deep links. Guarded database startup failed safely, and the candidate's private readiness changed from 200 to 503 and back to 200 while liveness stayed at 200. The 726 original API operations and all 88 overlap pairs matched, and readiness is the only additive operation.

The original source hashes, worktree status, all 198 normal MySQL fingerprints, migration bytes, Git and historical archive custody, and both DPAPI vault hashes matched the baseline. The approved Phase 17.3 launchers restored both normal development listeners. Public HTTP probes passed and post-start database fingerprints and custody matched. The final candidate manifest and archive receipts are issued separately in the restricted Phase 17.4 `sealed` directory. Independent Linux and reliability QA is the next checkpoint handoff. [Implementation report](phase17-infrastructure-implementation-report.md) · [Independent QA handoff](phase17-infrastructure-qa-handoff.md).

## Final local verification receipt

The candidate recovered to HTTP 200 after a forced process termination and restart in 6.25 seconds. The final build passed serially with sufficient heap, and its final metadata capture matched the verified API manifest exactly.

Recorded at 11:33 IST on 12 December 2026. Elapsed time from the first source capture was 17 hours 22 minutes, including the overnight interruption. Measured active time was at least 8 minutes 34 seconds across source capture and non-overlapping unit and E2E runs. Other implementation and verification work was outside that measured subset.

## Targeted independent QA corrections

The backend correction derives from `c40b10f6776f0d823d8edd55d002f4be1a59d783`. The frontend remains at verified baseline `9d741178e656a8a9dd055dc560c57ace486fecbc`. The original seals remain under their original custody. This checkpoint corrects Prisma availability classification, two rescan limits and Windows development execution. It restores only the original Phase 17.3 backend. [Correction evidence and remaining questions](phase17-infrastructure-targeted-corrections.md)

The eight default-excluded tests remain gated by explicit activation approval. Phase 13 excludes the public demo payment browser attempts, Course and Internship restriction and stipend exclusion coverage, demo gateway simulation isolation, Project commencement gating, and simulation policy with advance-intent and public revocation. Final Training excludes paid enrollment allocation, Deal and direct enrollment threshold overrides, and free or disabled-gate commencement. This correction campaign leaves those cases outside execution.

| Suite | Default-excluded case |
| --- | --- |
| `phase13-browser` | executes failed and successful public demo attempts with zero ledger impact |
| `phase13-coverage` | enforces courseEnrollment, courseCommencement & internshipCommencement restrictions and STIPEND_BASED exclusion |
| `phase13-ops` | enforces Demo Gateway Simulation isolation and rejects real credentials |
| `phase13-payments` | enforces operational restriction gates when optional Project commencement is enabled |
| `phase13-qa-regressions` | checks simulation policy, advance-intent ceiling and public revocation with optional payment activation |
| `phase13-final-training` | allocates accepted quotation payments once across paid Course and fee-based Internship enrollments |
| `phase13-final-training` | applies Deal and direct enrollment thresholds and audits authorized overrides |
| `phase13-final-training` | preserves free and disabled-gate commencement |

## Original sealing and earlier normal development restoration

The Phase 17.3 backend used the existing Windows launcher and its approved authentication vault. The normal frontend used its existing Vite development command. There was one application process and one listener at each of 127.0.0.1:5000 and 127.0.0.1:5173. The API root, health endpoint and frontend each returned HTTP 200. The seal recorded the earlier restoration. The targeted investigation identifies the subsequent Windows restart failure and records what remains unknown.

The source, environment, restricted Git and historical archive comparisons matched. Both DPAPI vault files and their ACLs matched. The read-only post-start MySQL snapshot matched all 198 table fingerprints and metadata, including 52 trigger definitions and the 39 applied migration checksums. Permission grants, the protected Super Admin, numbering, authentication records and disabled flags matched the preflight. [Final verification and limitations](phase17-infrastructure-implementation-report.md)

Backend candidate documentation records the acquisition diagnosis and its evidentiary limits. Frontend source retains its verified baseline Git identity. The detached manifest and integrity receipt in `scratch/phase17.4/sealed` identify the final source files and commit hashes. Operational and database evidence remains under separate restricted custody.

## Phase 17.4 development closure

**PHASE 17.4 CLOSED — INFRASTRUCTURE AND RELIABILITY DEVELOPMENT DEPLOYED WITH DOCUMENTED PRODUCTION LIMITATIONS.**

Backend d94ad03a384973ed3dc3e5766b7bacad95ef9cfe and frontend baseline 9d741178e656a8a9dd055dc560c57ace486fecbc are the verified development release. [Development closure](phase17-infrastructure-development-closure.md) · [Phase 17.5 acceptance requirements](phase17.5-remaining-acceptance.md)
