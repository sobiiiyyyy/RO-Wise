# Authentication security

What protects an RO-Wise account, why each control exists, and where it lives in the code.
No login system is impenetrable; the goal is layered controls, so that defeating one layer still
leaves an attacker facing the next, and every attempt leaves a trace in the audit log.

## Controls at a glance

| Threat | Control | Where |
|---|---|---|
| Password guessing | 10 logins / min per IP; account locked for 15 min after 5 failures; owner e-mailed on lockout | `routes/auth.routes.ts`, `services/auth.service.ts` |
| Account discovery | Login, forgot-password and verify return identical responses for unknown and real accounts; the reset e-mail is sent in the background so response time does not differ | `services/password-reset.service.ts` |
| Weak passwords | 12+ characters, upper, lower, digit; rejects common words, keyboard/alphabet runs, repeated characters, the user's name or e-mail, and the last 5 passwords | `utils/password-strength.ts` |
| Password storage | Argon2id (memory-hard); passwords never logged | `utils/password.ts` |
| Stolen access token | 15-minute JWT held in memory only (never localStorage); invalidated the moment the password changes | `middlewares/authenticate.ts` |
| Stolen refresh token | httpOnly, SameSite=Strict cookie, stored as SHA-256; rotated on every use; replaying an old token revokes the whole family | `services/auth.service.ts` |
| Unattended screen | Browser warns after **10 minutes** of no input and signs out after a **30-second** countdown; activity and sign-out sync across tabs | `frontend/src/features/session/SessionTimeout.tsx` |
| Tampered / closed tab | Server refuses to refresh a session idle for 30 min or older than 12 h (`SESSION_TIMEOUT`) | `services/auth.service.ts` |
| Lost device | "Sign out of all devices" revokes every session | `POST /auth/logout-all` |
| Cached credentials | `Cache-Control: no-store` on every `/auth` response | `routes/auth.routes.ts` |
| Admin-issued passwords | Temporary password expires after 72 h and must be changed before anything else works | `middlewares/authenticate.ts` |
| Privilege misuse | Permissions checked by the API on every request, plant scope enforced in SQL | `middlewares/authorize.ts`, repositories |
| Changed sign-in e-mail | Your own needs the current password and a code sent to the new address; either way every session ends, outstanding codes die, both addresses are notified and the change is audited | `services/email-change.service.ts` |
| Forensics | Every sign-in, failure, lockout, reset, timeout and password change is written to `audit_logs` | `repositories/audit.repository.ts` |

## Forgot password

1. **E-mail.** The user enters an address. The answer is always *"If that e-mail belongs to an
   RO-Wise account, a verification code is on its way"*. Only real, active accounts receive a code.
2. **Code.** A 6-digit code from a cryptographic RNG, valid for **10 minutes**. The database stores
   only an HMAC of it. Comparison is constant-time. After **5 wrong attempts** the code is dead and a
   new one must be requested. A new code may be requested after 60 s, at most 5 per hour; requesting
   one invalidates the previous code.
3. **New password.** A correct code is exchanged for a single-use reset token (stored as SHA-256,
   10-minute life). Setting the password consumes it atomically. If the password is rejected as weak
   the token survives, so the user can try again without a new code.
4. **Afterwards.** Every session on every device is revoked, any lockout is cleared, the user
   receives a "your password was changed" e-mail, and the event is audited.

Rate limits on top: 5 requests per 15 min per IP for step 1, 10 for steps 2 and 3.

Other mail has limits too: 10 sign-in codes per account and 30 credential e-mails per
administrator every 15 min.

## Session timeout

| Layer | Limit | What the user sees |
|---|---|---|
| Browser idle | 10 min without keyboard, mouse, touch or scroll | Modal *"You've been inactive for too long"* with a 30 s stopwatch; **Stay signed in** or **Sign out now** |
| Browser deadline | 30 s after the warning | Signed out, returned to sign-in with an explanation |
| Server idle | 30 min since the last token refresh | Next request fails; returned to sign-in with *"Session expired"* |
| Server absolute | 12 h since sign-in | Same, regardless of activity |
| Access token | 15 min | Refreshed silently while the user is active |

The browser timer uses wall-clock time, so a tab the browser throttled in the background still
times out on schedule when it wakes. All values are in `.env` (`SESSION_*`) and
`packages/shared/src/auth.ts` (`IDLE_TIMEOUT_MINUTES`, `IDLE_WARNING_SECONDS`).

## Known limits

- **E-mail is the recovery factor.** Whoever controls a user's mailbox can reset their password.
  Use work accounts with two-step verification on the mailbox.
- **Sign-in requires a password and a single-use e-mail code.** Development accounts using
  the reserved demo domain receive the code in the Windows user's local demo mailbox.
- **HTTPS is required in production.** Set `COOKIE_SECURE=true` behind TLS (the API refuses to start in
  production without it); over plain HTTP the cookie and password travel unencrypted.
- **Per-IP limits can be spread across many IPs.** The per-account lockout and per-account reset
  quota cover that case.

## Tests

`backend/tests/security.test.ts` covers enumeration resistance, hashed storage, cooldowns,
`no-store`, the full reset flow (old tokens and cookies die, reset token is single-use), the
5-attempt kill, expiry, weak and reused passwords, idle timeout, sign-out everywhere and the
lockout e-mail. `frontend/tests/ForgotPasswordPage.test.tsx` and `SessionTimeout.test.tsx` cover
the screens, including the 10-minute warning and 30-second sign-out with fake timers.
