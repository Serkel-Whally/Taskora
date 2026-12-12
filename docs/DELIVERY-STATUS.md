# Taskora delivery status

## Milestone 1 — participant marketplace foundation
- [x] npm workspace monorepo and separate participant/admin Next.js apps
- [x] Responsive participant marketplace preview with search, category filters and task details
- [x] Product, architecture, security and API documentation

## Milestone 2 — identity, task operations and reward accounting
- [x] Express API with secure HTTP defaults, liveness endpoint and PostgreSQL readiness probe
- [x] Participant registration, login, email verification and secure cookie sessions
- [x] Admin authentication and server-side role enforcement
- [x] PostgreSQL Prisma schema for users, campaigns, tasks, submissions, ledger and withdrawals
- [x] Campaign funding records and funded task publication guard
- [x] Participant task claiming, submission and task history APIs
- [x] Admin submission review with audit records
- [x] Integer-pesewa double-entry ledger and reward crediting after approval
- [x] Participant wallet balance and transaction history
- [x] Withdrawal reservation, idempotency and cancellation before provider submission

## Milestone 3 — Ghana mobile-money payout integration
- [x] Paystack Ghana mobile-money recipient registration (MTN, AirtelTigo and Telecel)
- [x] Encrypted provider recipient codes; raw recipient phone numbers are not stored by Taskora
- [x] Finance-initiated Paystack transfer submission with stable references
- [x] Paystack live GHS balance check before payout initiation
- [x] Finance recording of verified Paystack balance top-ups with bank-ledger checks
- [x] Paystack OTP finalization workflow
- [x] Timestamped webhook signature verification and legacy signature compatibility
- [x] Idempotent success, failure and reversal ledger handling
- [x] Participant withdrawal history and Finance payout queue

- [x] Render deployment runbook with environment checklist, health check, database setup and Paystack test-mode acceptance sequence

## Verification and current limitations
- GitHub Actions run `49003787124` on commit `8433dee1` passed dependency installation, Prisma Client generation, workspace typechecking, application/API builds and Prisma schema validation. The incremental Paystack top-up reconciliation fix also passed in run `49003689837`.
- [x] Dedicated Render Free API service created in Frankfurt; build and deployment reached `live`, and application logs confirm the API binds to `0.0.0.0:10000`.
- The API has no PostgreSQL database configured yet; readiness, registration, task workflows, wallets and payouts cannot be considered operational until a database and required secrets/origins are configured. Existing unrelated Render services were left untouched.
- No production database migration, Paystack account activation, real payout, webhook delivery or end-to-end settlement has been verified.
- The repository does not yet contain a reviewed Prisma migration history. Apply schema changes carefully to the target database before deploying the updated API.
- Some admin sections, overview metrics and task creation preview remain sample/demo UI and are not fully wired to live API data.
- Automated integration tests, periodic provider-balance reconciliation, secure file uploads, password reset, MFA, participant appeals and support workflows remain outstanding.

## Production launch blockers
Configure and test backend secrets, verify the Paystack business account is enabled for Ghana transfers, complete a full test-mode payout including success/failure/reversal webhooks, reconcile provider balances, apply reviewed database migrations, deploy and monitor all services, and complete Ghana legal, tax, privacy and operational readiness reviews. Do not use live payouts until those checks are complete.
