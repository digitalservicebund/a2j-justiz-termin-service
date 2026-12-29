# 18. Structured logging and error tracking with Sentry

Date: 2026-12-29

## Status

Accepted

Supersedes [13. Use structured JSON logging](0013-use-structured-json-logging.md). The logging decisions of ADR 13 are carried over unchanged below; this record adds error tracking with Sentry and revisits the OpenTelemetry question that ADR 13 left open.

## Context

JTS runs on Kubernetes. The platform team runs Loki, which collects the stdout of every pod. Loki indexes a few labels that it takes from Kubernetes (namespace, app, pod) and searches everything else in the log line at query time.

Logs answer "what happened in this request?", but nobody reads them unless something prompts it. The platform's production readiness checklist requires exception tracking (MUST): errors must be captured, grouped and triaged, and someone must hear about new ones. Errors in the browser never reach Loki at all.

DigitalService has a shared organisation on Sentry.io (`digitalservice`, US region). The other A2J services, Rechtsantragstelle and Kommunikationsplattform, report to it with `@sentry/react-router`, from the server and from the browser. JTS has a project there: `a2j-jts`.

JTS handles data of parties to court proceedings. Neither logs nor error reports may become a second, uncontrolled store of personal data.

## Decision

### Logs: format and transport (from ADR 13)

- The app writes one JSON object per line to stdout, using **pino**. **pino-http** writes the access log.
- The app does not ship logs anywhere. Collection, retention and alerting of logs belong to the platform (Loki).
- In development the output is pretty-printed by `pino-pretty`.
- Every line has `level` as a string (`"info"`, `"error"`), `time` as ISO-8601 and `msg`. Identifiers are separate top-level fields in camelCase (`requestId`, `userId`, `appointmentId`, …), not part of the message.
- The level is set with `LOG_LEVEL` (default `info`).

### Logs: request correlation (from ADR 13)

- Every request gets a `requestId`: the `X-Request-Id` header from the ingress if it is safe to log, or a new UUID. It is returned in the response header.
- The ID is kept in `AsyncLocalStorage`, so every line logged while a request is handled carries it, including lines from loaders, actions and adapters that never see the request.

### Logs: audit events (from ADR 13)

- Actions of users and administrators are logged with `logAudit(event, fields)`. `event` is a dot-separated name from a typed list (for example `appointment.confirmed`, `user.deleted`).
- Audit lines carry `audit: true`, `event` and `actorId` (`"system"` for automatic actions), so one Loki query returns the audit trail.

### Errors: Sentry

- The server, the daily job and the browser report errors to the Sentry project `a2j-jts`, with `@sentry/react-router`, set up like Kommunikationsplattform. `environment` is `DEPLOYMENT_ENVIRONMENT` (`staging`, `production`), `release` the commit the image was built from.
- Sentry is switched on by `PUBLIC_SENTRY_DSN`, which the infra repository sets. The DSN can only send events, so it is public by design. Without it (local development, tests, CI) Sentry stays off.
- **Server and daily job:** every line logged at `error` or `fatal` becomes a Sentry event, through a hook in the logger (`app/lib/infra/logging.ts`). Its `err` is the exception, its other fields the extras, its `requestId` a tag. Code keeps logging errors as before and never calls Sentry itself. Uncaught exceptions and unhandled rejections are logged as fatal and so reported once; Sentry's own handlers for them are off. Before the process exits, it waits for Sentry to send what is pending.
- **Daily job:** a Sentry Cron Monitor (`jts-daily`) warns when a run fails or none starts on schedule.
- **Browser:** started in `app/entry.client.tsx` before the page hydrates, for everyone and without consent, like the other A2J services. `root.tsx` hands over the configuration in a meta tag. The CSP allows the DSN's origin in `connect-src`.
- **Source maps:** CI passes `SENTRY_AUTH_TOKEN` as a Docker build secret. The build uploads the source maps of the client and the server and deletes them from the image. Without the token the build is the same, without the upload.
- **No tracing, no session replay, no Sentry logs.** No sample rate is set, so the SDK records no spans. Replay would record what people type. Logs stay in Loki; Sentry only gets errors.

