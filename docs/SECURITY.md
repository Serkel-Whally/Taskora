# Taskora security baseline

- Enforce authentication, authorization, and account ownership checks server-side on every protected endpoint.
- Use role-based admin permissions and separation of duties for financial operations.
- Record admin actions, review decisions, ledger postings, payout initiation, cancellation and final payout transitions in audit records.
- Hash passwords with bcrypt; use random opaque session tokens, HttpOnly cookies and Secure cookies in production.
- Rate-limit authentication and sensitive account operations; validate every request with strict schemas.
- Protect browser mutations with origin checks; apply Helmet and restrictive CORS.
- Store money as integer pesewas and use balanced, idempotent debit/credit ledger entries. Never mutate wallet balances directly.
- Encrypt Paystack recipient codes at rest with AES-256-GCM; store only masked phone details and a one-way phone lookup hash. Never log raw phone numbers, provider secrets, OTPs or private evidence.
- Keep the payout encryption key in a secret manager, back it up securely and rotate it only with a planned re-encryption procedure.
- Verify Paystack webhook signatures against the raw request body; enforce timestamp freshness, compare signatures in constant time, validate reference, currency and amount, and make event handling idempotent.
- Do not mark a payout successful from an API initiation response or an admin click. Only a verified final provider event can settle it.
- Failed and reversed payouts must use compensating ledger transactions; never edit or delete prior ledger entries.
- Restrict uploads by size/type/access and scan uploaded evidence where practical.
- Detect duplicate submissions and suspicious activity without automatically rejecting solely on shared IP/device signals.
- Publish clear privacy, retention, consent, rejection, appeal and dispute processes.
- Complete Ghana legal, tax, data-protection and payment-provider reviews before public launch.
