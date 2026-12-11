# Taskora security baseline

- Enforce authentication, authorization, and account ownership checks server-side on every protected endpoint.
- Use role-based admin permissions and separation of duties for financial operations.
- Record admin actions, review decisions, ledger postings, and payout transitions in append-only audit records.
- Hash passwords with a modern password hashing algorithm; use secure, HTTP-only, same-site cookies for sessions.
- Rate-limit authentication, participation, submissions, and withdrawal endpoints.
- Validate and sanitize all input; protect against CSRF, XSS, injection, IDOR, and mass assignment.
- Restrict upload size, type, and access; scan uploaded evidence where practical.
- Detect duplicate submissions and suspicious activity without automatically rejecting solely on shared IP/device signals.
- Make reward posting and payout requests idempotent; reconcile provider events and internal ledger entries.
- Never expose secrets, payment credentials, private participant evidence, or personal data in logs.
- Publish clear privacy, retention, consent, rejection, appeal, and dispute processes.
- Complete Ghana legal, tax, data-protection, and payment-provider reviews before public launch.
