# 17. Send security headers and a strict Content Security Policy

Date: 2026-12-23

## Status

Accepted

## Context

JTS sent no security headers: not the app, not the ingress, not the platform. Its pages show names, e-mail addresses and file numbers, and its URLs hold secrets ([ADR 3](0003-sign-in-with-magic-links-for-known-users-and-allowed-domains.md), [ADR 4](0004-participants-answer-through-tokens-not-accounts.md), [ADR 12](0012-publish-a-per-user-calendar-feed-with-the-token-in-the-address.md)). The platform team's production readiness checklist asks for security headers and a Content Security Policy (CSP).

The app is React Router in framework mode behind Express ([ADR 2](0002-use-a-tech-stack-aligned-with-other-a2j-projects.md)). React Router writes inline scripts into every page (its context and module loader). Everything else the app loads is its own: fonts, styles, the Temporal polyfill ([ADR 6](0006-all-time-logic-is-berlin-time-built-on-temporal.md)). The only other site the browser talks to is PostHog, when it is configured and the person agreed ([ADR 15](0015-measure-usage-with-posthog.md)).

Options considered:

- **Headers in React Router** (`headers` exports or a middleware): would miss assets and the responses Express sends itself, such as redirects and health checks.
- **Headers at the ingress** (Traefik middleware in the infra repo): cannot make a nonce per response, so the CSP would need `'unsafe-inline'` for React Router's scripts.
- **A CSP with hashes:** React Router's inline scripts change with every page and its data.
- **Helmet in Express with a nonce per response:** covers every response, and the nonce allows exactly the scripts the server wrote.

## Decision

`server.js` sends the security headers on every response with [Helmet](https://helmetjs.github.io/), configured in `app/lib/infra/security-headers.ts`.

- **Strict CSP, enforced from the start.** A new nonce for every response allows the scripts the server writes: React Router's scripts, the Temporal polyfill and React's streaming scripts. `'strict-dynamic'` allows what they load. Everything else comes only from the app's own origin, plus `data:` images for KERN's icons and the PostHog host in `connect-src` when PostHog is configured. No plugins, no `<base>`, no framing. Inline style attributes are not allowed, and `<style>` elements need the nonce.
- **The nonce reaches React** through the load context: Express puts it into `res.locals`, `app/app.ts` into React Router's context, `entry.server.tsx` into `renderToPipeableStream` and a React context that `root.tsx` and the Emotion cache of react-select read.
- **Reports.** Browsers report violations to `POST /verhandlungstermin-finder/csp-report` (`report-uri` and `report-to`). A plain Express route takes them, because React Router's CSRF check rejects the `Origin: null` they may come with. It logs each one as a warning with the directive, what was blocked (origin and path of another site, never its query; `self`, `inline` or `eval` otherwise), the route pattern of the page and the disposition. Never the page's URL, the referrer or a code sample: they can hold tokens and personal data. Bodies are limited to 16 KiB, and a pod logs at most 100 reports a minute. The infra repo exempts the path from basic auth, because browsers send reports without the password.
- **Other headers.** `Strict-Transport-Security` for a year with subdomains, without preload. `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy` `same-origin`. `Permissions-Policy` turns off camera, microphone, geolocation and payment. No `Cross-Origin-Embedder-Policy`: the app needs none of what it unlocks.
- **`Referrer-Policy: same-origin`**, not `no-referrer`. With `no-referrer`, browsers send `Origin: null` on form posts, and React Router rejects them as cross-site. `same-origin` sends nothing to other sites either.
- **No CSP in development.** Vite's development server injects scripts without a nonce. The other headers are the same.

## Consequences

- A new third party (a script, an API, fonts or images from another host) is blocked until its host is added to the CSP in `security-headers.ts`. The README says how.
- Libraries that write inline styles or use `eval` break. Two did: react-select writes `<style>` elements through Emotion, which now gets the nonce (`useStyleCache.ts`), and a style attribute on its input, whose rules moved to CSS. Zod probes `new Function` when a schema is defined; `root.tsx` switches that off first.
- `e2e/security-headers.spec.ts` fails on any CSP violation on the main pages with JavaScript on. Page navigations in E2E now send the browser's own `Origin`, so a header that changes it fails the form tests.
- PostHog loads no scripts of its own (`disable_external_dependency_loading`). A feature that needs them, such as surveys rendered by PostHog, needs a change of the CSP first.
- CSP reports show up in the logs as `CSP violation` warnings. Many of them come from browser extensions, which the CSP also blocks; those name a `blocked` origin the app does not use.
