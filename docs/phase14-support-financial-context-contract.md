# Phase 14 Contract — Support Tickets Financial Context Boundary

## Read-Only Financial Context for Support

Phase 14 Support Tickets may consume read-only client/agreement/invoice/payment summaries through scoped server-side services (`PaymentReadsService.related` and `PaymentAllocationsService.balancesMap`):

- **Allowed read projections**:
  - Client `outstanding`, `unallocatedAdvanceCredit`, `confirmedTotal`, `refundedTotal`, and `reversedTotal`
  - Invoice `paymentStatus` (`UNPAID`, `PARTIALLY_PAID`, `PAID`), `paid`, `credited`, and `outstanding`
  - Official receipt/voucher numbers and status (`PAYMENT_RECEIPT`, `RECEIPT_VOUCHER`, `REFUND_VOUCHER`)
  - Dispute status (`OPEN`, `WON`, `LOST`)
- **Prohibited mutations**:
  - Support ticket workflows must NOT directly confirm, approve, allocate, refund, reverse, or override `payment_records`, `payment_allocations`, `payment_refunds`, `payment_reversals`, or `operational_payment_overrides`.
  - Any billing/payment dispute resolution triggered from Support must route through Finance-authorized endpoints holding `payments.refund` / `payments.reverse` / `payments.approve`.
- **Authorization**:
  - Support agents require explicit `payments.view` + `clients.view` data scopes; explicit `DENY` overrides remain binding.
