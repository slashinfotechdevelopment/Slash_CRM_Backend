# Phase 17.5 remaining acceptance requirements

Phase 17.4 development deployment closes the approved infrastructure and reliability scope. Phase 17.5 is the next separately authorized effort. Production promotion requires explicit operator acceptance and closure or formal disposition of the gates below.

## Capacity and reporting

- Use populated, production-representative datasets and a representative host profile. Run sustained authenticated, public and mixed Dashboard, reports and export workloads. Measure p95 and p99 by endpoint, error rate, CPU, memory, event-loop delay, pool acquisition and connection hold time. Agree on acceptance thresholds and host headroom before the run.
- Keep the Dashboard consistency boundary while measuring approximately 95 SQL statements per section, authorization and scope cost, and transaction acquisition under contention. Evaluate aggregation and bounded batching against exact counts, Decimal totals, date filters, permission scopes, and financial snapshot consistency. Include the earlier verified transaction-start P2028 scenario.
- Verify worker lease fencing, OTP replay and queue reliability, rate limits across replicas, shared storage and coordination, proxy trust, and private readiness through the actual edge.

## Linux infrastructure, security and custody

- Validate Nginx and systemd on the supported Linux target and confirm systemd credential support and POSIX secret-file modes. Prove localhost-only application binding and deny external readiness access at the edge.
- Verify real TLS and ACME renewal, live ClamAV fail-closed upload scanning, production Chromium, production credentials and hosted Git access, and authenticated/network security smoke. Verify TLS, DNS, edge proxy and credential custody with the hosting operator.
- Retain capability URL redaction while validating safe reverse-proxy diagnostics. Review Nginx error-log suppression with representative failures and use route templates and correlation identifiers for operational telemetry.

## Recovery, monitoring and approval

- Rehearse coordinated production database and Media recovery, including Linux flock behavior, encrypted off-host backups, retention, restoration and measured recovery time. Include real storage capacity and permissions.
- Deliver a real operational alert to its authorized receiver. Validate monitoring for readiness, latency, error categories, queues, storage and backup failures, and define escalation ownership.
- Exercise operator UAT, existing access and data-scope boundaries, live infrastructure and recovery. Keep the eight enumerated activation cases excluded until their separate approvals. Keep operational flags disabled pending the applicable approval.
- Record approved promotion and rollback boundaries, production credential and hosted workspace custody, and remaining risk with the operator. Schedule database and workspace cleanup only after Phase 17.5 acceptance.

[Phase 17.4 development closure](phase17-infrastructure-development-closure.md) · [Infrastructure deployment](phase17-infrastructure-deployment.md) · [Targeted correction and production limitations](phase17-infrastructure-targeted-corrections.md) · [Independent QA handoff and excluded activation cases](phase17-infrastructure-qa-handoff.md)

