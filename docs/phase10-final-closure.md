# Phase 10 final development closure

30 November 2026. Phase 10 is closed for development. Phase 10.2 was deployed to `localhost:3306/slash_infotech_crm`. The existing Windows launcher restarted the API on port 5000. The web application restarted on port 5173. Both returned HTTP 200. Phase 11 remains outside this release.

## Release and QA

- Verified every approved candidate entry. The original 74-file manifest SHA-256 is `010e6c5eefab0c94029734d475f7b26e9ac3439aa691dba869e23a0dce16bed1`. The final release manifest SHA-256 is `7ac7642b1b23730609bc2dec49f18d6a55e74ccd5bddb1c2c77d9a952b58d5b0`. The active repositories match the release manifest. The longest changed maintained files are 216 backend lines and 294 frontend lines.
- Fixed the browser cleanup deadline and redacted commercial exception logs, including case variants of public API paths. Added tests for the shared render slots, deadline shutdown, expired lease recovery, stale render writes, explicit DENY, attachment capabilities and revocation, stale consent after approver eligibility changes, and write restrictions after acceptance.
- Frontend ESLint passed on all 26 changed TypeScript paths. The backend reproduced the independent QA count of 51 production-source warnings. The release has 49 inherited production-source warnings and 22 inherited test warnings. Two unused-binding warnings were removed. The release introduced zero warnings or errors.
- Installed the 21 packages required by the reviewed Puppeteer Core lockfile change offline, regenerated Prisma Client 7.10.1, and built both repositories. The isolated E2E web bundle was built from the released frontend.

## Backup, migration and preservation

| Check | Result |
| --- | --- |
| Fresh consistent backup | `pre-phase102-development.sql`, 4,818,463 bytes, recorded at 2026-11-30 10:09:52.336 UTC |
| Backup SHA-256 | `b109717a2c1fe506d68363bc384cb0f7243241c056b51621883f43080a80adcd` |
| Verified isolated restoration | `slash_legacy_test_phase102_upgrade_d49437875f` |
| Sole applied migration | `20261130120000_add_commercial_documents` |
| Migration SHA-256 | `f57104b9c386a376219f6ea22eefa873c1567fc9133d5a5c5ffb572597442aa5` |
| Final history | 29 successful, one historical rollback, zero failed or pending |
| Schema | 105 business tables and 106 total tables. All 28 historical migration checksums match |
| Original records | All 93 table fingerprints and 15 Deal snapshots matched before permission provisioning. Quotation and revision counts were zero. The six existing Media files matched their recorded checksums and scan states |
| Permission provisioning | 17 definitions added, 215 total. Second execution added zero. All 497 role grants, zero direct grants, 36 role assignments and 39 department memberships were preserved |
| Accounts and Settings | 39 identities, 10 roles, five retired identities, the protected Super Admin, and all Organization, Financial and Document Settings were preserved. Existing SMTP settings and DPAPI key custody were verified |

The 12 exact new table names are `commercial_attachments`, `commercial_communications`, `commercial_documents`, `commercial_links`, `customer_responses`, `document_template_defaults`, `document_template_versions`, `document_templates`, `proposal_revisions`, `proposals`, `quotation_acceptances` and `quotation_selection_requests`. MySQL verified 36 restrictive foreign keys, three enforced ownership and readiness checks, and independent unique keys on `quotation_acceptances.quotation_id`, `revision_id`, `document_id` and nullable `deal_id`, in addition to the primary key.

## Live and isolated verification

- Live application verification used the existing development OTP flow for the protected administrator and an existing authorized employee. It checked 35 distinct API paths and 10 web routes, including Users and permissions, Attendance, Leave, Tasks, Clients, Leads, Deals, Catalog, Settings, Quotation list and editor, Pending Approvals, approval rules, Proposal list and editor, Document Templates, client/deal summaries, and the public unavailable-link page.
- A read-only commercial preview recalculated INR 125.00, invalid input returned the shared normalized error, and a template preview returned a 43,654-byte PDF. Detail endpoints returned 404 for absent commercial records. The isolated workflows exercise populated detail views.
- Public invalid input and token checks passed. Synthetic credentials submitted in a body and query never appeared in API or web logs or responses. The development frontend connects directly to the API. Public rendering uses no third-party assets or staff credentials. Authorized link creation and WhatsApp preparation return the bearer link for staff sharing. Email history and responses expose operational metadata.
- All live business fingerprints still matched the post-deployment baseline after smoke verification. Only OTP, session and audit records changed. Quotations, revisions, Proposals, acceptances, links, communication rows, numbering policies and official allocations remained at zero.
- The release gate passed three renderer unit tests and six isolated API tests on the restored database.
- The released source passed all nine final isolated E2E tests, including three browser workflows covering quotation issuance through customer acceptance, Proposal drafting through secure sharing, and template preview through publication and activation. The API tests covered historical PDF preservation after a new template version, concurrent Deal acceptance, manual evidence, revocation and expiry, render failure and retry, confidentiality, the SMTP fixture, and fail-closed uploads. Browser checks ran at 1366, 768 and 390 pixels. Final inspection found zero leftover Puppeteer Chrome processes.
- Final verification completed at 15:53 IST. The active release took about 21 minutes from staging. The elapsed interval from the first timestamped preflight was about 119 minutes, including the interval before release staging.

