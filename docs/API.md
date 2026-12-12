# Taskora API — current foundation

Base path: `/api/v1`. The API is the authority for identity, permissions, task state and campaign funding. Browser clients must use credentialed requests and the configured API origin.\n\nHealth probes: `GET /health` is a liveness check; `GET /health/ready` verifies PostgreSQL connectivity and returns 503 while the database is unavailable. Configure the hosting platform's readiness/health check to use `/health/ready`.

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
| POST | `/admin/submissions/:id/review` | Super admin, operations | Approve or reject submitted work with a reason for rejection; approval posts the reward to the ledger atomically |

Claiming uses a conditional SQL increment and creates the participant record and draft submission in one database transaction. The unique task/user constraint prevents a participant claiming the same task twice; the capacity update rolls back if that constraint is hit. Submissions are limited to 20 KB of structured text/evidence metadata. File uploads are not enabled. Once submitted, work is locked unless a future explicit reopen workflow is added.

Admin decisions are persisted in the submission, review history, and audit log. Approval atomically consumes the funded campaign reservation and credits the participant's available-rewards liability account in the append-only ledger. The subsequent payout is a separate workflow.


## Wallet, rewards and withdrawals

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/wallet` | Participant session | Return available GHS balance and recent ledger activity |
| GET | `/payout-recipients` | Participant session | List the participant's saved mobile-money recipients (masked details only) |
| POST | `/payout-recipients` | Participant session | Register a Ghana mobile-money recipient through Paystack |
| POST | `/withdrawals` | Participant session | Reserve available funds and request a withdrawal; requires an `Idempotency-Key` header |
| GET | `/admin/withdrawals` | Super admin, finance | List requests and masked recipient details |
| GET | `/admin/paystack-balance` | Super admin, finance | Compare live Paystack GHS balance with Taskora ledger balance |
| POST | `/admin/paystack-balance/topups` | Super admin, finance | Record a manually verified movement from bank settlement to Paystack disbursement balance |
| POST | `/admin/withdrawals/:id/initiate` | Super admin, finance | Submit a reserved request to Paystack or reconcile the same stable transfer reference after an uncertain response |
| POST | `/admin/withdrawals/:id/finalize` | Super admin, finance | Submit the business transfer OTP when Paystack requires it |
| POST | `/admin/withdrawals/:id/cancel` | Super admin, finance | Cancel an unsubmitted request and return reserved funds to the participant |
| POST | `/webhooks/paystack` | Paystack signed webhook | Verify transfer events and reconcile final payout state |

The ledger uses integer pesewas and balanced debit/credit entries. Campaign funding and approved task rewards are recorded against campaign-funds liabilities. Wallet balances are calculated from the full ledger, not a mutable balance field.

When an administrator approves a submission, the same database transaction changes its status, checks and consumes the campaign/task reward reservation, posts a debit to the campaign-funds liability and a credit to the participant's available-rewards liability, and writes the review/audit records. If any step fails, the entire approval transaction rolls back.

### Paystack Ghana mobile-money payouts

Taskora uses Paystack's Ghana disbursement API for the first payout provider. Paystack documents Ghana mobile-money recipients using the `mobile_money` recipient type, the mobile network code and GHS currency. Taskora currently accepts MTN (`MTN`), AirtelTigo (`ATL`) and Telecel (`VOD`) network codes. Recipient registration sends the phone number to Paystack but does not persist the raw phone number in Taskora; only a masked display value, a one-way lookup hash and an AES-256-GCM-encrypted provider recipient code are stored.

Configure these backend-only environment variables:

- `PAYSTACK_SECRET_KEY`: Paystack test or live secret key.
- `PAYSTACK_WEBHOOK_SECRET`: current Paystack webhook signing secret (`whsec_...`).
- `PAYOUT_TOKEN_ENCRYPTION_KEY`: base64-encoded 32-byte encryption key. Generate with `openssl rand -base64 32`.

The participant withdrawal request reserves funds in the ledger. Before initiating a payout, Taskora checks both the live Paystack GHS balance and the recorded Paystack disbursement ledger balance. Finance must explicitly initiate the payout. Taskora records the provider reference before calling Paystack so retries reuse the same reference; an uncertain response is not treated as a failure or as a completed payout. Finance can record a Paystack balance top-up only after independently confirming the Paystack balance and bank debit; this is an accounting record, not a money movement. The withdrawal remains processing until a valid Paystack webhook confirms the outcome.

The webhook verifies the current timestamped `Paystack-Signature` header against the raw request body (300-second timestamp window), with legacy `X-Paystack-Signature` support while Paystack still sends it. `transfer.success` debits withdrawals payable and credits the Paystack disbursement-balance asset account. `transfer.failed` reverses the reservation back to participant available rewards. `transfer.reversed` restores the participant's available reward balance, including if the reversal webhook arrives before the success webhook. Paystack may require a business-owner OTP; Finance can submit that code through the admin action, and the OTP is never stored. Each event is idempotently recorded and amount/currency/reference are checked before settlement.

**Important launch conditions:** Paystack must activate Ghana transfers for Taskora's business account; the account must have a funded Paystack balance and required transfer approval/OTP settings must be completed. Use test credentials and test transfers first. Do not configure live credentials or enable participant withdrawals until webhook delivery, test settlement, failed transfer reversal, and reconciliation have been verified. Provider approval, limits, fees and business eligibility must be confirmed directly with Paystack.

## Local bootstrap

- Copy `packages/backend/.env.example` to `packages/backend/.env`.
- Copy the frontend and admin environment examples to each app's `.env.local`.
- Install dependencies, run `npm run db:generate`, then apply the schema to a development database with Prisma `db push`.
- Set `ADMIN_BOOTSTRAP_EMAIL` and a unique `ADMIN_BOOTSTRAP_PASSWORD` (12+ characters), then run `npm run db:seed`.
- Configure `RESEND_API_KEY`, `EMAIL_FROM`, and `WEB_ORIGIN` for production verification email.

## Not implemented yet

Production Paystack account activation, end-to-end test/live payout verification, periodic Paystack disbursement-balance reconciliation and finance exception handling, password reset, verification-email resend, MFA, secure file uploads, participant appeal/reopen workflow, and comprehensive automated tests remain outstanding. A webhook-driven payout implementation is present, but no real transfer has been tested from this repository.
