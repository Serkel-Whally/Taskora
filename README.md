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
