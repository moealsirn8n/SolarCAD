# 15F · Controlled email and account recovery

## If a message is missing

- For new accounts choose **Resend verification** on the sign-in screen. For passwords choose **Forgot password?**. Check the latest message in the local inbox. Each link lasts 30 minutes from issue. Use **Request a new link** if the one you opened has expired.
- For invitations open **Team**, search for the invited email and check the status. **Resend invitation** replaces the link and starts a new seven-day period for the same workspace and role. **Cancel invitation** removes the outstanding invitation. If it has expired, invite the address again. Recipients must sign in with the invited email.
- A successful password reset signs out existing sessions, revokes workspace API keys and preserves any enrolled authenticator. Sign in again with the new password.

## Delivery model

Migration 0017 adds delivery state to the ticket and invitation rows. The API issues each link and schedules it in one transaction. A service-side key and a random per-message nonce generate the link. The database stores a digest for redemption. The dispatcher clears the nonce after SMTP acceptance or the final failed attempt. Already-issued links from older builds keep their original digest and expiry.

The dispatcher claims due rows with a lease and retries temporary failures after 5, 30 and 120 seconds. Interrupted jobs become eligible again after the lease. Replacement and cancellation remove the outstanding job. An interrupted SMTP acknowledgement can cause a duplicate message, but only one redemption can succeed. **Accepted by mail server** confirms handoff only. **Delivery failed** means manual resend is needed. Existing accounts and unknown addresses get the same public request response, and SMTP runs outside that request. See the [OWASP recovery checklist](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

## Local checks

Use `npm run test:foundation -- --browser`. The runner creates a disposable Compose project with its own database and Mailpit. [The recovery test](../tests/integration/recovery.mjs) stops only its test inbox, checks pending failures, starts it again, advances due times, verifies acceptance and checks expiry, replacement, replay, wrong-recipient handling and revocation. Browser tests exercise account recovery at 390 px and manager resend. Use synthetic accounts for these checks.

The local deployment uses a loopback-only Mailpit inbox. It has no external provider or live customer delivery. Keep the inbox private. Real-domain delivery, provider authentication, bounce handling, spam placement and provider monitoring need separate checks before external invitations. A copied database must never send pending messages to real recipients.
