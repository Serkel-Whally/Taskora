# Taskora

**Tasks. Effort. Rewards.**

Taskora is a centrally managed digital task marketplace launching in Ghana. People join for free, complete legitimate research and digital-work tasks, and receive rewards after review. Only authorized Taskora administrators create and publish tasks.

## Product principles
- Free registration; no deposits, paid memberships, or pay-to-unlock tasks.
- Genuine, clearly described tasks with transparent rewards and eligibility.
- Rewards are credited only after approval and must be backed by campaign funding.
- No fake reviews, spam, deceptive engagement, or sale of identifiable participant data.
- Ghana-first launch with GHS amounts; international expansion only when payments and compliance are ready.

## Repository structure
- `apps/web`: participant-facing Next.js application.
- `apps/admin`: separate operations dashboard.
- `packages/backend`: Express API and business logic.
- `packages/database`: PostgreSQL Prisma schema and seed.
- `packages/shared`: shared contracts and validation.
- `docs`: product, architecture, security, API and delivery documentation.

## Development

Requirements: Node.js 20.9+ and npm 10+.

```bash
npm install
npm run db:generate
npm run dev
```

The participant app runs at http://localhost:3000. The API defaults to http://localhost:4000. The admin app runs at http://localhost:3001.

## Current implementation

- Participant registration, login and email verification.
- Task browsing, claiming, submission and task history API.
- Admin review and funded reward crediting.
- Integer-pesewa double-entry ledger and participant wallet.
- Paystack Ghana mobile-money recipient registration and payout workflow, including Finance initiation, optional business OTP, signed webhooks, failed payout reversals and withdrawal history.

Some admin overview metrics, sample task rows and parts of the task-management UI remain demonstration content. A source-code implementation does not mean the production service or payment provider has been configured or activated.

## Backend environment

Copy `packages/backend/.env.example` to `packages/backend/.env` and set a real PostgreSQL connection, session secret, email settings and the following payout secrets when testing Paystack:

- `PAYOUT_TOKEN_ENCRYPTION_KEY`: base64-encoded 32-byte key. Generate with `openssl rand -base64 32`. Back it up securely; losing it makes saved encrypted recipient codes unusable.
- `PAYSTACK_SECRET_KEY`: keep the Paystack test or live secret key in the backend only.
- `PAYSTACK_WEBHOOK_SECRET`: Paystack's webhook signing secret from the Dashboard.

Set `WEB_ORIGIN`, `ADMIN_ORIGIN`, `RESEND_API_KEY` and `EMAIL_FROM` for production. Production registration fails closed if email verification is not configured. Never commit environment files or expose provider secrets in either frontend.

## Database changes

The Prisma schema is the source of truth. Generate the client with `npm run db:generate`. For local development, apply schema changes to a disposable development database with:

```bash
npx prisma db push --schema packages/database/prisma/schema.prisma
```

There is not yet a reviewed production migration history in this repository. Do not run schema push blindly against production; prepare and review a proper migration and backup the database first.

## Payment safety

Withdrawal requests reserve funds in the ledger. Finance must initiate a Paystack transfer. A payout is marked paid only after a valid signed provider webhook; failed or reversed transfers restore participant funds through compensating ledger entries. Test credentials and end-to-end test transfers are required before enabling production payouts.

## Before public launch

Complete production database migrations and backups, configure and activate Paystack Ghana disbursements, verify webhook delivery and payout reconciliation, connect remaining admin operations, complete privacy/consent and Ghana legal/tax reviews, and add automated integration/security tests. See [docs/DELIVERY-STATUS.md](docs/DELIVERY-STATUS.md), [docs/API.md](docs/API.md), and the [deployment and Paystack test-mode runbook](docs/DEPLOYMENT.md).
