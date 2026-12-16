# Phase 15 Contract — Payment & Financial Notification Event Triggers

## Event Boundaries for Notifications & Reminders

Phase 13 persists manual reminder records in `payment_reminders` (`EMAIL` / `WHATSAPP`) and audit events in `audit_logs` (`module = 'payments'`). Phase 15 automated notifications must subscribe to finalized domain states without mutating financial balances:

- **Eligible trigger events**:
  - `PAYMENT_CONFIRMED` -> Dispatch Receipt / GST Receipt Voucher link (`receipt_shares`)
  - `CHEQUE_BOUNCED` / `PAYMENT_REVERSED` -> Internal Finance alert + optional Client notice
  - `REFUND_DISBURSED` -> Dispatch Refund Voucher (`REFUND_VOUCHER`) / refund confirmation
  - `INVOICE_OVERDUE` -> Scheduled overdue reminder using `PaymentAllocationsService.balancesMap` (never send for settled/credited invoices)
  - `STIPEND_DISBURSED` -> Intern payout confirmation notice
- **Guardrails**:
  - Never expose raw share tokens or bank account secrets in notification logs or error diagnostics.
  - Exclude all `is_simulated = true` (`payment_gateway_intents` / `attempts` / `events`) from customer financial notifications.
