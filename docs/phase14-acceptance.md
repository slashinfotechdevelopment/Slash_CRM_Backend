# Phase 14 Basic Support V1 acceptance

The API and browser suites exercise the private candidate against a guarded isolated upgrade database. See the verification report for the run results and exact coverage. [Verification](./phase14-verification.md)

| # | Requirement | Implementation and verification |
| --- | --- | --- |
| 1 | Customer and internal support tickets. | Both ticket types persist with their corresponding requester rules. API tests create both types and reject a Contact linked to a different Client. |
| 2 | Employee-created tickets with automatic numbering. | The centralized TICKET kind allocates numbers inside the creation transaction. Concurrent employee retries return one ticket and one allocation. Different tickets receive different numbers. |
| 3 | Validated existing CRM module relationships. | Reference foreign keys preserve existing records and exact quotation revisions. API tests accept a matching Deal and offering, reject a cross-Client Deal and a second primary context, and hide a reference after a source permission denial. |
| 4 | Configurable categories, subcategories and priorities. | Support Settings manages stable masters, parent validation, labels and ordering. The API fixture creates each master and the browser updates the persisted catalogue. |
| 5 | Manual department and employee assignment. | Assignment and reassignment check an active department and employee eligibility. API tests reject an ineligible destination and stale version. The staff browser assigns a new ticket. |
| 6 | Controlled ticket lifecycle and status history. | An explicit transition map serializes writes and records immutable events. API checks cover invalid transitions, required reasons and status history. |
| 7 | Public replies and private internal notes. | Staff use separate write permissions and immutable visibility. The public track test excludes the private message. The browser verifies literal markup in a private note. |
| 8 | Secure document and image attachments. | The shared Media service validates files and scan results, and downloads recheck the ticket and message. The API suite checks disabled and failed scanning, clean fixture uploads and private/public download boundaries. |
| 9 | Existing Task and WorkLog integration. | Task creation and attribution use the existing Task transaction. The API suite rejects attribution to two tickets and shows existing work through Work Log permissions. The internal browser workflow verifies recorded work. |
| 10 | Secure customer submission and tracking links. | Both link types have opaque tokens, hashed storage, expiry and revocation. API tests exercise concurrent identical submission, incompatible capabilities, expiry and revocation. The customer browser uses both links. |
| 11 | Resolution, closure and reopening with history. | Employee resolution and closure and customer confirmation and reopening are persisted. API tests check the lifecycle event trail. Staff and public browser workflows check the resulting ticket status. |
| 12 | Basic support dashboard and reports. | Scoped counts and elapsed durations are read from storage. API tests compare scoped totals and run CSV and XLSX exports. Browser checks cover the overview, register and CSV download. |
| 13 | Responsive authenticated and public web interfaces. | Staff work through the existing CRM shell. Public customers use separate routes. Browser workflows exercise 1366, 768 and 390 px viewports. |
| 14 | Dynamic permissions, confidentiality and transactional audit. | Existing dynamic scopes and explicit denies gate ticket and linked-record access. Tests check unauthorized actions, export DENY, private attachment isolation and the transactional event/audit relationship. Migration verification checks old grants and protected-account data. |
| 15 | Phase 15 notification integration foundation. | Stable ticket events are written transactionally with actor, timestamp and references. Concurrent creation retry tests prove single issuance. Event and audit persistence are checked through assignment, conversation and lifecycle operations. |

The focused suite exercises Deal and service-offering examples. The remaining reference kinds are implemented using their existing scope services and foreign keys. Independent QA can exercise additional combinations. ClamAV operation remains deferred. [Phase 15 event contract](./phase15-notification-extension-contract.md)
