# Phase 17.4 request limits

Phase 17.3 measured 12 HTTP 429 responses at 50 concurrent virtual users. The initial global guard grouped by client IP and controller method before local JWT verification. All nine Dashboard sections shared one controller method. The failed requests establish quota contention. Processing capacity still requires a representative sustained workload.

The candidate checks aggregate process and network volume before JWT verification. For routes whose existing metadata requires the JWT guard, it then verifies the JWT, live session and active employee account using that guard. The result is held for just this request, so the existing local guard and permission checks reuse the same principal without duplicate DB lookups. Quotas use the verified user ID across all sessions. A missing, invalid, expired or revoked token and a disabled account use the anonymous quota. Public routes keep public treatment even when the client sends an authorization header. Request headers, body, queries and sessions cannot supply quota identity.

| Per 60-second rolling window | Quota and key |
| --- | --- |
| Process aggregate | 12,000 matched Nest HTTP requests across all clients |
| Network aggregate | 6,000 requests per validated client IP or IPv6 /64 |
| Anonymous aggregate | 120 unauthenticated requests per validated client network |
| Verified employee aggregate | 300 requests per verified employee across routes and sessions |
| Default handler | 100 per verified employee or public network |
| Dashboard section | 40 per employee per section. All unsupported section names share one counter. Anonymous requests share one handler key. |
| Management reports | 30 per employee per matching report handler |
| CSV/XLSX/PDF exports and render | 8 per employee per matching export, PDF or render handler |
| Multipart upload and upload scanning actions | 8 per employee per annotated handler. Public Support multipart upload remains scoped by IP at 8. |
| Search and lookup | 90 per employee per matching search, lookup or option handler |
| Bulk and imports | 8 per employee per matching bulk or import handler |
| Billing and Payments state changes | 30 per employee per financial write handler, lowered where another specific policy applies |
| Send OTP, verify OTP and refresh | 30, 40 and 100 respectively, per validated client network. The database resend, attempt, expiry and replay protections remain authoritative. |
| Public Lead | Existing 10 per validated client network per handler |
| Public documents and billing | Existing 45 for commercial and billing reads, 12 for commercial acceptance and covered response handlers, 15 for the existing lower payment action |
| Public Support | Existing 35 per read handler and 12 for a customer response, with separate 8 upload quota |
| Development bootstrap | 8 per validated client network. Production bootstrap remains disabled. |

Explicit existing handler limits continue to apply. Finer operation policies cap verified handlers using static route metadata. The nine section labels come from the existing Dashboard contract. Quotas use server-side identifiers and time-to-recovery values. A blocked request receives the common 429 response and Retry-After seconds. Success headers retain the existing rate-limit names. Network protection relies on Express proxy resolution with explicitly validated addresses and IPv6 normalization. Nginx overwrites untrusted forwarding headers and only the loopback backend listener is used in production. [Express proxy documentation](https://expressjs.com/guide/behind-proxies/) · [Nest throttler documentation](https://docs.nestjs.com/security/rate-limiting)

Defaults reflect the prior 50-user burst, independent Dashboard section reads, bounded employee navigation, and the greater resource costs of exports, sessions, uploads and financial mutations. The network ceiling leaves room for shared-office traffic without creating an unlimited path into authentication and MySQL. Review real limits with the sustained host test in the operations runbook.

The process-local storage has a hard 65,536-key ceiling with rolling history and expiry sweeping. It fails closed for new keys at capacity. A restart clears the counters. This reference supports one application process. Before operating multiple instances, implement and test an approved shared atomic counter store with equivalent TTL, cap, retry and failure semantics. Redis or another infrastructure component requires a separate decision.
