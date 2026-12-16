# Temporary resource cleanup

Keep disposable CRM and QA workspaces outside active application repositories. The active backend and frontend, approved build receipts, migrations, reusable tests, recovery tooling, and business records have indefinite retention unless explicitly superseded under their own custody process.

## Before a run

- Allocate a campaign name and unique run ID. Use an exact run-specific database name and create its dedicated local principal through the guarded fixture setup. Stop on any name collision.
- Write a private manifest containing owner, purpose, start time, exact schema and account identities, workspace, dependency junction targets, listener PIDs and ports, artifact paths, retention decision, and expiry.
- Verify the database server identity, target schema, applicable migration ledger, seed or backup provenance, and boundary from normal development. Preserve required rollback evidence.

## At campaign closure

- Stop only the processes launched by the campaign, close connections, and verify no competing writer remains.
- Confirm each disposal target against the manifest. Verify that the exact fixture is synthetic or has a verified recovery copy. Preserve sanitized acceptance receipts, required release manifests, and reusable regression and recovery tooling in the protected archive with hashes and ACLs.
- Dispose of the campaign-owned fixtures, temporary accounts, junctions, browser profiles, synthetic Media, cache, generated builds, and detached dependencies once their verification and retention requirements are met. Inspect resolved Windows paths and reparse targets before removing a directory.
- Keep one verified copy for duplicate evidence. When a retained artifact references a path, update and verify the replacement reference before retiring an old copy.
- Log the remaining resource names, reason, owner and next review date. The closure receipt records live listener checks, manifest reconciliation, and actual disposed identifiers. Keep the final receipt with the protected evidence.

Review retained fixture resources at the next scheduled maintenance discussion. Revalidate proposed historical removals against live ownership, exact identities, path dependencies and fresh recovery. Keep permanent archives and temporary build products in separate roots. Use the [recovery runbook](recovery-runbook.md) for backup and restore.

## Local application database credentials

- Prepare distinct least-privilege runtime principals and schema-scoped migration or backup credentials during production preparation. Reserve production MySQL root for server administration. The operator retains loopback root access for the current local CRM and Ayngaran development applications.
- Enter local credentials in the approved private prompt and protect both environment files. Verify application connectivity, migration compatibility and administrative recovery when rotating the local credential.
- Keep actual credentials out of Git. Fixed OTP testing requires an explicitly enabled development or test environment. Accept production authentication configuration separately.

## Archived development workspaces

- Record each junction in the run manifest with its exact target. Check every reparse point, remove approved junctions without traversal, and confirm each required target still exists after unlinking.
- Retain exact lockfiles, build inputs and reproducibility receipts. Retire historical dependency installations and compiled outputs once their replay and recovery paths are verified. Restore them on demand in an isolated workspace.
- Include storage measurements, disposition of temporary databases and accounts, listener shutdown, and verified recovery and acceptance custody in the campaign closure record.
