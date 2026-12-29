# 3. Sign in with magic links for known users and allowed domains

Date: 2026-10-16

## Status

Accepted. The answers to addresses that may not sign in and the accepted risk on rate limiting are replaced by [ADR 16](0016-rate-limit-magic-links-per-address-and-ip.md). Administrators also prove a second factor before the administration opens, see [ADR 19](0019-administrators-prove-a-second-factor-with-totp.md).

## Context

Judges need an account to create and manage a Terminanfrage. Administrators need one to manage users. The first prototype had no real authentication: a role picker on the login page and a development-secret cookie (replaced in [PR #17](https://github.com/digitalservicebund/a2j-justiz-termin-service/pull/17)).

Recorded retroactively on 2026-11-08. The date is when the magic-link login was merged. Related: ADR 4 (participant tokens), because participants do not sign in at all.

## Decision

Users sign in with a single-use magic link sent by e-mail, handled by [Better Auth](https://www.better-auth.com/) with its magic-link plugin. Users, sessions and hashed link tokens are stored in PostgreSQL.

- **Who can sign in:** only users who are already provisioned in the database, and anyone with an address on an allowed domain. Domains are exact matches, stored in `allowed_domain` and managed by administrators on the administration page (`/admin`) or with `pnpm domain:add`. The first administrator is created with `pnpm user:create-admin`. There are no default accounts.
- **Self sign-up:** a user from an allowed domain gets an account with the `richter` role only when they open their first link ([PR #46](https://github.com/digitalservicebund/a2j-justiz-termin-service/pull/46)). Only the owner of the address can create the account, and removing a domain before that creates nothing.
- **Links and sessions:** a link expires after 5 minutes and works once. A session lasts 24 hours.
- **Roles:** each user has the role `admin`, `richter` or both. They are independent since migration 0029: `admin` grants the administration, `richter` the pages of judges, and a judge always has a court. The same migration made every administrator of that time a judge too and removed the roles `klaeger` and `beklagter`, as parties take part through invitation links (ADR 0004). An administrator added since then is a judge only with a court. All loaders and actions check access on the server.
- **Responses:** the login form tells an address that is not allowed that it is not allowed. The public `/api/auth/*` endpoint answers every address the same way and sends no mail to addresses that are not allowed. _Replaced by ADR 16: the form answers every address the same way too._

We chose magic links because users do not have to manage passwords and owning the e-mail address is what proves identity here. No source records a comparison with other login methods or other authentication libraries.

## Consequences

- There are no passwords to store, reset or leak.
- Every sign-in depends on mail delivery. The SMTP transport and its sender address must be configured in each environment, and `/health/smtp` checks the connection.
- All replicas must share the same `BETTER_AUTH_SECRET`. Rotating it ends existing sessions.
- **Accepted risk:** IP-based rate limiting is switched off, and Better Auth's magic-link plugin has no per-email resend cooldown, so nothing limits how often one address can be sent a link. No source records why the IP limit is off. This is acceptable for a prototype that is not meant for production and must be revisited before production use. _Replaced by ADR 16, which limits requests per address and per IP address._
- Anyone with an address on an allowed domain can become a `richter`. The list of domains is therefore a security setting.
- Email addresses cannot be changed. To change one, delete and re-create the user.
