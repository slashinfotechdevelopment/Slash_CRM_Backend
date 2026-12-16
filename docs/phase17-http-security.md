# Browser origins and API documentation

Set `SLASH_CORS_TRUSTED_ORIGINS` to the comma-separated origins served by the CRM frontend when it uses a different origin from the API. An origin contains a scheme, hostname and optional port. Each entry is checked at startup. A single trailing slash and explicit default ports are normalized. Paths, credentials, queries, fragments, wildcards, malformed addresses and empty list entries fail startup. Production accepts only HTTPS entries.

The Windows development launcher sets `http://localhost:5173,http://127.0.0.1:5173` when the operator has supplied neither a process setting nor a line in the local environment file. Add the exact LAN frontend origin explicitly if LAN browser access is needed. Start through `ops/Start-SlashDevelopment.ps1` for normal Windows development and the existing DPAPI custody. Configure the same explicit local origins in the environment when starting development directly.

An absent or blank allowlist disables cross-origin browser access. A same-origin reverse proxy and clients that omit Origin continue to use the API. An unlisted or malformed Origin receives no access-control allow header. Trusted browser preflights support GET, HEAD, POST, PUT, PATCH, DELETE and OPTIONS with Authorization, Content-Type and Accept. CRM browser sessions send bearer access tokens in Authorization and refresh tokens in JSON. There is no cookie credential transport for these flows. Authentication and authorization still apply normally.

Production Swagger UI and raw specification routes require `SLASH_API_DOCS_ENABLED=true`. The setting defaults to enabled in development and disabled in production. Use explicit `false` to disable it in any environment. When enabled, limit access at the deployment boundary to the intended audience. Swagger authorization is kept in the current page session. Authentication responses carry a private no-store cache policy.

The main Express instance uses its default untrusted-proxy setting. Deployments behind a reverse proxy must establish an explicit trusted-hop policy before forwarding client IP identity to the application. The process-local throttler state needs shared storage or coordinated gateway enforcement before scaling to multiple instances.

## Initial installation

Production requires explicit process-level authorization for initial Super Admin setup. Set
`SLASH_ENABLE_ADMIN_BOOTSTRAP=true` only during the controlled first-account workflow on a
restricted listener. Complete the existing email verification and remove the setting afterward.
The application rejects duplicate bootstrap attempts while the protected account exists.
Development retains its existing local setup flow. OTP delivery uses private SMTP logging.

## Independent QA correction

`POST /api/auth/send-otp` returns HTTP 200 with the same message for every syntactically valid request admitted by the endpoint throttle. Request handling persists the same encrypted dispatch intent for any address. Account eligibility, the 60-second account resend restriction, and SMTP delivery run after persistence in the auth worker. The worker acknowledges delivery only after SMTP acceptance, leases jobs for recovery after interruption, and retries transient errors with the original challenge. Expired or ineligible requests are removed. Configure `SLASH_OTP_QUEUE_ROOT` as a private writable directory for the runtime identity, outside public media and any served directory.

`POST /api/auth/verify-otp` returns HTTP 401 with `Invalid or expired verification code.` for unsuccessful attempts. Failures share a minimum response window. Attempt counting, expiry, locking and one-time authenticated consumption remain server-side. A verified email is still required for login. Initial verification and protected bootstrap remain available. Both endpoints retain private no-store behavior. The independent endpoint-wide throttle may still return HTTP 429 regardless of eligibility. Malformed input remains subject to validation.

`JWT_SECRET` and `OTP_HMAC_SECRET` are both required. Supply separately generated hexadecimal values of at least 32 random bytes at runtime. Use the [controlled authentication rotation](phase17-authentication-rotation.md) when replacing the prior key and invalidating older sessions and challenges. Keep Settings encryption configuration in its existing separate custody.