### Personal data

- Logs and error reports contain opaque IDs only: no e-mail addresses, names, SAFE-IDs, phone numbers, tokens, cookies or client IP addresses.
- The access log names the matched route pattern (`/anfrage/:token/zeitfenster`) instead of the path, so tokens, ids and query strings never get in. No other line logs a path or URL.
- pino redacts known sensitive keys as a safety net. The same keys are dropped from the extras of a Sentry event.
- Failed database queries log their SQL text, never their parameters.
- Sentry collects nothing on its own about the person or the request (`dataCollection`: no user info, cookies, headers, bodies, query parameters, stack frame variables or query data). Before an event is sent, `scrubEvent` (`app/lib/infra/sentry-events.ts`) keeps only the request's URL, scrubbed with the route rules that PostHog uses (ADR 15), and removes URLs with tokens and e-mail addresses from messages, exception values, extras and breadcrumbs. Console breadcrumbs are left out.

## Consequences

- Logs can be searched by any field in Loki, and all lines of a request can be found by its `requestId`. A Sentry event carries the same `requestId`, which leads to its log lines.
- Errors are grouped, deduplicated and alerted on in Sentry, including errors in the browser that Loki never sees. Every `log.error` creates or joins a Sentry issue, so error logs should mean "someone should look at this"; expected failures belong at `warn`.
- The audit trail lives in the same stream as the other logs. How long it is kept depends on the platform's Loki retention. If a longer or tamper-proof retention is required, audit lines must be routed to a separate store.
- Developers must use `log` and `logAudit` instead of `console.*`. oxlint's `no-console` rule enforces this.
- The browser loads about 30 KB (gzipped) more JavaScript.
- Error reports go to Sentry's US region, and the browser sends them without asking for consent. The legal questions this raises (consent, the transfer to the US, the privacy policy, retention and access in the shared organisation) are open and tracked outside this repository; `doc/datenfluss.md` still lists Sentry as planned and is to be updated.

## Considered and decided against

- **OpenTelemetry for request correlation** (from ADR 13). We tried the Node SDK with the http and pino instrumentations and removed it again: it did not reduce our own code, added about 90 packages, and needed an `--import` flag on every start command. ADR 13 proposed to revisit it once Sentry is added, whose Node SDK starts OpenTelemetry anyway. We did not: with tracing off, Sentry only needs `Sentry.init` early in `server.js`. Its automatic instrumentation of modules, which needs `--import`, matters only for spans. If we turn on tracing, `server.js` needs `--import` of an instrument file, and the HTTP spans could then replace the access log.
- **Tracing.** The other A2J services sample 0.2% of requests. We may turn it on later; it needs only a sample rate, and the `--import` above.
- **React Router's Sentry wrappers on the server** (`wrapSentryHandleRequest`, `createSentryHandleError`, `createSentryServerInstrumentation`). They add tracing and capture errors themselves. `handleError` in `entry.server.tsx` already logs every error, which reaches Sentry through the logger, so the wrappers would only report errors twice.
- **Asking for consent before the browser reports errors.** The other A2J services don't, and errors in the cookie banner itself would go unseen. Whether we should is one of the open legal questions.
- **OpenTelemetry logs instead of pino** (from ADR 13). The OpenTelemetry logs API is still 0.x and has no JSON-to-stdout output, so logs would have to go over OTLP to a collector, and `kubectl logs` would show nothing.
- **Replacing token segments in logged paths** (from ADR 13). Logging the matched route pattern does the same for every route without a list.
- **Our own access log middleware** (from ADR 13). pino-http, configured to log with the app logger and our fields, does the same with less code of our own.
