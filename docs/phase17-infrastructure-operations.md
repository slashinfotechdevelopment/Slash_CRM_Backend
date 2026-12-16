# Phase 17.4 operations and recovery

## Guarded backup and restore

Schedule `ops/production/slash-crm-backup.timer` under a dedicated backup service identity. The script requires an explicitly matched schema, server UUID, port and MySQL principal. The restricted MySQL client option file uses `ssl-mode=VERIFY_IDENTITY` and the trusted CA. Grant only verified dump rights for the selected scope, including reading the migration ledger and the stored-object metadata for triggers, routines and events. Validate storage engines and exclude concurrent DDL. The Phase 17.4 normal baseline contains 198 InnoDB base tables. The script requires InnoDB base tables, writes compressed output privately, validates its integrity, and publishes by directory rename within the same filesystem. Retain an external integrity record in the backup catalog. [MySQL dump documentation](https://dev.mysql.com/doc/refman/8.0/en/mysqldump.html)

Take Media and DB snapshots during a coordinated write freeze if a consistency pair is required. The daily InnoDB transaction provides the database snapshot. Preserve private original Media and derived files that are referenced by business records, issued document PDFs and archival evidence, retention-marked files, current and previously used Settings key versions, and a service configuration inventory. A verified immutability or regeneration guarantee is required before excluding a business asset. Spools and quarantines need an access-restricted retention decision. Application build outputs can be recreated from the sealed release. Backup of secret material and TLS credentials uses separate encryption and recovery custody. Copy approved artifacts off host using an encrypted, versioned backup location with independent deletion controls. Compare transmitted SHA-256 from the backup catalog. External uploads need operator approval.

Run `mysql-restore-rehearsal.sh` against a separately provisioned empty `slash_crm_restore_*` schema, with MySQL event execution disabled on the isolated server and a principal granted only that schema. Supply the catalog's trusted archive digest. The script requires exact server version equality. For a different version, rehearse using a reviewed compatibility procedure. Ensure stored-object definers are safe on the isolated system before import. Database creation, grant configuration and activation are separate operator actions.

After import compare all table fingerprints, schema and stored objects, applied migration IDs and checksums, permission definitions and grants, protected Super Admin, official numbering records and sequence counters, and immutable issued financial records. Reconcile private Media hashes and references. Start the isolated service against the restore with synthetic test keys and approved Settings test data. Verify readiness and representative authenticated read, refresh/revoke, finance read, and file access. Record compression, backup, restore, comparison and application recovery duration. Keep the new backup, receipt and measurements restricted.

Planning targets are a database and coordinated Media RPO of 24 hours and a service RTO of 4 hours, measured from incident declaration including reconciliation and smoke. Validate on representative data and media with the actual host and backup destination. This design provides snapshot recovery. PITR requires separately verified binary logging, retention and replay.

## Database and shutdown

Set MySQL private networking and a dedicated runtime user. Budget `instances × pools per instance × pool limit` plus backup, administration, migration and recovery reserve below `max_connections`. Workers currently share the application's single pool. Start with a 10-connection pool, a 5-second connect and acquisition timeout, and a 65-second production driver socket timeout. Startup connection and warmup have a separate 15-second total deadline. Start an example 50-connection server budget with 10 application connections, 5 administration, 5 planned maintenance and backup, and 10 recovery reserve. Review the remaining capacity and measured utilization before tuning. Driver timeouts surface errors and readiness fails closed. Existing per-transaction timeouts, locks, SQL guards and audit transactions continue to govern writes. Dashboard section reads explicitly allow up to five seconds to acquire an existing pool slot. They retain their repeatable-read isolation and 25-second execution deadline. Safe Prisma resource and transaction codes are available through correlated request logs. Never automatically retry a financial request with an uncertain commit. Reconcile the committed outcome or original idempotency key first.

On SIGINT or SIGTERM the process enters drain mode, stops accepting HTTP connections and new scheduled jobs, waits for already acquired work and admitted requests, then closes Nest and disconnects Prisma. The app and supervisor have bounded deadlines. Forced termination can cut external delivery or leave a committed outcome uncertain. A replacement worker follows leases and documented reconciliation rather than replaying uncertain external deliveries. Check the listener and readiness after both controlled restart and unexpected exit.

## Signals and escalation

Use the JSON application and sanitized Nginx access streams, journald retention, the scheduled backup service status, private availability checks, OS and disk metrics, and authorized MySQL performance-schema or status queries. Aggregate by status or the static route template and never use actor IDs, customer URLs or tokens as metric labels. Application operational logging remains separate from the business audit trail.

| Signal | Warning | Critical and response | Recovery |
| --- | --- | --- | --- |
| Health/readiness | One failed check | Three successive 15-second failures. Check the service, DB, scanner and disk from private channels. | Three successful checks and authenticated smoke |
| API failures | Unexpected 5xx above 1% for 5 minutes | Above 3% for 5 minutes. Check upstream and deployment correlation. | Below 1% for 15 minutes |
| Rate limits | Unexpected 429s above 1% for 5 minutes | Above 5% for 5 minutes. Identify policy class and separate abuse from ordinary traffic. | Below 1% for 15 minutes |
| Latency | Read p95 above 500 ms for 10 minutes | Above 1 s for 10 minutes. Review pool wait, CPU, query plans and event-loop delay. | Below 500 ms for 15 minutes |
| CPU, memory, loop and disk | CPU or RSS or disk over 75%, or event-loop p95 over 100 ms | Over 90% or event-loop p95 over 250 ms for 10 minutes. Reduce test traffic, inspect processes and preserve recovery headroom. | Below warning threshold for 15 minutes |
| MySQL and pools | More than 70% connections or repeating acquire failures | Over 85% sustained or ready probe unavailable. Protect recovery capacity and investigate transaction wait. | Normal pool metrics and 3 successful probes |
| Backups | No verified backup in 24 hours | Failure or no verified artifact within 26 hours. Repair storage/credentials and take a verified fresh backup. | Fresh verified backup and catalog receipt |
| Certificate | Under 30 days validity | Under 14 days or failed renewal. Confirm challenge and reload, then compare external SNI chain. | Renewed externally presented certificate |
| Worker backlog and retries | Oldest OTP dispatch above 30 s or repeated retries; approved notification backlog above agreed cadence | OTP age approaching 90 s or confirmed delivery failures. Test spool access and SMTP health, pause affected worker through an approved procedure. | Backlog and retry rates return to baseline |

Monitor process availability and restart count, DB `Threads_connected` and connection errors, pool failures, backup service exit and age, free disk, scanner availability, certificate expiry, and queue depth/failures via private operator checks. The worker has no public metrics endpoint. Production sustained baselines and actual alert delivery remain acceptance tests. No external monitoring integration is required.

## Multiple instances and same-office traffic

| Area | Disposition |
| --- | --- |
| Request quotas | Shared atomic counter storage is required before multi-instance enforcement. Current counters are process-local and restart clears them. |
| Session and user state | Existing current DB checks preserve revocation on every authenticated request. A shared DB with identical secrets and compatible schema is required. Verify propagation across instances. |
| OTP HMAC and dispatch | The OTP attempt and resend rules use authoritative database state. Encrypted local spool entries are private to one host. Cross-host delivery needs a shared fenced queue and replay review. |
| Notification outbox | Database claims, lease and fencing protect ownership at the implemented boundary. Two-instance and uncertain SMTP settlement require QA. |
| Scheduled billing and retention | Keep optional activation disabled. Evaluate duplicate discovery, worker ownership and transaction effects before running competing schedulers. |
| Files, scans and local caches | Coordinate private storage and scanner readiness across instances. Confirm consistent media lifecycle, invalidation and authorization before shared serving. |
| MySQL and finance | Each instance adds a pool. Verify shared DB transaction locks and official numbering under concurrent service instances and preserve recovery connections. |
| Shutdown | Drain each instance behind a verified health-aware ingress. End-to-end rolling update and availability remain unverified. |

For shared limiting, use an approved backend that atomically increments and TTLs counters per namespace, rejects keys at capacity, and returns retry times. Compare local policy identifiers, expiry, blocking, cluster failover and lost-connection behavior. Require measurements before choosing shared infrastructure. Maintain strict public/authentication safeguards if the shared limiter is unavailable.

Run increasing 10, 25 and 50 employee workloads with independent authenticated accounts from one IP, plus legitimate multi-device sessions and one abusive actor. Measure status, per-lane quotas, p50/p95/p99, requests per second, Backend CPU/RSS/heap and event-loop delay, MySQL resource and pool use. Stop if host free memory or critical data safety thresholds are breached. Repeat with representative dashboards, read/write mixes, export and PDF traffic on the approved reference host. A short Windows burst checks quota isolation and gives only local measurements.