## Commercial lifecycle and operations

Quotations keep a base number with distinct revisions. Draft calculations and PDFs consume no official number. Issuance requires current approval coverage and freezes the selected commercial details. A replacement supersedes the prior issued revision and invalidates its links. Acceptance rechecks expiry and current approver eligibility. A changed optional-item selection can require independent reapproval and fresh customer confirmation. Accepted terms are immutable, and ordinary staff actions cannot cancel, edit or supersede the accepted quotation.

Proposals have independent numbering and revision history. They can reference a scoped Client, Deal or exact quotation revision. Quotation amounts on Proposals are illustrative. Published template versions are immutable, and PDF download uses the version and snapshot linked at issuance.

Private PDF bytes and SHA-256 are stored in MySQL. Windows Chrome 158.0.8127.37 is used through Puppeteer Core 25.18.1 with its sandbox, JavaScript disabled, and requests limited to the verified embedded image. Drafts, issued documents and retries share two render slots per API process. A 55-second deadline aborts stuck browser processes. The 90-second database lease can be reclaimed, and a stale worker cannot replace finalized bytes. PDF output is capped at 12 MiB. MySQL reported a 64 MiB packet limit. Retrying uses the same official number and revision.

`SLASH_PUBLIC_DOCUMENT_ORIGIN=http://localhost:5173` is the only development environment setting changed. It generates local testing links. The application stores SHA-256 hashes of random 32-byte tokens and checks exact revision, capability, validity and revocation on each request. Future proxy logging must exclude request bodies, token-bearing URLs, and authorized link response payloads.

Published template and Proposal actions and commercial document access use scoped permissions and explicit DENY. The 17 capabilities are `document_templates.{view,update,publish,archive}`, `proposals.{view,create,update,issue,revise,cancel}`, `commercial_documents.{preview,download,share,manage_links}` and `quotations.{record_acceptance,view_acceptance,review_responses}`.

Email retains `SENDING`, `SMTP_ACCEPTED` and `FAILED`. SMTP acceptance is the server's acknowledgment. An interruption or transport failure can leave the delivery outcome uncertain. Confirm it against mail-server evidence before retrying, since an earlier message may already have been delivered. WhatsApp records `SHARE_PREPARED` for manual sharing. Email mutation checks used an isolated SMTP fixture.

ClamAV remains deferred. Uploaded Proposal attachments and manually recorded evidence fail closed while the scanner is unavailable. The deployment leaves document numbering policies empty. An authorized administrator can configure applicable numbering and assign commercial grants through normal Settings and permission workflows.

## Downstream accepted agreement

Use `quotation_acceptances.id` as the durable agreement reference. The immutable snapshot is the commercial source of truth for future Project and Billing work.

| Required value | Exact source |
| --- | --- |
| Acceptance and revision identity | `quotation_acceptances.id`, `quotation_id`, `revision_id`, and `document_id`. Display labels are `acceptedSnapshot.configuration.number` and `.revision` |
| Optional Deal and Client | `quotation_acceptances.deal_id` is nullable. Join `quotations.id = quotation_acceptances.quotation_id` for `quotations.client_id` |
| Selected commercial items | `acceptedSnapshot.configuration.items[]` holds the accepted lines and exact keys. `selectedOptionalKeys[]` identifies selected add-ons |
| Amounts and GST | `configuration.currency` and `.totals.{gross,itemDiscount,overallDiscount,net,tax,grandTotal}`. Each item carries `.amounts` and `.gst[]{kind,rate,amount}`. Amounts are decimal strings |
| Payment obligations | `configuration.payment.{advance,final}` and `configuration.terms.final` and `.configured` |
| Snapshot and evidence | `accepted_snapshot`, exposed as `acceptedSnapshot`, contains `configuration`, `approval` and `evidence`. `accepted_hash` identifies the canonical accepted snapshot |
| Terms and issued document | `terms_hash` pins the issued terms and `document_hash` pins the immutable issued PDF |

Future Project and Billing operations consume this agreement as accepted. Recalculating from drafts, current catalog prices, tax settings or a mutable Deal confirmation would alter the agreement. The released workflows leave project and billing creation for a separately approved phase.

The private release evidence, recovery copies, backup, final source manifest, logs, test artifacts and verification scripts are retained under `C:\Users\Slash\AppData\Local\Temp\slash-phase102-release-ff0cc8aa749f`. [Phase 10.1 deployment closure](./phase101-development-closure.md) · [Phase 10.2 implementation evidence](./phase102-implementation-report.md) · [Recovery runbook](./recovery-runbook.md)
