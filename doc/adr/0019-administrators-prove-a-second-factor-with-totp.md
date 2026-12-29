# 19. Administrators prove a second factor with TOTP

Date: 2026-12-29

## Status

Accepted

Amends [3. Sign in with magic links for known users and allowed domains](0003-sign-in-with-magic-links-for-known-users-and-allowed-domains.md) for administrators.

## Context

The platform's production readiness checklist requires multi-factor authentication for admin and other privileged accounts (MUST). The company SSO satisfies it if MFA is enforced there; an application with its own login must implement MFA itself.

JTS signs everybody in with a magic link (ADR 3). Owning the mailbox is the only factor. Whoever reads an administrator's mail can manage every person and every allowed domain, and the list of domains decides who may become a judge.

Administrators are DigitalService staff now, and court or ministry staff may become administrators later. Court staff have no company SSO account, so SSO cannot be the only way in.

Better Auth, which JTS already uses, has a two-factor plugin with TOTP. Its second step at sign-in only covers sign-in with a password, a username or a phone number, not the magic link. Its endpoints for setting up and checking a code also work for a signed-in user, without a password, when `allowPasswordless` is set. Passkeys would need another package and JavaScript in the browser; JTS works without JavaScript (ADR 5).

## Decision

Administrators prove a second factor, a TOTP code from an authenticator app, once per session before the administration opens. Judges keep signing in with the magic link alone.

- **Step-up for the administration.** `requireAdmin` checks the role and then whether this session proved the factor (`session.second_factor_verified_at`). Without it, every page and action of the administration redirects to `/admin/zwei-faktor`, which asks for a code, or to `/admin/zwei-faktor/einrichten` if the administrator has no factor yet. The judges' pages of an administrator who is also a judge need no code.
- **Better Auth's two-factor plugin** stores the factor (`twoFactor` table, `user.twoFactorEnabled`), encrypts the secret with `BETTER_AUTH_SECRET` and checks the codes (SHA-1, 6 digits, 30 seconds, one period of tolerance). The app calls it on the server (`auth.api`). Its HTTP endpoints are switched off with `disabledPaths`: with `allowPasswordless`, a session from a magic link alone could otherwise remove the factor or read its secret through them.
- **Setup** is forced at the first visit to the administration: the page shows a QR code and the secret as text, and the factor counts once the administrator enters a valid code. Reloading the page shows the same secret until then. Existing administrators set up their factor at their first visit after the release. A confirmed factor's secret is never shown again.
- **Lifetime.** A proved factor lasts as long as the session, at most 24 hours. Signing out or the end of the session ends it. There is no "trust this device".
- **Wrong codes.** The plugin counts wrong codes only in its own sign-in step, so the app counts them for the step-up: after 5 wrong codes in a row the factor is locked for 15 minutes, also for the right code.
- **Recovery.** Another administrator resets a lost factor on the person's edit page. Nobody resets their own. `pnpm user:reset-2fa --email …` does the same from the CLI when no other administrator can. Taking the role admin away, or deleting the person, removes the factor too. A reset also ends what the person's sessions proved, so their next visit to the administration starts the setup again. There are no backup codes: the plugin creates them, but the app never shows them.
- **Audit.** Setting up, proving, a wrong code (with `reason` `invalid` or `locked`) and a reset (with `reason` `admin`, `role-removed` or `cli`) are audit events, with ids only (`auth.second-factor-*`). The session that the plugin creates when it confirms a new factor is not recorded as a sign-in.
- **The CLI paths** (`user:create-admin`, `domain:add`, `user:reset-2fa`) need no factor in the app: they run inside the cluster or against the database, which are protected by the platform's access controls with MFA.

## Consequences

- The checklist item "MFA for privileged access" is met without company SSO, for staff and court administrators alike. SSO for staff could be added later without changing the step-up.
- An administrator needs an authenticator app. One who loses it depends on another administrator or an operator with cluster access.
- **Accepted risk: rotating `BETTER_AUTH_SECRET` breaks every factor**, as the plugin encrypts the secrets with it. After a rotation, an operator resets every administrator's factor with `pnpm user:reset-2fa`, and each sets up a new one. The infra repo's runbook says so. A separate key would avoid this, but would add a secret to manage and code that works around the plugin.
- **Accepted risk: whoever controls an administrator's mailbox before the setup can set up the factor first.** This is the trust the magic link already places in the mailbox. The setup is audit-logged, and the rightful administrator notices at their next visit, when the administration asks for a code instead of a setup.
- A code can be used again within its 90 seconds of validity. The step-up only lets a session that already holds a magic-link sign-in into the administration, so a replayed code alone gives nothing.
- Judges still have one factor. They see personal data of the parties of their own Terminanfragen, but cannot manage people or domains, so they are not privileged in the checklist's sense.
- A Better Auth upgrade can change the plugin's schema or the session it replaces; `second-factor.server.test.ts` and `e2e/second-factor.spec.ts` cover what the app relies on.
