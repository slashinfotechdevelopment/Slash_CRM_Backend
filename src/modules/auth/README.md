# Authentication

OTP sign-in, protected bootstrap, access tokens and rotating sessions.

Sign-in, session and profile services share the OTP and session contracts. JwtAuthGuard authenticates an active protected-admin or employee identity. CurrentUser exposes the signed-in actor.

## Files and folders

| Responsibility | Files |
| --- | --- |
| HTTP request validation and responses | [`controllers/auth.controller.ts`](controllers/auth.controller.ts) |
| Native NestJS request metadata | [`decorators/current-user.decorator.ts`](decorators/current-user.decorator.ts), [`decorators/public.decorator.ts`](decorators/public.decorator.ts) |
| Validated request contracts | [`dto/bootstrap-super-admin.dto.ts`](dto/bootstrap-super-admin.dto.ts), [`dto/refresh-token.dto.ts`](dto/refresh-token.dto.ts), [`dto/send-otp.dto.ts`](dto/send-otp.dto.ts), [`dto/verify-otp.dto.ts`](dto/verify-otp.dto.ts) |
| Native authorization or readiness checks | [`guards/jwt-auth.guard.ts`](guards/jwt-auth.guard.ts) |
| Nest module registration, controller order and exports | [`auth.module.ts`](auth.module.ts) |
| Route and permission declarations | [`routes/auth.routes.ts`](routes/auth.routes.ts) |
| Business workflows and authorization | [`services/auth-profile.service.ts`](services/auth-profile.service.ts), [`services/auth-session.service.ts`](services/auth-session.service.ts), [`services/auth-sign-in.service.ts`](services/auth-sign-in.service.ts), [`services/otp.service.ts`](services/otp.service.ts) |
| Shared type contracts | [`types/auth-session.types.ts`](types/auth-session.types.ts) |
| Reusable validation, projection or computation | [`utils/auth-eligibility.util.ts`](utils/auth-eligibility.util.ts), [`utils/auth-test-fixture.util.ts`](utils/auth-test-fixture.util.ts), [`utils/otp-email.util.ts`](utils/otp-email.util.ts), [`utils/auth-token.util.ts`](utils/auth-token.util.ts) |

## Routes and permissions

The route table follows Nest registration order. Entries with service scope use the feature’s authorization policy. Each linked handler is the entry point.

| Method | Path | Authorization | Controller method |
| --- | --- | --- | --- |
| POST | `/api/auth/bootstrap-super-admin` | Public or pre-authentication workflow checks | [`AuthController.bootstrapSuperAdmin`](controllers/auth.controller.ts#L40) |
| POST | `/api/auth/send-otp` | Public or pre-authentication workflow checks | [`AuthController.sendOtp`](controllers/auth.controller.ts#L74) |
| POST | `/api/auth/verify-otp` | Public or pre-authentication workflow checks | [`AuthController.verifyOtp`](controllers/auth.controller.ts#L102) |
| POST | `/api/auth/refresh` | Public or pre-authentication workflow checks | [`AuthController.refresh`](controllers/auth.controller.ts#L131) |
| POST | `/api/auth/logout` | Authenticated actor and applicable service scope | [`AuthController.logout`](controllers/auth.controller.ts#L160) |
| POST | `/api/auth/logout-all` | Authenticated actor and applicable service scope | [`AuthController.logoutAll`](controllers/auth.controller.ts#L189) |
| GET | `/api/auth/me` | Authenticated actor and applicable service scope | [`AuthController.getMe`](controllers/auth.controller.ts#L213) |

## Imports and exports

**AuthModule** imports `DatabaseModule`, `EmailModule`, `AuditModule`, `CommonServicesModule`, `TaskTimerAutoPauseModule`, `JwtModule` and exports `AuthSignInService`, `AuthSessionService`, `AuthProfileService`, `OtpService`, `JwtAuthGuard`, `JwtModule`.

## Transactions and locking

Preserve session expiry, rotation and revocation, OTP cooldown, bootstrap uniqueness and timer pause side effects. Do not log credentials or raw tokens.

## Tests

- Existing unit suites include [`auth.controller.spec.ts`](auth.controller.spec.ts), [`auth.service.spec.ts`](auth.service.spec.ts), [`services/otp.service.spec.ts`](services/otp.service.spec.ts).
- Relevant guarded suites include [`auth-otp.e2e-spec.ts`](../../../test/auth-otp.e2e-spec.ts), [`demo-data-smoke.e2e-spec.ts`](../../../test/demo-data-smoke.e2e-spec.ts).
- Use the guarded harness for suites that connect to MySQL. Verify the test database and migration ledger first. See the [candidate QA instructions](../../../docs/phase17-architecture-verification.md).

## Adding functionality

1. Add or reuse a route and permission constant plus a validated DTO or the feature’s established input parser.
2. Keep the controller thin and add rules and scoped transactions to the owning service.
3. Pass the caller’s Prisma transaction to related reads and writes. Preserve lock order, effect precedence and audit.
4. Register dependencies with Nest, run focused verification and update the route table.
