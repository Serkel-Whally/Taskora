# Taskora API — current foundation

Base path: `/api/v1`. The API is the authority for identity, permissions, task state and campaign funding. Browser clients must use credentialed requests and the configured API origin.

## Authentication

| Method | Route | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register` | Public, rate limited | Create a pending participant account |
| POST | `/auth/verify-email` | Public, rate limited | Activate an account with a one-time email token |
| POST | `/auth/login` | Public, rate limited | Start participant session |
| POST | `/auth/admin/login` | Public, rate limited | Start administrator session |
| GET | `/auth/me` | Session | Return current identity |
| POST | `/auth/logout` | Session | Revoke current session |

Passwords are hashed with bcrypt. Sessions use random opaque tokens; only SHA-256 token hashes are stored in PostgreSQL. Cookies are HttpOnly and Secure in production. Browser mutation requests are checked against the configured origin allowlist. Production registration fails closed unless Resend credentials and a verified sender are configured.

## Campaigns and tasks

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/tasks` | Public | List published, unexpired tasks with remaining capacity |
| GET | `/admin/campaigns` | Super admin, operations, finance | List campaigns |
| POST | `/admin/campaigns` | Super admin, operations | Create campaign with agreed budget |
| POST | `/admin/campaigns/:id/funding/manual` | Super admin, finance | Record a manually verified external settlement |
| GET | `/admin/tasks` | Super admin, operations | List tasks |
| POST | `/admin/tasks` | Super admin, operations | Create task draft |
| POST | `/admin/tasks/:id/publish` | Super admin, operations | Publish only when full reward allocation is funded |

Amounts are integer pesewas. A task publication transaction reserves `rewardPesewas × maxParticipants` from the campaign's funded, unreserved balance. The reservation is atomic to prevent concurrent publications overspending a campaign.

Manual funding is an operations control, not a payment integration. Finance staff must independently verify the external settlement and evidence before recording it. The endpoint does not receive or validate funds itself. A production payment integration must verify provider signatures, reconcile settlements, and create the corresponding immutable ledger entries before public use.

## Participant participation and submissions

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/my/tasks` | Participant session | List the signed-in participant's claimed tasks and submission states |
| POST | `/tasks/:id/participate` | Participant session | Claim one slot on a published task |
| POST | `/participations/:id/submit` | Owning participant | Submit structured answers and/or evidence |
| GET | `/admin/submissions` | Super admin, operations, support | Review queue; optional status filter |
| POST | `/admin/submissions/:id/review` | Super admin, operations | Approve or reject submitted work with a reason for rejection |

Claiming uses a conditional SQL increment and creates the participant record and draft submission in one database transaction. The unique task/user constraint prevents a participant claiming the same task twice; the capacity update rolls back if that constraint is hit. Submissions are limited to 20 KB of structured text/evidence metadata. File uploads are not enabled. Once submitted, work is locked unless a future explicit reopen workflow is added.

Admin decisions are persisted in the submission, review history, and audit log. Approval records the task's reward amount as approved metadata only; it does **not** credit a wallet or trigger a payout. Reward settlement remains unavailable until the append-only ledger and verified payment flow exist.

## Local bootstrap

- Copy `packages/backend/.env.example` to `packages/backend/.env`.
- Copy the frontend and admin environment examples to each app's `.env.local`.
- Install dependencies, run `npm run db:generate`, then apply the schema to a development database with Prisma `db push`.
- Set `ADMIN_BOOTSTRAP_EMAIL` and a unique `ADMIN_BOOTSTRAP_PASSWORD` (12+ characters), then run `npm run db:seed`.
- Configure `RESEND_API_KEY`, `EMAIL_FROM`, and `WEB_ORIGIN` for production verification email.

## Not implemented yet

Reward posting, a double-entry ledger service, withdrawal processing, provider webhooks, password reset, verification-email resend, MFA, secure file uploads, participant appeal/reopen workflow, and comprehensive automated tests. The UI must not imply that a reward or payout exists until these services are implemented and verified.
