# Phase 13 payment extension contract

Phase 12 deployed to development on 1 December 2026. The cutover created no live billing obligations, invoices, or official document numbers. Any future payment implementation requires separate authorization. [Phase 12 development closure](./phase12-development-closure.md)

Use an issued billing document's immutable ID and financial hash as the source reference for any future settlement. Preserve its official number, kind, original document link, Client, seller GST registration, frozen value and taxes, configuration and approval evidence. Reconcile exact decimal totals using the document's explicit rounding adjustment.

| Phase 12 record | Phase 13 input |
| --- | --- |
| Billable agreement and immutable claim lines | Agreement and source eligibility, currency, tax provenance, confirmed advance and final obligations |
| Issued Tax Invoice or Bill of Supply | Receivable document baseline and the original integration and issue references |
| Proforma or advance payment request | Commercial context or expected advance, with zero received and zero statutory invoice value |
| Statutory Credit or Debit Note | Distinct official adjustment document, line allocation and original invoice reference |
| Commercial-only credit | Commercial reduction with GST unchanged |
| Work Log usage and stipend obligations | Separate operational evidence with no customer settlement entries |

Use a separate append-only payment, receipt and allocation ledger. Idempotency keys should be unique within the authorized provider or manual payment operation. Lock agreement and invoice identities in stable order before recording financial allocations, and preserve independent permissions for recording, verifying, applying, refunding and reversing money. The account destination and payer evidence must be scoped to the correct Client and legal registration.

A verified receipt records actual money and its value date independently from its allocations. An advance receipt and receipt voucher have their own identity and numbering. Determine advance GST timing and tax treatment using the actual receipt facts. Link advance application to the original receipt liability, each invoice allocation and any applicable GST references. Partial and consolidated applications must reconcile in exact INR paise and respect remaining unapplied amounts. Prevent double application and duplicate taxation across receipt, invoice and final allocation.

Calculate outstanding and settled amounts from issued financial documents and finalized allocations when Phase 13 is authorized. Preserve the original invoice and payment events through refunds, receipt cancellation and reversals and represent changes as separately authorized, linked events. Settlement and stipend disbursement require separate grants, workflows and accounting decisions.
