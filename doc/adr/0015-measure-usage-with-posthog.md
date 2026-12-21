# 15. Measure usage with PostHog

Date: 2026-12-21

## Status

Accepted

## Context

There is no data on how JTS is used. Without it, there is no way to tell which pages work, where people give up, or which improvements matter most.

PostHog is the analytics tool used across the Zugang zum Recht (A2J) projects. For example, [a2j-rechtsantragstelle](https://github.com/digitalservicebund/a2j-rechtsantragstelle), which shares JTS's tech stack ([ADR 2](0002-use-a-tech-stack-aligned-with-other-a2j-projects.md)), already uses it. Its implementation can serve as inspiration.

JTS has secrets in its URLs:

- The sign-in link ([ADR 3](0003-sign-in-with-magic-links-for-known-users-and-allowed-domains.md))
- The participant's link ([ADR 4](0004-participants-answer-through-tokens-not-accounts.md))
- The calendar feed ([ADR 12](0012-publish-a-per-user-calendar-feed-with-the-token-in-the-address.md))

Its pages show names, e-mail addresses and file numbers of parties to court proceedings.

JTS shares its domain with other applications ([ADR 10](0010-serve-the-app-under-one-base-path.md)) and has to work without JavaScript ([ADR 5](0005-the-app-works-without-javascript.md)).

## Decision

JTS measures usage with PostHog.

- **Only when configured.** PostHog is set up through environment variables. Without them, PostHog is off completely and the application works fully without it.
- **Only with consent in the browser.** Nothing is stored or sent from the browser before the person agrees in the cookie banner. Declining is as easy as accepting, and consent can be withdrawn at any time. The cookie banner works without JavaScript.
- **Anonymous events from the server.** Events sent from the server are linked to the person's browser events only with consent. Without consent, they are sent under one shared ID.
- **No secrets or personal data.** Tokens and IDs are removed from URLs before anything is sent, page text and inputs are masked, and people are never identified by name or e-mail address.
- **Separate from other applications.** JTS uses its own cookie names and marks its events, so it shares neither IDs nor consent with other applications on the same domain.

## Consequences

- Removing tokens from URLs depends on knowing the routes that contain them. New routes with a token or ID have to be covered.
- `doc/datenfluss.md`, the privacy policy and the cookie banner text must describe the use of PostHog.
- People without consent or without JavaScript send no data from the browser, so the numbers will not cover all usage.
