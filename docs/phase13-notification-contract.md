# Phase 15 payment notification handoff

Phase 13 allows an authorized employee to prepare a reminder for an issued, outstanding invoice. It reads the current balance from the payment ledger, verifies invoice and Client scope, records the recipient and prepared content, and logs the actor and invoice. A manual Email action uses the configured private mail transport and records its delivery result. WhatsApp preparation returns a link for manual sending.

A future notification worker should use the existing session and financial authorization rules for interactive actions, and a separately authorized service identity for scheduled jobs. Before delivery, recheck the invoice state, outstanding amount, recipient preference and applicable scope. Use a durable deduplication key per invoice, scheduled rule, occurrence and channel. Record delivery attempts without exposing recipient contacts, public capability tokens or financial payloads in infrastructure logs. A delivery retry must preserve the financial ledger and distinguish pending, sent and failed attempts.

Phase 13 ships manual actions only. Scheduling, automatic dispatch, notification preferences and provider integration require separate implementation and approval.
