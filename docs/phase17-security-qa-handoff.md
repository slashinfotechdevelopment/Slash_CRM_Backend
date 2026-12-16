# Antigravity QA handoff for Phase 17.2

Use only the current source-only candidate archives identified in `scratch/phase17.2/evidence/candidate-integrity.json`. Compare SHA-256 for the ZIP, its manifest and each extracted file. The manifest records the local candidate commit and changed files. Cross-check that recorded commit against the integrity record. The backend baseline recovery archive, earlier backend candidate archive and candidate Git history are restricted because an older Lead test contained the configured development signing fallback. Keep them in local recovery custody. Use the baseline manifest and `backend-api.json` for independent API comparisons. Normal development uses its existing DPAPI launcher.

## Database and credentials

Use explicit local, disposable schemas named `slash_legacy_test_<suffix>`, `slash_catalog_test_<suffix>` or `slash_course_test_<suffix>` as appropriate. Use a database account scoped to those schemas, plus a temporary JWT signing key that belongs only to the QA process. Run the guarded ledger verifier in `test/e2e/database.cjs` before tests or fixture writes. It checks the actual database identity, localhost port and all migration checksums. Use the checked-in schema history and synthetic fixtures. The legacy loader refuses initialization when users, user types, roles or departments already exist. Provide the browser build explicitly for browser suites. Keep files and mail isolated and preserve strict scan behavior when exercising an unavailable scanner.

The runner expects `SLASH_E2E_DATABASE_URL` for the legacy target, `SLASH_CATALOG_TEST_DATABASE_URL` and `SLASH_COURSE_TEST_DATABASE_URL` for their respective suites. Keep the real URL values out of saved commands and reports. The separate Phase 17.2 local driver provisions new schemas from a synthetic migration template, runs Jest in batches of no more than three general suites and uses dedicated schemas for historical browser and settings prerequisites. Normal development schemas, uploaded files, keys, workers, retention, live payments, simulation and optional Project commencement stay outside the QA targets and workflows.

## Verification commands

Run from the appropriate isolated candidate root after installing from its lockfile.

```powershell
npm run build
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run check:architecture -- --strict
npm run test:architecture
npm run lint
npm test -- --runInBand
node scripts/architecture/architecture-api.cjs . <evidence-path>
npm audit --json
npm audit --omit=dev --json
```

For the frontend, run `npm run build`, `npm run lint`, `node --test test/*.test.mjs`, and `npm run build:e2e -- --outDir dist-e2e`. Set `SLASH_PHASE88_WEB_BUILD` to the absolute path of that isolated E2E output. Use a fresh guarded fixture or clean snapshot for each batch that changes data. Example focused checks after fixture provisioning are below.

```powershell
npm run test:e2e -- --runTestsByPath test/auth-otp.e2e-spec.ts
npm run test:e2e -- --runTestsByPath test/attendance-phase6-2-4.e2e-spec.ts
npm run test:e2e -- --runTestsByPath test/demo-data-smoke.e2e-spec.ts test/deal-conversion.e2e-spec.ts
npm run test:e2e -- --runTestsByPath test/phase86-browser.e2e-spec.ts
npm run test:e2e -- --runTestsByPath test/phase9c-accounts-browser.e2e-spec.ts
```

Use the phase-specific DB name requirements in the Settings and upgrade suites. Preserve all tests and record excluded activation scenarios as blocked by scope. Use a test-name selector for only the in-scope cases when a suite contains an optional activation case. Record pass, fail, ordinary skip and blocked counts separately. A failing assertion needs a case-level result and reproduction against the isolated candidate. Conditions carrying forward from earlier releases must be reconfirmed.

## Independent security assertions

- Use test mail to obtain real synthetic OTPs. Verify expiry, attempts, single consumption, refresh concurrency, replay and logout. Verify that the losing concurrent refresh receives 401. Check that revoked sessions and disabled or retired accounts cannot access the API. Exercise setup on a synthetic fresh schema with the production gate disabled, then exercise the explicitly enabled first-account flow and duplicate rejection within restricted loopback QA.
- Check the documented CORS policy with actual browser preflights, a denied origin, a malformed Origin and a native request with no Origin. Verify that allowed preflights return exact origin and allowed method and header values, and that auth responses use private no-store. Verify Swagger UI and raw metadata are absent in a production-mode start with no opt-in.
- Verify the independent Attendance finalization permission on a manager's own record and on a scoped employee's record. Check unchanged persisted finalization state after denial. Verify explicit DENY, direct and role permission evaluation, and OWN, ASSIGNED, DEPARTMENT and ALL scope across representative record, nested, report, export and bulk actions. Verify the minimal display preferences projection for an authenticated employee without confidential Settings access.
- Verify authoritative amounts, state and approvals with synthetic financial fixtures. Exercise idempotency, independent approval, immutable issued snapshots, token expiry and revocation, and safe private file handling. Check that failed scans and unauthorized downloads remain denied. Review recipient and token redaction and sensitive cache headers from actual responses.
- Reproduce the Lead activities, follow-up lifecycle and advanced filters with the staged frontend. Verify Kolkata date and time formatting, alternate timezone settings, browser timezone variation, reload and state transitions. Verify literal spreadsheet values in CSV and XLSX output.
- Compare ordered API metadata and exercise representative overlapping paths. Record any intentional HTTP behavior changes. Verify the fixture and normal-development migration ledgers, database preservation invariants and candidate manifests again at completion.

