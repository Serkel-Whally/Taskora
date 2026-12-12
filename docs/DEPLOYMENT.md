# Taskora deployment runbook

## Current deployment state

A dedicated Taskora API service is now deployed on Render Free in Frankfurt at `https://taskora-api-dxws.onrender.com`. The API process starts successfully, but no PostgreSQL database is attached and the service is not ready for participant/admin traffic yet. At the time of this update, only `NODE_ENV` and `NPM_CONFIG_INCLUDE` are configured on the Render service; database, frontend origins, email and Paystack secrets remain outstanding. The Render service is still using its default TCP health check; set its HTTP health-check path to `/health/ready` after PostgreSQL is connected. Do not reuse the unrelated existing Render services.

## Render API service

Existing Render service: `taskora-api` — [Dashboard](https://dashboard.render.com/web/srv-dceo7qmq1p3s73f6k18g). It is linked to `main` and deploys the repository's Node API.

- Branch: `main`
- Runtime: Node
- Region: Frankfurt (choose the same region as the database)
- Plan: Free for a non-production smoke test only; choose a persistent paid plan before relying on it for production.
- Build command: `npm install && npm run db:generate && npm run build:api`
- Build environment: set `NPM_CONFIG_INCLUDE=dev` so TypeScript and type packages are installed even though `NODE_ENV=production` is set for the runtime.
- Start command: `npm run start --workspace @taskora/backend`
- Health check path: `/health/ready`

The API binds to `0.0.0.0` and Render's `PORT`. `/health` is a liveness probe; `/health/ready` verifies database connectivity and returns HTTP 503 until the database is reachable.

## Database

Taskora requires PostgreSQL. Use a managed PostgreSQL instance in the same region as the API. Do not point Taskora at the MongoDB database used by a different project.

For a no-cost development/test database, Neon Free is a better fit than Render Free Postgres: Neon currently lists 1 GB storage and 100 compute-hours per project each month, with compute scaling to zero after inactivity. It is still a limited free tier, not a production database; monitor its compute/egress limits and arrange durable backups before any real participant balances are stored. Render Free Postgres expires after 30 days and has no backups, so do not use it for Taskora data you need to retain. See [Neon Free plan limits](https://neon.com/docs/introduction/plans) and [Render free-instance limits](https://render.com/docs/free).

This repository currently has a Prisma schema but no reviewed production migration history. For an isolated disposable test database only, apply the current schema with:

```bash
npx prisma db push --schema packages/database/prisma/schema.prisma
```

Do not use `prisma db push` as a production migration strategy. Before production, create and review Prisma migrations, take a database backup, and apply migrations with `prisma migrate deploy`.

A temporary/free database is suitable only for test data and must not hold launch or customer balances. Confirm its expiry, backup and persistence policy before use.

## Required API environment variables

Set these in the Render service Environment settings. Never commit real values.

| Variable | Value / purpose |
| --- | --- |
| `NODE_ENV` | `production` |
| `NPM_CONFIG_INCLUDE` | `dev` (keeps build-time TypeScript/type packages installed when production mode is set) |
| `DATABASE_URL` | PostgreSQL connection string; use the provider's private/internal URL when supported |
| `WEB_ORIGIN` | Exact deployed participant-app origin, including scheme |
| `ADMIN_ORIGIN` | Exact deployed admin-app origin, including scheme |
| `RESEND_API_KEY` | Resend test key for email verification testing, then production key |
| `EMAIL_FROM` | Verified sender address/domain |
| `ADMIN_BOOTSTRAP_EMAIL` | Intended first administrator email |
| `ADMIN_BOOTSTRAP_PASSWORD` | Unique strong password, 16–128 characters |
| `PAYOUT_TOKEN_ENCRYPTION_KEY` | Base64-encoded cryptographically random 32-byte key |
| `PAYSTACK_SECRET_KEY` | Paystack test secret key for test mode; never a live key during acceptance testing |
| `PAYSTACK_WEBHOOK_SECRET` | The signing secret configured for the Paystack webhook |

Generate the encryption key locally with `openssl rand -base64 32`. Back up the payout encryption key securely: losing it makes stored encrypted recipient codes unusable. Do not send secrets in chat or commit them to GitHub.

After the schema is applied and the bootstrap variables are set, seed the initial Super Admin and default task categories:

```bash
npm run db:seed
```

The seed operation upserts the administrator identified by `ADMIN_BOOTSTRAP_EMAIL`; rerunning it also resets that administrator's password to the configured bootstrap password. Keep the bootstrap password secret and rotate it after first login.

## Frontend configuration

Set `NEXT_PUBLIC_API_URL` on both Vercel frontend projects to the public API origin (no trailing slash). Set the corresponding frontend origins in the API's `WEB_ORIGIN` and `ADMIN_ORIGIN`.

Rebuild both frontend projects after changing `NEXT_PUBLIC_API_URL`; Next.js embeds this public value at build time. Do not place Paystack secret keys, session secrets, database URLs or encryption keys in either frontend.

## Paystack test-mode acceptance sequence

1. Confirm the backend reports `/health/ready` as ready.
2. Confirm participant email verification works using the configured test email sender.
3. Register a test Ghana mobile-money recipient from the participant wallet using Paystack test credentials.
4. Confirm the provider recipient is shown with masked details only.
5. Create and fund a test campaign through the approved Finance process; verify the campaign funding ledger transaction is balanced.
6. Publish a funded test task, submit it as a participant, and approve it as an authorized reviewer.
7. Verify the participant's available wallet balance changes by the exact integer-pesewa reward.
8. Request a test withdrawal, confirm the amount is reserved, and ensure repeated idempotency keys do not create duplicate requests.
9. Confirm the admin payout queue checks both Paystack's live test-balance response and Taskora's recorded Paystack disbursement ledger before initiation.
10. Initiate a test transfer; if Paystack requires business OTP, finalize it from the Finance console.
11. Deliver a genuine signed Paystack test webhook to `/api/v1/webhooks/paystack`; verify a successful event settles once.
12. Repeat with provider failure and reversal events; verify compensating ledger entries restore the participant's available balance exactly once.
13. Replay webhook events and retry the same transfer reference; verify no duplicate ledger posting or transfer.
14. Reconcile Paystack's GHS balance with the Taskora payout ledger and investigate any difference.

Do not fabricate webhook signatures or manually mark a transfer paid. Use Paystack's test tooling and verify the exact event payload/signature behavior before live mode.

## Launch gates

- Reviewed production Prisma migrations and tested backup/restore.
- Production Paystack account and Ghana disbursement capability activated.
- Test-mode acceptance sequence passed and independently reviewed.
- Live webhook endpoint verified with real provider signatures.
- Finance reconciliation, payout exception handling and support escalation documented.
- Ghana privacy, consumer, tax, business and payment compliance reviewed.
- Production monitoring, alerting, rate limits and incident response in place.
- Live payout feature enabled only after the above checks are complete.
