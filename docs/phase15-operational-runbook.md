# Phase 15 notification operations

## Activation and shutdown

Keep `SLASH_NOTIFICATIONS_WORKER` and `SLASH_NOTIFICATIONS_EMAIL` unset for initial deployment. Processing, external email and retention default to disabled in database policy. Review and grant each required permission separately. Configure one narrow active rule in an isolated environment and verify inbox delivery before enabling processing for intended recipients.

Start the service using the existing development launcher when deployment has its own approval. Set the worker environment flag and enable background processing through the channel configuration API or page to begin evaluation. External SMTP also needs the separate email environment flag and email policy. Review queue history and send readiness before enabling either. Existing OTP and authorized direct email have their original configuration.

To stop claiming new work, pause processing or the affected channel in policy. Disable the relevant environment flag and restart through the existing launcher to persist the shutdown. A message already in progress can still be accepted. Check its outcome through scoped delivery history.

## Queue and reminders

The first activation establishes a lower event bound. Standard ingestion processes a rolling 24-hour window, bounded batches and ordered Support events. Delayed deliveries expire after seven days. Historical events are never bulk-enqueued automatically.

The worker leases a delivery under an atomic indexed claim. A stale worker cannot settle a new lease. Expiry before sending returns a job to the queue. Expiry after the worker starts an external send preserves an uncertain outcome for review. A known transient failure retries with exponential delay and stops at the configured attempt limit.

Check SMTP provider evidence before requeuing an uncertain send. Only requeue when external acceptance has been ruled out and authorization still applies. Enter a concise reason without private message content, links or credentials. The recipient and source are checked again before delivery.

Reminders scan a rolling 15-minute interval with an advancing checkpoint. They use organization local wall time for date-based business fields and UTC for timestamps. The rule version, source identity, due time and recurrence ordinal identify each occurrence. Before-due rules run once. Overdue rules have bounded recurrence. A record becoming ineligible or changing its anchor suppresses outstanding reminder deliveries.

## Retention

Use the preview to check eligible terminal deliveries before enabling cleanup. The worker scrubs at most 100 eligible rows per pass, removes eligible attempt detail and retains the deduplication key. It preserves pending, scheduled, processing, retryable, uncertain and failed deliveries, original business events and audit history. An unread in-app delivery remains eligible for the inbox until read or archived.