Use [the findings inventory](phase17-security-findings.md) to prioritize runtime behavior. Mark open, scope-blocked and infrastructure-dependent findings separately. No development promotion is authorized by this handoff.

## Ready for independent execution

- Confirm the final archive checksums, source manifests and completed per-suite results from the candidate integrity record. The historical results give the 84-suite counts and the scope of the four activation cases.
- With the newest frontend build, verify that an anonymous recipient can load and confirm a Quotation and a Change Order without CRM authorization or unrelated authenticated requests. Verify staff-entered manual confirmation still converts the configured organization time before submission. Open two authenticated browser tabs and verify refresh makes one request and preserves the session for both.
- For a clean install, verify the production bootstrap gate and concurrent first-account requests with a dedicated synthetic schema, isolated mail and a restricted listener. Record the final number of protected administrators. Recheck current OTP account-state differences separately from expiry, cooldown, attempts and refresh assertions.
- Review the unresolved credential exposure, OTP response, dependency and operational items before recommending promotion. Keep the four optional activation scenarios outside the authorized run.

## Local reproduction record

The Phase 17.2 guarded driver is a local provisioning record. Independent QA should configure its own isolated MySQL credentials and verify each target before running the corresponding Jest suite. The original campaign and targeted command groups are preserved below. The revised driver assigns unique names for each test schema and excludes the four optional activation cases.

```powershell
node guarded-e2e.cjs campaign --synthetic-template
node guarded-e2e.cjs candidate --synthetic-template leads phase13-payments phase14-support phase16-support-parity
node guarded-e2e.cjs candidate --synthetic-template --public-confirmation-build quotation-lifecycle commercial-browser phase111-browser phase14-browser settings-browser
python reconcile-e2e.py
```

The last browser group used the staged frontend build for commit `ae25896705ab6d1d6731ad8add8f5b4a0193904d`. The run commands for each Phase 16 and other dedicated suite can be reconstructed from the named entries in `e2e-candidate.jsonl`. The original campaign, latest result ledger and exact backend gates are in the local evidence directory.

## Targeted re-QA after the consolidated correction

Use the source-only archives identified by the correction integrity record. The original Antigravity QA review passed implementation quality with limitations and failed security acceptance and promotion eligibility. The tests below are the targeted independent procedure for the correction.

- Verify both new authentication keys independently in the isolated runtime. With a real synthetic OTP and refresh session, verify old-signature rejection, refresh invalidation and challenge cancellation after rotation. Check that fresh OTP login, refresh and logout succeed and that the unchanged Settings key still decrypts a preexisting fixture.
- Compare status, body and cache headers across active, inactive, suspended, retired, verified, first-time and missing identities and account cooldown. Check both legitimate email verification and wrong, expired, exhausted and already-consumed OTPs. Record per-state timing distributions and confirm the endpoint-wide 429 applies independently of identity. Deliberately interrupt an isolated SMTP delivery and verify the queued intent retries using the same challenge.
- Repeat multi-tab Chromium trials with stale storage after a Web Locks handoff and with normal storage. Count actual refresh requests and unexpected 401s. Verify both tabs remain signed in under the same session and exercise replay rejection, logout and new-login ownership.
- Exercise isolated restricted employee and Super Admin Lead list and detail flows. Record zero `/api/users` and `/api/departments` requests for the restricted employee. Verify allowed stage filtering and the authorized lookup controls for the administrator.
- Recheck the safe Phase 13 assertions for reconciliation caps, zero-grant access, redaction, source lookup and amounts across distinct Projects. Leave the four activation cases blocked. Verify all optional payment flags are off before and after the isolated runner.
- Verify CSV and XLSX exports as literal text and exact decimal strings. Compare the backend ordered API capture, type, lint, architecture, build, unit and focused E2E results. Review [dependency decisions](phase17-security-dependency-decisions.md) before accepting any production exposure.

Run the focused guarded suites after provisioning independent synthetic schemas. The local correction driver accepts `--synthetic-template --reuse-verified-migration-schema` for verified disposable source clones. When using your own setup, verify the ledger with `test/e2e/database.cjs`, then use `npm run test:e2e -- --runTestsByPath` with `auth-otp`, `auth-rotation`, `lead-lookups-browser`, `phase13-qa-regressions`, `phase13-payments`, `phase13-ops` and `phase13-browser`. Stage the correction frontend using its E2E build and leave optional payment approval unset.

Use [the controlled rotation procedure](phase17-authentication-rotation.md) only after targeted independent verification and explicit operational approval. Keep the normal signing and Settings stores under restricted custody.
