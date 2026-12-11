# Taskora architecture

## Monorepo
- apps/web: participant Next.js app.
- apps/admin: separate administrator Next.js app.
- packages/backend: TypeScript API and business rules.
- packages/database: PostgreSQL schema, migrations, and data access.
- packages/shared: shared contracts and validation.
- docs: product, architecture, security, and deployment decisions.

## Proposed stack
Next.js + TypeScript for both web apps; Node.js + TypeScript API; PostgreSQL; Prisma or Drizzle; secure server-side sessions; S3-compatible object storage; transactional email; an authorized Ghana payment provider; Vercel for web apps and Render for API/database where suitable.

## Trust boundaries
The backend is authoritative for identity, role checks, eligibility, task slots, submission status, reward calculations, wallet balances, and payout status. The browser must never be trusted to calculate or authorize financial changes. Payment webhooks must be signature-verified and idempotent.

## Financial model
Store money as integer pesewas (GH₵10.00 = 1,000 pesewas). Use an append-only double-entry ledger. Distinguish client campaign funds, committed reward budgets, participant reward liabilities, available participant balances, withdrawal reserves, provider settlements, fees, and company revenue. Never silently edit a balance.

## Deployment
Use separate development, staging, and production environments. Secrets remain in environment configuration, never in source control. Require database backups, structured logs, error monitoring, health checks, and migration discipline before launch.
