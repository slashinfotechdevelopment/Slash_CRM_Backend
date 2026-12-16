# Phase 17.2 historical test verification

The earlier 76 failures in 14 suites are historical evidence. A fresh guarded baseline of 12 non-browser suites measured 211 passes, 24 failures, and zero skips. The candidate column records the latest completed focused results at this checkpoint. The full campaign records its own pass, fail, ordinary skip and scope-blocked counts separately.

| Suite | Baseline pass / fail | Candidate focused result | Classification and repair |
| --- | --- | --- | --- |
| Demo Data Smoke | 30 / 5 | 35 / 0 | Outdated test contract. Retired CLIENT identities are unauthorized on protected routes. The historical timer setup defect did not recur. |
| Attendance 6.2.7 | 29 / 1 | 30 / 0 | Fixture defect. Use a future shift date derived from the test clock for the before-cutoff case. |
| Payments coverage | 3 / 1 | 4 / 0 | Fixture defect. Align positive payment, allocation and statement dates with the fixture's business date. |
| Payments QA regressions | 2 / 2 | 4 / 0 in the focused synthetic run | Fixture defect. Anchor positive allocations to the issued invoice date. Keep the historical-date rejection and changed-payload conflict assertions. One case intentionally turns on simulation in its disposable fixture. It is blocked by scope in the final campaign. The role and SQL guards verified the fixture identity. The isolated simulation flag was restored to false. |
| Deal conversion | 4 / 1 | 5 / 0 | Outdated test contract. Assert the phone and the absence of the retired property. |
| Tasks 6.3.2 | 27 / 3 | 31 / 0 | Outdated test contract. Assert current OWN access and retirement behavior. Add a direct DENY case. |
| Tasks 6.3.4 | 36 / 2 | 38 / 0 | Outdated test contract. Retired identities receive 401 on collaboration routes. |
| Tasks 6.3.5 | 23 / 2 | 25 / 0 | Outdated test contract. Assert the current friendly permission message and retirement behavior. |
| Attendance 6.2.4 | 31 / 1 | 33 / 0 | Outdated sanitizer assertion. Separately corrected the confirmed finalization permission defect and added a regression case. |
| Settings | 5 / 1 | 6 / 0 | Fixture defect. Provision the required test permission definition before using it in the separate role grant. |
| Document Settings | 2 / 5 | 7 / 0 | Outdated inventory and fixture dependencies. Assert every supported type, configure numbering before allocation, assert historical prefix reservation after issuance, and provision the test permission definition. |
| Attendance 6.2.8 | 19 / 0 | 19 / 0 | Historical fixture cleanup defect did not recur on clean synthetic data. Cleanup now deletes session-linked correction fixtures before their sessions. |
| Phase 8.6 browser | Prior run reported one failure | 1 / 0 | Fixture and selector defect. Use the staged browser build, scoped catalog options and label-linked controls. The captured baseline test directly started Vite in normal frontend source, so that version was excluded from the fresh rerun. |
| Phase 9C browser | Prior run reported one failure | 2 / 0 | Fixture and selector defect. Give the isolated client page a synthetic record and select the current Add Employee action. |

The two formal baseline and candidate unit totals are recorded in the implementation checkpoint. The current scratch lint command succeeded once it ran from an independent Git root with its own dependencies. Billing lint is clean after reusing CSV formula protection, preserving XML sanitization with a focused regression test and removing the two unused binding warnings.

The resource-safe campaign uses a single Jest worker, independent short batches, a checked synthetic migration template, isolated browser assets and separate schema scopes. Four scenarios that turn on payment simulation or optional Project commencement are scope-blocked. The test definitions and assertions remain in place.

## Complete applicable E2E campaign

| Evidence | Suites | Passed | Failed | Skipped | Scope-blocked cases | Runner-blocked suites |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial full campaign | 84 | 588 | 50 | 0 | 4 | 15 |
| Full campaign with verified affected-suite reruns | 84 | 663 | 0 | 0 | 4 | 0 |

The reconciled ledger in `scratch/phase17.2/evidence/e2e-reconciled.json` preserves case titles and the corresponding source Jest report for every suite. It keeps the initial campaign records and replaces the affected suite results with guarded reruns. All four scope-blocked tests remain in the source.

- Lead regression recovered 28 cases by using the authenticated fixture for the retired client. Phase 13 Payments recovered three in-scope cases with its own permission profiles and fixture business date. Support recovered six API cases across the Phase 14 and Phase 16 suites by provisioning separate schemas. Phase 9C Accounts recovered four failed cases with synthetic account and permission fixtures.
- Quotation issuance recovered the mandatory audit rollback case with an injected error in the live isolated transaction. It checks the audit event, persisted draft, absence of a numbering allocation and subsequent idempotent issuance. No server-level MySQL privileges were required for the fault.
- The Quotation, document Settings, Phase 9C and Phase 16 provisioning blockers cleared after assigning each test its own phase-specific schema. The Settings browser suite preserved 21 layouts, six responsive catalog filter layouts, keyboard interactions on Leads, Deals and Users, and a persisted Settings change.
- The commercial and Phase 11.1 anonymous pages exposed a frontend authentication-context regression. The browser reruns each passed all three scenarios with the corrected frontend. The Phase 11.1 selector also now uses associated labels. Phase 14 Support passed all four cases with explicit tracking response and same-origin link checks.

The four scope-blocked cases cover payment restrictions including optional Project commencement, gateway simulation isolation, the bundled Phase 13 payment operations regression that changes simulation policy, and public browser demo payment attempts. The final campaign left all of these settings disabled.
