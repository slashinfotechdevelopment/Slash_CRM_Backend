# Phase 17.4 Dashboard transaction acquisition and shared-IP load

## Recorded behavior

The earlier 50-employee burst returned 142 HTTP 200s and eight HTTP 400s across 150 requests. The receipt records the aggregate status counts, a p95 of 2,287.61 ms, 10 connections before and after the burst, and the workload assertion. It has no per-failure URL, response body, correlation ID or Prisma code. The exact distribution and the database exception for each HTTP 400 are unresolved historical details. The three tested routes were `GET /api/insights/dashboard/my-work?period=this-month`, `GET /api/auth/me`, and `GET /api/insights/dashboard/sales?period=this-month`. The two Dashboard routes run the affected transaction. The restricted workspace retains the original burst as `evidence/runtime-rehearsal-before-pool-wait.json`.

The evidence supports a short Dashboard transaction-start deadline under a busy connection pool as the working diagnosis. The pinned Prisma client defaults to 2,000 ms when a caller omits `maxWait`. The initial burst approached that interval, the application account held the configured 10 connections, and the repeat completed after extending the Dashboard wait with the same pool size. Those observations identify a plausible mechanism and establish the improvement in the repeat. They leave individual error attribution and time spent waiting for each connection unverified. The installed client can raise `P2028` with the safe text “Transaction API error: Unable to start a transaction in the given time.” Its error reference separately identifies driver-pool acquisition timeout as `P2024`. [Prisma transaction options](https://www.prisma.io/docs/orm/v6/prisma-client/queries/transactions#transaction-options) · [Prisma error reference](https://docs.prisma.io/docs/orm/reference/error-reference)

The existing exception filter mapped remaining known Prisma errors to HTTP 400 with the generic message “A database validation error occurred while processing this request.” That fallback can disguise an infrastructure acquisition or transaction-start failure as bad input. It explains the HTTP classification if the suspected Prisma error occurred. The historical receipt cannot establish the returned message. The candidate records selected safe database codes separately from the customer-facing response. Independent QA should correlate route, correlation ID, Prisma code, timed pool checkout and HTTP classification before deciding on any API status change.

## Exact source and configuration differences

`src/modules/insights/services/dashboard.service.ts` sets `maxWait: 5000` on the Dashboard section read's interactive transaction. Before that change this call inherited the 2,000 ms Prisma default. It still uses `RepeatableRead` and the same 25,000 ms transaction execution timeout. The acquisition change applies to Dashboard section reads. It does not add retries or change the controller, business queries, writes, isolation, or transaction execution limit.

`src/common/filters/http-exception.filter.ts` and `src/common/config/request-logging.config.ts` provide the safe error classification and correlation evidence discussed above. `src/database/prisma.service.ts` contains the separate Phase 17.4 database lifecycle and production settings. During both Windows bursts the pool limit was 10 and the driver's acquisition and connection deadlines were 10 seconds. The production reference defaults the pool to 10 and the driver acquisition and connection deadlines to five seconds, with explicit validated configuration. The 5,000 ms Dashboard setting allows a longer wait for transaction start. It does not reduce contention or grow the shared pool.

## Accepted burst

The guarded fixture added 50 active synthetic Sales employees to a disposable database with 39 applied migrations and the standard reference fixtures. The receipt has no full per-table dataset cardinalities. All 50 employees authenticated via synthetic OTP delivery on one loopback IP. Each employee made one request to each listed route in order while the employees ran concurrently. No unrelated seed data or production workload was used.

| Employees | Successful requests | Unexpected 429 / 5xx | Duration | Requests/s | p50 | p95 | p99 |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 30/30 | 0 / 0 | 1.856 s | 16.16 | 0.581 s | 1.157 s | 1.163 s |
| 25 | 75/75 | 0 / 0 | 2.798 s | 26.81 | 0.751 s | 1.350 s | 1.358 s |
| 50 | 150/150 | 0 / 0 | 6.295 s | 23.83 | 1.442 s | 3.446 s | 3.564 s |

The deliberate abuse probe produced HTTP 429 and a 60-second Retry-After for one employee while another employee received HTTP 200. Refresh rotation returned 200 and replay returned 401. The Windows 10 Pro host used Node v26.13.0 and an Intel Core i5-6500 with four cores and about 7.9 GiB of installed memory, as rechecked at sealing. The candidate process peaked at 352 MiB RSS, 213 MiB heap, 4.11 CPU-seconds in a one-second sample, and 67.8 ms sampled p95 event-loop delay. The 50-employee stage began with about 2.97 GiB free and added 9,500 database statement events. Its elapsed p95 exceeded the earlier 50-employee stage's p95. This is burst evidence on the development host. Test sustained mixed traffic and checkout contention independently on the target production profile.

The final burst's recorded tool output and implementation report supplied the accepted metrics. The outage-only rehearsal later reused the runtime receipt filename. The separate sealing receipt preserves the accepted tool output as derived evidence alongside the original aggregate failure receipt and the separate outage receipt.
