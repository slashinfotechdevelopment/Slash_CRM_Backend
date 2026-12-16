# Phase 13.2 — Provider-Neutral Payment Gateway & Razorpay Adapter Contract

## Current State

- **Live Gateway**: Disabled and fail-closed (`liveEnabled: false` enforced in `payment_policy` update validation and SQL constraints).
- **Demo simulation** is disabled by default and allowed only in development and test. Intent creation and public execution also enforce the environment gate. Simulation records stay in the intent, attempt and event tables. Payment, voucher, GST, outstanding, restriction, reconciliation and stipend balances use the actual financial ledger.
- **Checkout capabilities** use digest-only storage, expiry and revocation. The API verifies the eligible document and caps the checkout amount, including Advance Requests. Public responses use private cache, referrer and indexing headers. Public links and provider material are sensitive diagnostic data.

## Prohibited Sensitive Data

Slash CRM never collects, accepts, logs, or stores:
- Card PAN / card numbers, CVV/CVC, card expiry dates
- UPI PIN / MPIN / OTP values

The public checkout simulator (`POST /api/public/documents/billing/checkout/simulate`) explicitly rejects payloads containing any prohibited field.

## Future Live Razorpay Activation Requirements

Before enabling live Razorpay settlement in a future release:
1. Provision `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` via secure runtime secrets (never hardcoded or committed).
2. Implement `PaymentGatewayAdapter` (`createOrder`, `verifySignature`, `verifyWebhookSignature`) with constant-time HMAC-SHA256 verification over raw webhook request bytes and idempotent `provider_event_id` deduplication.
3. Map verified `payment.captured` webhooks to an idempotent `PaymentRecord` creation + confirmation (`operationKey = sha256(provider + ':' + providerPaymentId)`) inside `billingLock` -> `paymentLock` without bypassing financial period locks or duplicate reference guards.
