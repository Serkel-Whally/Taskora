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
- `apps/admin`: reserved for the separate operations dashboard.
- `packages/backend`: API and business logic (next foundation milestone).
- `packages/database`: PostgreSQL schema and migrations (next foundation milestone).
- `packages/shared`: shared contracts and validation (next foundation milestone).
- `docs`: product, architecture, security, and delivery documentation.

## Development
Requirements: Node.js 20.9+ and npm 10+.

```bash
npm install
npm run dev
```

The participant app runs at http://localhost:3000.

## Current implementation status
The first milestone establishes the monorepo and a responsive participant marketplace preview with sample tasks. Sample tasks and balances are demonstration data only; no real accounts, submissions, wallet credits, or payouts are processed yet.

## Important before launch
Production authentication, PostgreSQL persistence, admin RBAC, a double-entry pesewa ledger, campaign funding controls, provider-confirmed payouts, privacy/consent workflows, and security testing are required before accepting real users or paying rewards.

## Authentication configuration

Create `packages/backend/.env` from its example and configure a real PostgreSQL connection. Create `apps/admin/.env.local` and `apps/web/.env.local` from their examples, setting `NEXT_PUBLIC_API_URL` to the API origin.

For production email verification, configure `RESEND_API_KEY`, `EMAIL_FROM` (a verified sender), and `WEB_ORIGIN` in the backend environment. Production registration intentionally fails closed if email delivery is not configured. Development returns a verification token in the registration response.

Admin bootstrap seeding reads `packages/backend/.env`. Set a unique password of at least 12 characters before running the seed command. Do not commit environment files or use the example credentials in production.
