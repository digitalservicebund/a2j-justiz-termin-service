# 16. Rate-limit magic links per address and IP, with one answer for every address

Date: 2026-12-22

## Status

Accepted

Replaces the accepted risk on rate limiting and the different answer for addresses that are not allowed in [ADR 3](0003-sign-in-with-magic-links-for-known-users-and-allowed-domains.md).

## Context

ADR 3 accepted that nothing limited how often a magic link could be requested, for a prototype not meant for production. JTS is now in production. The threat modelling workshop asked for two things (Jira AJTS-166): nobody may find out which e-mail addresses or courts are registered, and inboxes must be protected against a flood of link requests.

The login form told an address that may not sign in that it was not allowed. That let anyone test addresses and domains one by one. The whole app is behind basic auth, but the protection should not depend on it.

Better Auth limits requests per IP address and path, but has no limit per e-mail address. Courts often reach the internet through a few shared addresses, so a strict limit per IP address would block many judges at once. Production runs two replicas.

The code is open source, so the limits and how they work are public. They have to hold when an attacker knows them.

## Decision

| Limit                                    | Value             | Counted by                                    |
| ---------------------------------------- | ----------------- | --------------------------------------------- |
| Links per e-mail address                 | 5 per 15 minutes  | `magic_link_throttle`, an HMAC of the address |
| Link requests per IP address             | 20 per 10 minutes | Better Auth, `rateLimit`                      |
| Clicks on a link (verify) per IP address | 20 per minute     | Better Auth, `rateLimit`                      |

- **One answer for every address.** The form and the public endpoint answer every valid address the same way: "Wenn Ihre E‑Mail-Adresse freigeschaltet ist, erhalten Sie in Kürze einen Anmelde-Link", with the note on the pilot and the contact address. Only addresses that may sign in get a mail. An address over its limit gets the same answer and no mail, so the limit does not reveal anything either.
- **The mail goes out in the background.** Waiting for the mail server would make the answer slower for addresses that may sign in, and measuring the time would tell them apart. All addresses go through the same steps up to that point: counting, then the check whether the address may sign in. The server waits up to 20 seconds for mails still being sent when it shuts down; the mail transport gives up after 5 seconds without an answer.
- **Limits per IP address answer 429.** The form shows "Es wurden zu viele Anfragen gestellt. Bitte versuchen Sie es in einigen Minuten erneut." A link clicked too often leads to the start page, which says the same.
- **Counters in Postgres**, so the replicas share them and a deploy does not reset them. Both tables are `UNLOGGED`: faster, and emptied after a crash or failover, which only resets the counters. The per-address counter has its own table because Better Auth deletes its rows after its longest window (10 minutes). It keeps an HMAC of the address with `BETTER_AUTH_SECRET`, not the address: it only has to recognise the address again (data minimisation). Better Auth keeps IP addresses in its keys for at most the window.
- **Client IP:** Better Auth reads `X-Forwarded-For`. Traefik gets the real client address through the PROXY protocol and only trusts forwarded headers from the load balancer, so a client cannot choose its address. IPv6 addresses are counted per /64 network.
- **Audit:** a reached limit is recorded as `auth.magic-link-throttled` with `limit: "email"` or `"ip"`, without the address.

## Consequences

- Someone who knows a person's address can keep them from getting a link for up to 15 minutes. The window is short for that reason; a longer one would let more mail reach one inbox (now at most 480 a day).
- A mistyped address or one that may not sign in gets no direct hint any more. The answer names the pilot and the contact address instead.
- Requests spread over many IP addresses (a botnet) are only limited per e-mail address. There is no global limit, as it would let an attacker block the sign-in for everyone. Unusual numbers of `auth.magic-link-sent` and `auth.magic-link-throttled` events should raise an alert; that belongs to the alerts of the Production Readiness Checklist.
- A mail that still cannot be sent within 20 seconds of a shutdown is lost and logged as "background tasks cut off by the shutdown". The person requests a new link.
- Rotating `BETTER_AUTH_SECRET` resets the per-address counters, which is harmless.
- The E2E tests give every test its own client address, so that they do not use up each other's requests.
