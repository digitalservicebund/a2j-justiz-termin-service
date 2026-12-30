# Verhandlungstermin-Finder

Formerly Justiz Termin Service (JTS). The repository, the infrastructure and many identifiers keep that name and its abbreviation JTS.

- **Richter** (judge): signs in, creates a Terminanfrage with time slots and a list of
  participants, shares the survey links, and confirms the final slot.
- **Participants** (Kläger, Beklagter and other Verfahrensbeteiligte): do not sign in. They
  answer each proposed time slot through a survey link (`/anfrage/:token`).
- **Administrator**: manages users and allowed domains. An administrator is no judge, unless they
  have that role too.

Login uses a single-use magic link sent by email through Better Auth. Only users
already provisioned in the database and addresses on an allowed domain can sign in.
Administrators also enter a code from an authenticator app once per session before the
administration opens (see "Second factor for administrators").

## Tech Stack

- **Frontend**: React 19 + React Router 8 (SSR)
- **Styling**: KERN UX Native + colocated component CSS
- **Build**: Vite + esbuild
- **Language**: TypeScript 7.0
- **Database**: PostgreSQL 18 + Kysely (query builder and migrations)
- **Package Manager**: pnpm
- **Code Quality**: oxlint + oxfmt
- **Testing**: Vitest + Istanbul coverage, Playwright Chrome/Chromium E2E

## Prerequisites

- Node.js 26+ (check with `node --version`)
- pnpm (install with `npm install -g pnpm` if needed)
- Docker (or another container runtime with `docker compose`) for the local database and mail mock
- lefthook (install with `lefthook install`)

## Installation

```bash
pnpm install
docker compose up -d   # local PostgreSQL, SMTP mock and RabbitMQ, see "Database", "Local SMTP mock" and "Local RabbitMQ" below
pnpm dev
```

## Available Scripts

### Development

```bash
pnpm dev         # Start dev server with Vite + React Router (runs migrations first)
pnpm build       # Build for production (client + SSR)
pnpm start       # Serve production build (run pnpm db:migrate first)
pnpm typecheck   # Type-check with TypeScript
```

### Kitchen sink

`/verhandlungstermin-finder/kitchen-sink` lists pages of the app in each of their states (empty,
with errors, signed in or out, …), rendered with fixture data inside the real `AppShell` and KERN
styles. It is for designers to compare the app with Figma. For each state it shows:

- a link to the state, rendered as the real page,
- the Figma node of the state, or of the page if the state has none,
- whether the state matches its design, differs on purpose (and why), or has no design yet.

Below the pages, "In Figma, noch nicht umgesetzt" lists the screens that Figma designs for the
current product but the app does not have yet
([`not-built.ts`](app/routes/kitchen-sink/not-built.ts)).

Figma is right for a page until it ships; after that the code is, and the designer brings Figma up
to date from the kitchen sink. Pages built without a design are marked "Design fehlt", so they show
up as work for the designer.

Below the pages it lists the e-mails of the app in each of their variants, with their subject,
status and Figma node. A variant opens as the mail's own HTML, rendered from its template with
fixture data (`/verhandlungstermin-finder/kitchen-sink/e-mail/<e-mail>/<variant>`). Templates run on
the server only, so an e-mail keeps its entry next to its template as
`<template>.kitchen-sink.server.ts`, for example
[`app/lib/email/survey-finished-email.kitchen-sink.server.ts`](app/lib/email/survey-finished-email.kitchen-sink.server.ts),
and [`app/routes/kitchen-sink/email-entries.server.ts`](app/routes/kitchen-sink/email-entries.server.ts)
lists them.

After the e-mails come the PDFs of the app, built the same way. A variant opens as the PDF itself in
the browser (`/verhandlungstermin-finder/kitchen-sink/pdf/<pdf>/<variant>`). A PDF keeps its entry
next to its renderer as `<renderer>.kitchen-sink.server.ts`, for example
[`app/lib/pdf/terminanfrage-summary-pdf.kitchen-sink.server.ts`](app/lib/pdf/terminanfrage-summary-pdf.kitchen-sink.server.ts),
and [`app/routes/kitchen-sink/pdf-entries.server.ts`](app/routes/kitchen-sink/pdf-entries.server.ts)
lists them.

The kitchen sink is available in every environment, production included. It shows fixture data
only, never real data.

Each route keeps its entry next to itself as `<route>.kitchen-sink.ts`, for example
[`app/routes/survey/result.kitchen-sink.ts`](app/routes/survey/result.kitchen-sink.ts), and
[`app/routes/kitchen-sink/entries.ts`](app/routes/kitchen-sink/entries.ts) lists them. An entry
imports the route module as a type only, so its fixture data is checked against what the loader and
action return. The state page renders the route's component and hands it the fixture data through
React Router's `UNSAFE_DataRouterDataContext`
([`FixtureData.tsx`](app/routes/kitchen-sink/FixtureData.tsx)); after a React Router upgrade, check
that it still works. Links, and forms with a target of their own, lead into the real app.

## Database

```bash
pnpm db:migrate     # Apply pending migrations
pnpm psql           # Open psql in the local Postgres container
pnpm docker:reset   # Wipe the local database and start a fresh one
```

### Testing

```bash
pnpm test           # Run unit/component tests once
pnpm test:watch     # Run tests in watch mode
pnpm test:coverage  # Run tests with Istanbul coverage report
pnpm test:e2e       # Build and run isolated Playwright E2E tests (requires Docker)
pnpm test:all       # Run unit/component tests and E2E tests
```

### End-to-end tests

Playwright automatically uses Google Chrome if it is installed in a standard
macOS/Linux location or available as `google-chrome`/`google-chrome-stable` on
`PATH`. Otherwise it uses Playwright's bundled Chromium, which must be installed
once after installing the dependencies:

```bash
pnpm exec playwright install chromium
pnpm test:e2e
```

On Linux, use `pnpm exec playwright install --with-deps chromium` to install the
browser's OS dependencies too. No real mail credentials or 1Password setup are
needed for E2E tests.

The POSIX shell runner [`e2e/run.sh`](e2e/run.sh) loads the isolated settings from
[`.env.e2e`](.env.e2e). It runs on macOS/Linux; Windows requires Git Bash or WSL.
Keep this file compatible with both POSIX shell assignments and Node's env parser.
It contains public test-only dummy credentials, never real secrets.
The runner starts the dedicated `jts-e2e` Compose project from
the root [`docker-compose.yml`](docker-compose.yml), builds the production app,
and lets Playwright start the server and wait for `/verhandlungstermin-finder/health`. It uses PostgreSQL
on **5544**, SMTP on **1026**, Mailpit on **8026**, RabbitMQ on **5684** (management UI
**15684**), the fake ERV Versand on **8046**, the fake IMAP on **1343** (HTTP API **8066**), and the
app on **3109**.
These ports must be free. Container names and the database volume are scoped to
the `jts-e2e` project, separate from development. The runner overrides
`COMPOSE_BIND_ADDRESS`, `POSTGRES_HOST_PORT`, `SMTP_HOST_PORT`, `MAILPIT_HOST_PORT`,
`RABBITMQ_HOST_PORT`, `RABBITMQ_MANAGEMENT_HOST_PORT`, `ERV_VERSAND_HOST_PORT`, `IMAP_HOST_PORT` and
`IMAP_API_HOST_PORT`; normal development keeps the root
file's default ports.
Tests ignore local/deployed credentials,
use a public test-only signing value, and send mail only to the isolated Mailpit.
The runner removes its containers and database volume after success or failure.

The app has to work without JavaScript, so Playwright runs every spec with JavaScript
switched off (`javaScriptEnabled: false` in [`playwright.config.ts`](playwright.config.ts)).
Anything that needs JavaScript, such as the copy buttons or opening all review sections at once,
is an enhancement that only appears once the page has hydrated (`useHydrated`). Do not turn
JavaScript back on for a spec; fix the page instead. Lists of inputs cannot grow without
JavaScript, which is why every time slot has a page of its own.
The administration is the exception: it is for administrators only and expects JavaScript,
so the specs that pick a court in its suggestion field, or sort and filter its lists (the
selects apply as soon as one changes), switch it on.

Tests in [`e2e/`](e2e/) cover:

- Welcome-page email submission, mixed-case addresses, delivery
  to Mailpit, email verification, persisted sessions, and logout.
- Rejection of addresses that are neither provisioned nor on an allowed domain (no
  outgoing mail, no account), invalid addresses, hashed tokens, token expiry/replay,
  invalid links, and unthrottled API/form requests.
- Self sign-up from allowed domains with the domain's court, refusal of domains without a court,
  domain and court management in the admin UI and the `domain:add` CLI.
- Courts assigned by administrators: drafts take the judge's court and move with it, and sent
  Terminanfragen keep theirs.
- Invitations sent when the Terminanfrage is created: by e-mail to every address and through the
  ERV to every SAFE-ID; invitations that fail are named and can be sent again from the detail page.
- E-mails to the judge about answers: one when a Terminanfrage is finished (every invited guest
  answered, or no window is left), sent once, and one per answer when the judge switches it on in
  the settings.
- Anonymous access, each role on its own and both together (an administrator who is no judge
  lands on the administration and sees no judge's page), privilege escalation, profile updates,
  and cross-origin management requests.
- Accessibility: every page, including its error states, passes axe-core's WCAG 2.2 AA rules in
  the light and the dark colour scheme ([`e2e/accessibility.spec.ts`](e2e/accessibility.spec.ts)).
- CLI administrator provisioning with and without a court, duplicate rejection, browser-driven
  user creation/editing/deletion, granting admin rights and taking a judge's court away with a
  confirmation, session revocation, self-removal prevention, and invalidation of deleted users'
  outstanding links.
- The second factor of administrators: setup, a code in each new session, wrong codes and the
  lock, reset by another administrator, by taking the role admin away and by the CLI, and the
  plugin's endpoints closed over HTTP ([`e2e/second-factor.spec.ts`](e2e/second-factor.spec.ts)).
- Migration 0029 and the database rule that ties a court to the role `richter`.

Tests use unique addresses, seed their own users, and clean up database rows
and captured mail. They run with one worker. To run a focused test:

```bash
pnpm test:e2e e2e/auth.spec.ts
```

Open the latest report with `pnpm exec playwright show-report`. On failure,
Playwright retains screenshots and traces in `test-results/`. The CI pipeline
uses Google Chrome preinstalled on the `ubuntu-latest` runner, runs the same E2E
command on every pull request and main-branch push, and uploads the report and
failure artifacts. No separate Chromium installation step is needed in CI.
E2E failures block image publication and deployment.

### Parallel work with git worktrees

Several people or agents can work on separate branches at the same time, each in its own
[git worktree](https://git-scm.com/docs/git-worktree), without sharing a database, mail catcher,
message broker or port:

```bash
git worktree add ../jts-feature-a -b feat/feature-a
cd ../jts-feature-a
scripts/worktree-setup.sh          # picks the lowest free slot, or pass one: scripts/worktree-setup.sh 3
```

The script writes a git-ignored `.env` with the worktree's slot (1-9), installs the
dependencies and starts that worktree's Compose project. `pnpm dev`, `pnpm db:migrate` and
`docker compose` pick the file up automatically. The main checkout is slot 0 and keeps the
default ports.

| Slot | App    | Postgres | SMTP   | Mailpit | RabbitMQ (UI)    | ERV Versand | IMAP (API)      | Compose project             | `pnpm test:e2e` ports (app / Postgres / SMTP / Mailpit / RabbitMQ / UI / ERV Versand / IMAP / API)   |
| ---- | ------ | -------- | ------ | ------- | ---------------- | ----------- | --------------- | --------------------------- | ---------------------------------------------------------------------------------------------------- |
| 0    | 3000   | 5433     | 2525   | 8025    | 5673 (15673)     | 8045        | 1143 (8065)     | `a2j-justiz-termin-service` | 3109 / 5544 / 1026 / 8026 / 5684 / 15684 / 8046 / 1343 / 8066, project `jts-e2e`                     |
| N    | 3000+N | 5433+N   | 2525+N | 8125+N  | 5673+N (15673+N) | 8145+N      | 1243+N (8185+N) | `jts-slot-N`                | 3109+N / 5544+N / 1026+N / 8026+N / 5684+N / 15684+N / 8046+N / 1343+N / 8066+N, project `jts-e2e-N` |

`e2e/run.sh` reads the slot from `.env` (or `E2E_SLOT=N pnpm test:e2e`), so E2E runs in different
worktrees do not collide. Each run still starts a full Docker stack, so run only a few at once.

Before removing a worktree, run `scripts/worktree-teardown.sh` in it to delete its containers and
volumes, then `git worktree remove`. Migrations stay sequentially numbered: when two branches add
the same number, the one merged second is rebased and renumbered.

[`scripts/cloud-setup.sh`](scripts/cloud-setup.sh) prepares a clean Linux machine, such as a Claude
Code cloud environment: it installs the pinned Node.js, pnpm, the dependencies and the Playwright
browser, and starts Postgres, Mailpit and RabbitMQ when Docker is available.

### Code Quality

```bash
pnpm lint:check    # Check code with oxlint
pnpm lint:fix      # Auto-fix oxlint issues
pnpm format:fix    # Format code with oxfmt
pnpm format:check  # Check formatting without writing
pnpm knip          # Finds and fixes unused dependencies, exports and files
```

## Project Structure

```
app/
├── core/domain/            # Pure domain logic: users and roles, allowed domains, slots and answers, time (see AGENTS.md)
├── adapters/               # Database access and session handling, called by loaders and actions
│   ├── appointments/       # Terminanfragen, participants, survey answers, calendar feed
│   ├── users/              # User and allowed-domain management
│   └── session/            # Better Auth session and access checks
├── routes/                 # Route modules (React Router) by feature, mapped to URLs in routes.ts
│   ├── welcome/            # Sign-in page
│   ├── overview/           # The judge's Terminanfragen, details, choosing the Termin
│   ├── draft/              # Drafting a Terminanfrage: data, time slots, participants, review
│   ├── survey/             # The guests' survey (/anfrage/:token)
│   ├── calendar/           # Calendar subscription page and iCalendar feed
│   ├── admin/              # User and domain management
│   ├── health/             # Liveness, database, SMTP and RabbitMQ checks
│   ├── kitchen-sink/       # Every page in its states with fixture data, to compare with Figma
│   └── auth.ts             # Better Auth API handler
├── database/               # Kysely, connection pool, migrations (see "Database")
├── lib/
│   ├── infra/              # Env, secrets, logging, request context, access log, SMTP, RabbitMQ, body limit
│   │   └── erv-versand/    # Client for the Basisdienst: ERV Versand (request-reply over RabbitMQ)
│   ├── web/                # Base path, URL paths, responses, page meta, useHydrated
│   ├── auth/               # Better Auth setup and the route guards (uses adapters)
│   ├── calendar/           # iCalendar files for mails and the calendar feed
│   ├── email/              # Mail templates and delivery
│   ├── pdf/                # PDF/A and PDF/UA documents: shared setup, fonts, the Zusammenfassung
│   └── erv/                # ERV invitations: the PDF and sending through the Basisdienst: ERV Versand
├── components/             # Reusable UI components
│   └── shared/             # AppShell, Breadcrumb, FlowPage, ReviewPage, NextSteps, ...
│       └── kern/           # KERN wrappers: KernAlert, KernBadge, KernButton, KernIcon, KernLink, ...
├── app.css                 # KERN Native/font imports + global defaults
└── root.tsx                # Root layout
doc/adr/                    # Architecture decision records
doc/datenfluss.md           # Data flow: which data the app collects, where it goes, when it is deleted
```

Keep `doc/datenfluss.md` up to date: update it in the same pull request whenever a change adds,
sends or deletes personal data, or changes how long it is kept.

Imports point one way. `core` imports no other layer. `adapters` use `core`, `database` and
`lib/infra`; the session adapter also uses `lib/auth`. `lib/calendar`, `lib/email`, `lib/erv` and
`lib/pdf` never import `adapters`: they take the types they need from `core`, and loaders pass them what
the adapters read. Only `lib/auth` calls adapters.

Unit tests live next to their source as `*.test.ts(x)` (e.g. `components/shared/FlowPage.test.tsx`).
Shared test helpers live in `tests/` and are imported with `~tests/…`.

Each layer has one import style, enforced by oxlint:

- `adapters`, `core`, `database`, `lib`, `scripts` and `server.js`: relative imports with the `.ts` extension (`../database/database.ts`), never `~/`. Node loads this code directly and does not resolve `~/`. The exceptions are `lib/email`, which imports the mail logo, and `lib/pdf`, which imports the fonts, with Vite's `?inline`, so they only run inside the app bundle and Vitest.
- `routes`, `components` and the files in `app/` itself: `~/` for other folders (`~/lib/infra/env`), `./` for the same folder, no `../` and no `.ts` extension.

### Styling

Use documented `@kern-ux/native` component markup and native tokens. KERN-provided
utilities are permitted when their native stylesheet is loaded; Tailwind and
custom utility frameworks are not. Put application-specific rules in a
colocated, component-prefixed stylesheet imported by its owning component.
The application follows the system light/dark preference using KERN's native
theme tokens. Use the semantic tokens (`--kern-color-layout-*`, `--kern-color-feedback-*`,
`--kern-color-action-*`): palette colours such as `--kern-color-neutral-050` look the same in both
schemes, so text on them becomes unreadable in one of them. If the design needs a colour KERN has
no semantic token for, define one in `app/app.css` for both schemes, like `--app-color-layout-band`.

## Database

The app uses **PostgreSQL** with [Kysely](https://kysely.dev/) for type-safe SQL and migrations. Connection code lives in `app/database`. Users, sessions, appointments, participants and allowed domains are all stored there.

### Local database

```bash
docker compose up -d      # start Postgres 18 (waits until healthy with --wait)
docker compose ps         # check status
docker compose down       # stop
docker compose down -v    # stop and delete the data volume (same as pnpm docker:reset)
```

Postgres is published on host port **5433**, so it can run next to other projects' databases on 5432.

### Base path

The app is served under `/verhandlungstermin-finder`, locally and in every environment, for
example `http://localhost:3000/verhandlungstermin-finder/`. The prefix is the constant
`BASE_PATH` in `app/lib/web/base-path.ts`; routing, asset URLs, cookies and emailed links all derive
from it, so changing it is a code change. Requests for `/` are redirected to the app, any other
path outside the prefix is a 404. The session cookie is named `jts.session_token` and scoped to
the prefix.

### Configuration

[`.env.defaults`](.env.defaults) holds the local connection settings and matches `docker-compose.yml`. `pnpm dev`, `pnpm start` and `pnpm db:migrate` load it, plus an optional, git-ignored `.env.local` for overrides. A git-ignored `.env` is loaded last; `scripts/worktree-setup.sh` writes it (see "Parallel work with git worktrees").

| Variable                                                 | Purpose                                                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `DATABASE_HOST`, `DATABASE_PORT`                         | Server address                                                                              |
| `DATABASE_NAME`                                          | Database name                                                                               |
| `DATABASE_USER`, `DATABASE_PASSWORD`                     | Runtime user `jts_app`, injected locally (see below for deployed)                           |
| `DATABASE_MIGRATION_USER`, `DATABASE_MIGRATION_PASSWORD` | Owner `jts`, which runs the migrations, injected locally                                    |
| `DATABASE_SSL_MODE`                                      | `verify-full` enables TLS, anything else disables it                                        |
| `SMTP_HOST`, `SMTP_PORT`                                 | Mail server address                                                                         |
| `SMTP_USER`, `SMTP_PASSWORD`                             | Mail credentials, injected locally (see below for deployed)                                 |
| `SMTP_REQUIRE_TLS`                                       | `false` skips the STARTTLS requirement (local mock)                                         |
| `IMAP_HOST`, `IMAP_PORT`                                 | Mailbox of `SMTP_USER` that the daily job reads the bounces from                            |
| `IMAP_TLS`                                               | `false` connects without TLS (local mock)                                                   |
| `RABBITMQ_URI`                                           | Broker URI with protocol, host, port and vhost (see below for deployed)                     |
| `RABBITMQ_USER`, `RABBITMQ_PASSWORD`                     | Broker credentials, injected locally (see below for deployed)                               |
| `SECRETS_FILE_PATH`                                      | If set, credentials are read from files instead of env                                      |
| `BASE_URL`                                               | Canonical public origin without a trailing slash (local default: `http://localhost:3000`)   |
| `BETTER_AUTH_SECRET`                                     | Public local-only dummy by default; deployed signing secret mounted from the secret manager |
| `LOG_LEVEL`                                              | `debug`, `info` (default), `warn`, `error`, `fatal` or `silent`                             |
| `PUBLIC_POSTHOG_API_KEY`                                 | PostHog project key (`phc_…`). Without it or the host, PostHog is off (ADR 15)              |
| `PUBLIC_POSTHOG_API_HOST`                                | Address PostHog events are sent to                                                          |

In deployed environments the credentials are mounted from the secrets manager as `$SECRETS_FILE_PATH/database/jts_app_user` and `jts_app_password` for the app, and `jts_user` and `jts_password` for the migration job only. The app reads `jts_app_password` for each new database connection, so a rotated password needs no restart. The host, port and name come from the ConfigMap generated by the infra repo's Terraform. The SMTP credentials are mounted the same way as `$SECRETS_FILE_PATH/smtp/SMTP_USER` and `SMTP_PASSWORD`, while `SMTP_HOST`, `SMTP_PORT`, `IMAP_HOST` and `IMAP_PORT` come from the `smtp-config` ConfigMap in the staging and production overlays. Only the daily job reads IMAP, with the SMTP credentials. RabbitMQ credentials are mounted as `$SECRETS_FILE_PATH/rabbitmq/RABBITMQ_USER` and `RABBITMQ_PASSWORD`, together with `RABBITMQ_URI`, from the Secret `basisdienst-erv-versand-amqp-credentials`, which the Basisdienst: ERV Versand team creates in the staging and production namespaces and rotates every 30 days. The app reads the files on every connect, so a reconnect picks up new credentials.

### Migrations

Migrations are Kysely migration files in `app/database/migrations`. They run with `pnpm db:migrate`, before `pnpm dev` and before the E2E tests. The server itself does not migrate, since it connects as `jts_app`. Deployed, the infra repo's job `jts-migrate` runs them as `jts` before every rollout, and the rollout waits until it succeeds.

**Database users.** The migrations run as the owner `jts`, which may change the schema. The app connects as `jts_app`, which may only read and write data: migration [`0031`](app/database/migrations/0031-runtime-user.ts) grants it `select`, `insert`, `update` and `delete` on every table and sequence, by default also on those of later migrations, and keeps it away from the migrator's tables. On STACKIT, the infra repo's Terraform creates both users. Locally and in CI, `0031` creates `jts_app` with the password from `.env.defaults`. A migration that needs `jts_app` to reach a new kind of object, such as a function or a new schema, grants it there.

**Every migration must work with the previous release.** The migration job runs while the pods of the previous release keep serving, and a rollback of the code does not roll back the schema. So a release may add tables, columns with a default or nullable columns, and constraints the old code already satisfies, but must not drop, rename or tighten anything the previous release still uses. Split such a change into steps that each ship in their own release (expand/contract). To rename a column, for example:

1. **Expand:** add the new column, and write both columns while still reading the old one.
2. **Migrate:** backfill the new column, then read it.
3. **Contract:** in a later release, once no deployed code uses the old column, drop it.

[`backward-compatible-migrations.test.ts`](app/database/backward-compatible-migrations.test.ts) fails when the `up` of a new migration drops, renames or tightens a column or table, or changes its type. A contract step is marked on the line of the change or the line above with `// contract:` and the release since which nothing uses the column. Migrations up to `0030` are older than the rule.

Migrations run in one transaction on one connection with `lock_timeout` set to 5 seconds ([`migrate.ts`](app/database/migrate.ts)). A migration that would wait longer for a lock fails, and the job tries again (deployed: up to 3 attempts, then the sync fails and the previous release keeps serving), instead of making every request to that table wait behind it. Keep migrations short: the pool's `statement_timeout` of 10 seconds applies to each statement too.

The initial schema is split deliberately:

- [`0001-auth.ts`](app/database/migrations/0001-auth.ts) uses Kysely's migration
  DSL to reproduce exactly the vanilla PostgreSQL schema generated by Better Auth
  CLI **1.7.10**.
- [`0002-user-management.ts`](app/database/migrations/0002-user-management.ts)
  only adds the application's `roles` text array. The vanilla Better Auth
  columns, defaults, and constraints remain unchanged. Provisioning explicitly
  sets `emailVerified` to `false`; email normalization happens in the application.
  Role names are validated in the application, not constrained in the database.

Migration `0020` moves the court from the judges to the administrators: `richter.court_code`
replaces the default court, `allowed_domain.court_code` names the court of a domain, and drafts
take their judge's court. Migrations `0003` to `0014` add the appointment, time slot and participant tables, the confirmed
window, survey tokens, allowed domains, the calendar sequence and token, participant e-mail
addresses, the minimum duration of an appointment, the availability windows of a response,
participant SAFE-IDs, and the invitations sent to participants.
Read the files for the details.

Keep historical migrations unchanged after deployment; generate new migrations
when upgrading Better Auth or changing the application schema.

**Development reset required:** the initial auth migration was rewritten before
production use. If you applied its earlier version, recreate your local database
with `pnpm docker:reset`, then restart the app and provision your administrator
again. No compatibility migration is provided.

To add one:

1. Copy `app/database/migrations/0001-example.example.txt` to a new `NNNN-<description>.ts` file in the same directory. Use an incrementing, sortable prefix.
2. Adjust `up` and `down`.
3. Add the matching table type to `app/database/types.ts`.
4. Run `pnpm db:migrate`.

The migration files and `server.js` are run directly by Node's TypeScript support, so stick to erasable syntax (no enums or parameter properties) and follow the import style for their layer (see "Project Structure").

### Verifying the connection

`GET /verhandlungstermin-finder/health/database` runs `select now()` and returns `{"status":"ok","databaseTime":"..."}`, or `503` with `{"status":"error"}` if the query fails (details are only logged). It is for Gatus, not for Kubernetes: the probes below do not touch the database, so a database outage neither restarts nor takes out every pod.

```bash
curl localhost:3000/verhandlungstermin-finder/health/database
```

`GET /verhandlungstermin-finder/health/smtp` connects to the SMTP server and authenticates (`verify()`), without sending any mail. It returns `{"status":"ok"}` or `503` with `{"status":"error"}`, and logs the details. Locally it checks the SMTP mock below.

`GET /verhandlungstermin-finder/health/rabbitmq` opens a connection to the RabbitMQ broker, which includes the login, and closes it again. It returns `{"status":"ok"}` or `503` with `{"status":"error"}`, and logs the details. Locally it checks the broker below.

These three checks run at most once a second per pod, so flooding them cannot flood the database, the mail server or the broker. A request within a second after a check finished gets that check's result (status and body) without a new check, and requests that come while a check runs wait for it (`app/routes/health/throttle.ts`). The database check's `databaseTime` can therefore be up to a second old. The liveness probe `/health` is not throttled: it checks nothing.

### Local SMTP mock

`docker compose up -d` also starts [Mailpit](https://mailpit.axllent.org/), a catch-all SMTP server that keeps every mail it receives inside the container and never relays anything. `.env.defaults` points the app at it (`localhost:2525`, any credentials, no STARTTLS), so nothing you send locally leaves your machine.

- Web UI to read the received mails: http://localhost:8025
- REST API, e.g. `curl localhost:8025/api/v1/messages`
- Mails are lost when the container is removed (`docker compose down`)

To use a real server instead, override the non-secret `SMTP_HOST`, `SMTP_PORT`
and `SMTP_REQUIRE_TLS` settings in `.env.local`. Inject `SMTP_USER` and
`SMTP_PASSWORD` from 1Password, using the same CLI pattern as the auth secret below.

### Local RabbitMQ

`docker compose up -d` also starts a [RabbitMQ](https://www.rabbitmq.com/) broker with the management plugin. `.env.defaults` points the app at it (`RABBITMQ_URI=amqp://localhost:5673`, default vhost `/`, user `jts` / password `jts`, no TLS). It has no volume, so queues and messages are lost when the container is removed.

- Management UI: http://localhost:15673 (log in as `jts` / `jts`)
- Check the connection: `curl localhost:3000/verhandlungstermin-finder/health/rabbitmq`

To use a real broker instead, override `RABBITMQ_URI` in `.env.local` with a URI without
credentials, such as `amqps://<host>:<port>/<vhost>`. Inject `RABBITMQ_USER` and
`RABBITMQ_PASSWORD` from 1Password, using the same CLI pattern as the auth secret below.

### Local ERV Versand

Invitations by ERV go through the Basisdienst: ERV Versand, a request-reply service on RabbitMQ
(see [`app/lib/infra/erv-versand`](app/lib/infra/erv-versand/README.md)). Locally, the Compose
service `erv-versand` stands in for it: [`tests/mock-services/fake-erv-versand.ts`](tests/mock-services/fake-erv-versand.ts)
sets up the `requests` exchange and the `replies.jts` queue and answers every request without
sending anything. It runs the repository's code and `node_modules`, so run `pnpm install` before
`docker compose up`. Its answer depends on the SAFE-ID:

| SAFE-ID                                                                | Answer           |
| ---------------------------------------------------------------------- | ---------------- |
| not a SAFE-ID, e.g. `DE.Example.1`                                     | Payload Invalid  |
| all-zero UUID: `DE.Example.00000000-0000-0000-0000-000000000000.0000`  | Receiver Unknown |
| any other, e.g. `DE.Example.00000000-0000-4000-8000-000000000001.0001` | sent             |

It also answers Payload Invalid when the XJustiz message or an attachment's name or content is
missing, but it does not look into the XJustiz message. See its log with
`docker compose logs erv-versand`.

Like Mailpit for e-mail, it keeps what the app sent (the last 200 requests, in memory) and shows it
through an HTTP API on port **8045**. The E2E tests read the sent invitation from it.

- `GET http://localhost:8045/messages?receiver=<SAFE-ID>`: the requests, newest first, with the
  decoded XJustiz message and the attachments in Base64. Without `receiver`, all of them.
- `GET http://localhost:8045/messages/<correlation ID>/attachments/Nachrichtentext.pdf`: the
  invitation PDF, to open in a browser.
- `DELETE http://localhost:8045/messages?receiver=<SAFE-ID>`: forgets the requests.
- `GET http://localhost:8045/health`: answers 200 once it consumes requests.

The invitation is an XJustiz 3.6.2 message `nachricht.gds.uebermittlungSchriftgutobjekte.0005005`
after the example of the Basisdienst team. The sender, and the authority of the case, is the court
of the Terminanfrage by its code of GDS.Gerichte (`gericht` with the `listVersionID` of the
committed list). Testgericht, which is not in the list, is named in free text (`sonstige`), and so
is the service for a Terminanfrage from before courts existed. The message names the recipient in
free text, the Aktenzeichen in the short title, and has the invitation PDF (which holds the
personal survey link) as its only document, named `Nachrichtentext.pdf` as the beA expects
([`app/lib/erv/erv-invitation-message.ts`](app/lib/erv/erv-invitation-message.ts)). Unit tests
validate it against the official XSDs in [`tests/xjustiz`](tests/xjustiz/README.md).

The judge does not wait for the ERV. "Per ERV" records the invitation as pending with a new
correlation ID, hands it to the broker and shows the guest list again ("Per ERV: wird gesendet").
Every app instance keeps one connection to the broker, opened when the server starts, and consumes
the replies. Whichever instance receives a reply marks the invitation as sent ("Per ERV
eingeladen") or not delivered ("Per ERV: nicht zugestellt"), with the problem type in
`participant_invitation.failure`. An invitation without a reply after 5 minutes shows as not
delivered; a reply that still comes settles it. If the broker cannot be reached, the invitation is
marked as not delivered at once and the page says so. The page does not update by itself: reload it
to see the reply.

### Local PostHog

PostHog is off locally: `.env.defaults` sets neither `PUBLIC_POSTHOG_API_KEY` nor `PUBLIC_POSTHOG_API_HOST`,
so the app runs as it does without configuration (ADR 15). To try PostHog, switch it on with a
dummy key in `.env.local`:

```bash
PUBLIC_POSTHOG_API_KEY=phc_local
PUBLIC_POSTHOG_API_HOST=https://posthog.invalid
```

The `.invalid` domain is reserved by
[RFC 6761](https://www.rfc-editor.org/rfc/rfc6761#section-6.4) and never resolves, so nothing
leaves your machine. The server then logs `PostHog request failed` for the events it cannot send.
E2E runs without PostHog. Two unit tests, `posthog-browser.test.ts` and `posthog-server.test.ts`, run
the real SDKs against a stubbed `fetch` and fail if a token, an id or page text would be sent.

The server sends every audit event to PostHog under its name in the audit log, with only the fields
listed in `app/lib/analytics/audit-events.server.ts`. At its start it logs whether PostHog is on. The
daily job sends its events too, if the two variables are set for its CronJob.

### Bounced e-mails

A mail server can accept an e-mail invitation or reminder and fail to deliver it later. It then
sends a bounce, a delivery status notification (RFC 3464), to the mailbox the app sends from
(`SMTP_USER`). The app gives every invitation and reminder mail its own Message-ID,
`<uuid@domain of SMTP_USER>`, and stores the UUID in `correlation_id`. The daily job's first task,
`email-bounces`, reads the mailbox over IMAP (`IMAP_HOST`, `IMAP_PORT`), marks the row whose
Message-ID a permanent bounce (status `5.x.x`) quotes as `failed` with `failure = 'bounced'`, and
deletes the bounce. It deletes a permanent bounce that matches no row as well, and leaves temporary
failures and all other mail in the mailbox. A bounced invitation shows as "Per E-Mail: nicht
gesendet", and the guest gets no reminder or other mail through it. The same run tells the judge
(see "Daily job").

Locally, the Compose service `imap` stands in for the mailbox:
[`tests/mock-services/fake-imap.ts`](tests/mock-services/fake-imap.ts) speaks just enough IMAP for
the job, on port **1143** without TLS and with any login, and keeps the mailbox in memory. Its HTTP
API on port **8065** puts mails in and shows what is left:

- `POST http://localhost:8065/messages`: adds the request body as a raw mail.
- `GET http://localhost:8065/messages`: the mails in the mailbox, oldest first.
- `DELETE http://localhost:8065/messages`: empties it.
- `GET http://localhost:8065/health`: answers 200.

## Authentication

Better Auth stores users, sessions, accounts, and hashed magic-link tokens
in PostgreSQL. The existing SMTP transport sends the links. The public
`/api/auth/*` endpoint and the login form both only serve provisioned users and
addresses on an allowed domain (see below). Both answer every valid address the same
way and send no email to the others, so nobody can find out which addresses may sign
in. The email goes out in the background, so the answer is not slower for addresses
that get one; the server waits for it when it shuts down. Links expire after
5 minutes and can only be used once; sessions last 24 hours.

Requests for a link are rate-limited ([ADR 16](doc/adr/0016-rate-limit-magic-links-per-address-and-ip.md)):

| Limit                    | Value             | When it is reached                                      |
| ------------------------ | ----------------- | ------------------------------------------------------- |
| Links per e-mail address | 5 per 15 minutes  | No email, but the same answer as always                 |
| Link requests per IP     | 20 per 10 minutes | 429, the form shows "Zu viele Anfragen"                 |
| Link clicks per IP       | 20 per minute     | Back to the start page, which shows "Zu viele Anfragen" |

The counters are in two `UNLOGGED` tables: Better Auth's `rateLimit` per IP address
and path, and `magic_link_throttle` per address, which holds an HMAC of the address.
Each reached limit is logged as `auth.magic-link-throttled`.

### Configuration

Set `BASE_URL` to the application's public origin in each environment, including
`http://` or `https://` and without a trailing slash. Do not include the base path.
It is used to generate emailed links and to validate trusted origins. For a
different local port, override this non-secret setting accordingly.

Local development uses a public dummy signing value from `.env.defaults`, so
sessions survive server restarts. Never use this dummy value in deployed
environments. For deployment, create a random signing secret of at least 32
characters in **1Password**; never put a real secret in source code or an
environment file. Mounted secrets take precedence over the local default.

To override the local dummy value, optionally inject a secret from 1Password using your
own vault/item reference:

```bash
export BETTER_AUTH_SECRET='op://<vault>/<item>/<field>'
op run -- pnpm dev
```

For staging, create a dedicated secret named `better-auth` in the existing STACKIT
Secrets Manager instance, with the property `BETTER_AUTH_SECRET`. Use a new
random value, not an SMTP/database password or HTTP basic-auth credential.
Keep the value in 1Password as the source of truth and provision it into STACKIT.
The infra repo's ExternalSecret syncs that property to Kubernetes Secret
`better-auth-credentials`, mounted read-only at
`$SECRETS_FILE_PATH/better-auth/BETTER_AUTH_SECRET`. The app reads the mounted file,
not a Kubernetes environment variable. Configure this secret and `BASE_URL`
before deploying. All replicas must use the same secret; after rotation, restart
the application pods so their cached auth configuration picks it up. Rotating
the signing secret invalidates existing session cookies and every administrator's second factor:
reset each with `pnpm user:reset-2fa` (see "Second factor for administrators").
The SMTP credential is also used as the email's sender address, so configure a
valid sender address for the real mail server.

### Allowed domains

Anyone with an address on an allowed domain can sign up themselves: the account is
created with the `richter` role and the court of the domain when they open their first magic
link, so only owners of the address get an account. Every domain has one court
(`allowed_domain.court_code`). Domains are exact matches (subdomains need their own entry),
stored in the `allowed_domain` table. Removing a domain keeps existing accounts and invalidates
links that were not opened yet.

Administrators add domains at `/admin/domains/neu` and remove them on the administration page
(`/admin`). A domain cannot be edited: remove it and add it again. To bootstrap the first domain
without an administrator, run:

```bash
pnpm domain:add --domain example.com --court F-TEST
```

`--court` is a code of GDS.Gerichte or `F-TEST` for Testgericht (see "Courts"). In the deployed
container, run `node scripts/add-domain.ts --domain example.com --court F-TEST`. The command does not
migrate (run `pnpm db:migrate` first on a new local database) and fails if the domain is already allowed or the court cannot be picked.

### Provision the first administrator

There are no default accounts. After starting the local database:

```bash
pnpm user:create-admin --email admin@example.com --name "Administrator"
```

The command creates an administrator (run `pnpm db:migrate` first on a new local database), who manages people and domains. With
`--court`, a code of GDS.Gerichte or `F-TEST` for Testgericht, the administrator is also a judge at
that court and can make Terminanfragen. It fails if the address already exists or the court cannot
be picked. `--name` and `--court` are optional.
In the deployed container, run the equivalent command using its mounted
database credentials:

```bash
node scripts/create-admin.ts --email admin@example.com --name "Administrator"
```

Request a link on the welcome page (`/`), then open the email in
[Mailpit](http://localhost:8025) locally. Administrators find "Administration" in the sidebar,
which leads to `/admin`: one page with the people (name, address, roles, court) and the allowed
domains, each list with its own sorting; people sort by role, court, name or address, and filter
by role and by court (all, only real courts, only Testgericht). Judges are added at
`/admin/users/neu/richter` with a court, administrators at `/admin/users/neu/admin` with an
optional court, which makes them a judge as well; the name is optional. The pencil opens
`/admin/users/:id`, where an administrator changes a person's name, the role admin and the court.
The address cannot be changed, as the person signs in with it. Taking the court away takes the role
of a judge away, after a confirmation: the person's Terminanfragen and settings stay, but they
cannot see them until they are a judge again. The trash icon deletes a person or a domain after a
confirmation. Deleting a person removes their sessions, their outstanding magic links and their
Terminanfragen. Domains cannot be edited: delete and add them again. The former addresses
`/admin/users`, `/admin/domains` and the domains' sub-pages redirect to `/admin`, and so does the
edit page of someone who no longer exists.

Administrators cannot delete their own account or take the role admin from themselves.
There are two roles, and they are independent: `admin` manages people and domains, `richter`
(shown as "Richter:in") makes Terminanfragen. A user has one or both. A judge always has a court,
and only a judge has one (see "Courts"). After signing in, a judge lands on the overview of their
Terminanfragen; an administrator who is no judge is sent on to the administration. The pages of
judges answer 403 to anyone without the role `richter`. Roles are read from the database on every
request, so a change applies at the person's next request.
All loaders and actions enforce access server-side. The former role-picker
login and development-secret cookie are no longer accepted.

### Second factor for administrators

The administration asks for a second factor, a TOTP code from an authenticator app, once per
session ([ADR 19](doc/adr/0019-administrators-prove-a-second-factor-with-totp.md)). Judges sign in
with the magic link alone, and so do administrators on the pages of judges.

- At their first visit to `/admin`, an administrator sets up the factor at
  `/admin/zwei-faktor/einrichten`: they scan the QR code (or type the secret) and confirm it with a
  code from the app. Afterwards each new session asks for a code at `/admin/zwei-faktor`. A proved
  factor lasts as long as the session.
- After 5 wrong codes in a row the factor is locked for 15 minutes.
- An administrator who lost their app asks another administrator, who resets the factor on the
  person's edit page (`/admin/users/:id`, "Zweiten Faktor zurücksetzen"). Nobody resets their own.
  Without another administrator, an operator runs
  `pnpm user:reset-2fa --email admin@example.com` (in the deployed container:
  `node scripts/reset-second-factor.ts --email …`). Taking the role admin away removes the factor
  too. The person sets up a new one at their next visit to the administration.
- Better Auth's two-factor plugin stores the factor, encrypted with `BETTER_AUTH_SECRET`. Its HTTP
  endpoints are switched off; the app calls it on the server only.
- **Rotating `BETTER_AUTH_SECRET` breaks every factor.** Reset every administrator's factor with
  `user:reset-2fa` afterwards.

## Calendar Subscription

Every user has a private calendar feed with their open and confirmed Terminanfragen. The page
`/kalender-abonnieren` (signed in) shows the address and a `webcal:` link. The address looks like

```text
http://localhost:3000/verhandlungstermin-finder/api/calendars/<token>/feed.ics
```

Calendar apps cannot sign in, so the token in the address is the only credential. Each user has
one random token (`user.calendar_token`, created with the user). An unknown or malformed token
answers `404`. Never log the token or share the address. There is no way yet to reset the link;
revoking a leaked address means changing the token in the database.

Responses use `Content-Type: text/calendar; charset=utf-8; method=PUBLISH` and
`Cache-Control: no-store`. Drafts are not part of the feed.
`appointment.calendar_sequence` is raised for every calendar file sent by e-mail; the feed reads
it without raising it.

Besides the feed, the pages offer calendar files to download once ("Termindatei herunterladen"):

- `/overview/:id/terminanfrage.ics` for the judge's own Terminanfrage: the events of the feed for it
  (tentative slots while open, the Termin once confirmed). Other judges get `404`.
- `/anfrage/:token/terminblocker.ics?teilnehmer=<id>` for a guest after answering: only the windows
  the guest is available in, authorised like the page after answering. Guest files never contain
  the judge's link, a survey link or an organizer.

When the judge confirms the Termin, every guest the app invited by e-mail gets a mail with the
Termin as `termin.ics`. Guests invited through the ERV or outside the app, and guests of the
universal link, get none. Calendar apps replace an event only when its `SEQUENCE` is higher than
the copy they hold.

## Courts

Every Terminanfrage belongs to a court (Gericht). The courts come from the XJustiz code list
[GDS.Gerichte](https://www.xrepository.de/details/urn:xoev-de:xjustiz:codeliste:gds.gerichte_3.8),
committed unchanged as `app/core/domain/court/GDS.Gerichte_3.8.json`. oxfmt leaves the file
alone, so a new version is a plain diff.

- The database stores the code of a court (`appointment.court_code`, `user.court_code`,
  `allowed_domain.court_code`). The name is looked up with `courtName()` in
  `app/core/domain/court/court.ts` wherever it is shown: pages, e-mails, the ERV PDF and the
  calendar (`LOCATION`). The XJustiz message of an ERV invitation names the court by its code as
  its sender (see "Local ERV Versand").
- Next to the list there is one court of our own, Testgericht (code `F-TEST`, defined in
  `court.ts`). It sits in Berlin for its public holidays and comes first in the court field, in a
  group "Test". Migration 0029 gave it to every judge and every domain that had no court yet, and
  moved the judge's court from the table of judge settings (`richter`) to the user. Users who had a
  court kept it. The same migration made every administrator a judge too, as the
  role admin used to include everything a judge does, and counted their setup as done.
- A judge can pick an open court, but no Staatsanwaltschaft (code ends in `S`), Grundbuchamt
  (`G`), test entry of the code list or closed court. The list keeps a closed court with the prefix `aufgelöst-`,
  so a stored code always has a name; it is shown without the prefix.
- A judge (`richter`) has exactly one court, and only a judge has one. Only administrators assign
  it: when they add or edit a person, through the domain at self sign-up, or with
  `pnpm user:create-admin --court`. The court field is what makes someone a judge on those pages.
  The database holds to the rule as well: the check `user_judge_has_court` (migration 0029) on the
  user row refuses every insert and update that breaks it, so roles and court change in one
  statement. Self sign-up writes the domain's court with the user, in the same insert. Judges see
  their court in the settings and on the draft, but cannot change it.
- A draft always belongs to its judge's court: it takes the court every time it is saved, and
  moves along when the judge's court changes. A sent Terminanfrage keeps the
  court it was sent with. Terminanfragen sent before courts existed have none.
- The code list stays on the server. Pages get the grouped list from their loader, and only
  when they show the dropdown.

To update the code list, run `pnpm courts:update --version <version>`, point the import in
`court.ts` to the new file, delete the old one and review the diff.

### Public holidays

The draft of a Terminanfrage and its review warn about time slots on a public holiday at the court
(`app/core/domain/court/holidays.server.ts`). It is a warning, not an error.

- `holidays.server.ts` holds the holidays of each Bundesland as rules: a fixed date, a number of
  days after Easter (`app/core/domain/time/easter.server.ts`), Buß- und Bettag, and the days a law
  added later or only for one year. The first letter of the court code names the Bundesland.
  Courts of the Bund or the EU, and Terminanfragen without a court, only get the nationwide
  holidays.
- The statewide rules were taken over from the npm library `date-holidays` 4.0.0, not written
  from the Feiertagsgesetze clause by clause. In December 2026 they were checked against the
  Python package `holidays` 0.110 for all 16 Länder from 2017 to 2100 (no difference) and against
  feiertage-api.de from 2017 to 2031. The unusual rules were also checked against the laws
  themselves, for example the Berlin one-off days against GVBl. 2024, S. 460.
- When a Land changes its Feiertagsgesetz, add the day there with `since()` or `once()` and a test
  in `holidays.server.test.ts`. Name the day as the law does and cite the law in a comment.
- Some holidays only hold in some municipalities. `court-seats.json` names the municipality
  (Amtlicher Gemeindeschlüssel) every court in Bayern, Sachsen and Thüringen sits in, and
  `local-holidays.json` names where those holidays hold:
  - Mariä Himmelfahrt in the Bavarian municipalities with a Catholic majority, from the list of the
    Bayerisches Landesamt für Statistik (Zensus 2022), Art. 1 Abs. 1 Nr. 2 and Abs. 3 BayFTG.
  - The Augsburger Hohes Friedensfest in the city of Augsburg, Art. 1 Abs. 2 BayFTG.
  - Fronleichnam in the Saxon places of the FronleichnamsVO. A place that joined another
    municipality only counts for a court in that part.
  - Fronleichnam in Thüringen, where it holds wherever it did in 1994 (§ 10 Abs. 1 ThürFGtG, no
    regulation under § 2 Abs. 2 has been issued): in the whole Landkreis Eichsfeld and in the
    places of the Unstrut-Hainich-Kreis and the Wartburgkreis that the Merkblatt of the Thüringer
    Innenministerium names.
- A court in those Länder that the data does not place gets a "Möglicherweise Feiertag" warning
  on these days. A unit test fails when a court a judge can pick is missing.

Both files are fixed data, retrieved on 1 December 2026, and each names its sources. They only
need to hold until 2031. The Bavarian list follows the Zensus 2022 and changes only after the next
census. After 2031 the app keeps computing the local holidays from this data, so they rest on the
old census until someone updates the list.

When an update of GDS.Gerichte adds a court in Bayern, Sachsen or Thüringen, add it to
`court-seats.json` by hand, with the Amtlicher Gemeindeschlüssel of its municipality from the
Gemeindeverzeichnis of Destatis.

#### Datenquellen

- Gemeindeverzeichnis: Statistisches Bundesamt (Destatis), Gemeindeverzeichnis-Informationssystem
  GV-ISys, Gemeinden in Deutschland (Quartalsausgabe). Quelle: Statistisches Bundesamt (Destatis).
- Gerichtsanschriften: Orts- und Gerichtsverzeichnis des Justizportals des Bundes und der Länder,
  [justizadressen.nrw.de](https://www.justizadressen.nrw.de), Ministerium der Justiz
  Nordrhein-Westfalen. Only the municipality and the town of each court are kept, no addresses.
- Mariä Himmelfahrt in Bayern: Bayerisches Landesamt für Statistik,
  [Gemeinden mit überwiegend katholischer Bevölkerung](https://www.statistik.bayern.de/statistik/gebiet_bevoelkerung/zensus/himmelfahrt/index.php),
  an official work under § 5 Abs. 2 UrhG.
- Fronleichnam in Thüringen: Merkblatt des Thüringer Innenministeriums zum Fronleichnamstag,
  [archived copy of 6 September 2014](https://web.archive.org/web/20140906085041/http://www.thueringen.de/imperia/md/content/tim/abteilung2/referat21/merkblatt.pdf),
  and the [Landratsamt Eichsfeld](https://www.kreis-eic.de/buergerservice/gewerbe/feiertagsrecht).
- Laws and regulations: [BayFTG](https://www.gesetze-bayern.de/Content/Document/BayFTG-1),
  [FronleichnamsVO Sachsen](https://www.revosax.sachsen.de/vorschrift/4142-FronleichnamsVO),
  [ThürFGtG](https://landesrecht.thueringen.de/perma?j=FeiertG_TH), free to use under § 5 Abs. 1
  UrhG.

## Probes and shutdown

The infra repo's Deployment probes two paths:

- **Startup and liveness:** `GET /verhandlungstermin-finder/health` answers `{"status":"ok"}` as long as the server handles requests. The startup probe gives the server up to 3 minutes to listen; afterwards the liveness probe restarts a pod that stops answering for 30 seconds.
- **Readiness:** `GET /verhandlungstermin-finder/health/ready` answers 200 while the pod takes requests and 503 from the moment it gets `SIGTERM`. [terminus](https://github.com/godaddy/terminus) answers it before Express, so it has no security headers and no access-log line.

On `SIGTERM` ([`app/lib/infra/shutdown.ts`](app/lib/infra/shutdown.ts)) the pod keeps serving for 5 seconds with readiness at 503, so Kubernetes and Traefik stop sending it requests. Then it stops taking connections, lets requests in flight finish for up to 25 seconds, gives background work such as sending a magic link up to 20 seconds more, closes its connections and exits with 0. The Deployment's `terminationGracePeriodSeconds: 60` leaves room for all of it. `pnpm dev` skips the 5 seconds.

## Logging

The app writes one JSON object per line to stdout with [pino](https://getpino.io). In Kubernetes the platform's Loki collects it; the app does not ship logs itself. `pnpm dev` prints the same lines readably with `pino-pretty`.

```json
{
  "level": "info",
  "time": "2026-11-26T20:10:18.942Z",
  "requestId": "7c0e5a4e-…",
  "method": "GET",
  "route": "/verhandlungstermin-finder/anfrage/:token/zeitfenster",
  "status": 404,
  "responseTimeMs": 12,
  "msg": "request completed"
}
```

- **Fields:** `level` (as a name), `time` (ISO-8601) and `msg` on every line. Ids are separate fields in camelCase (`appointmentId`, `participantId`, `userId`, `correlationId`), never part of `msg`.
- **Request id:** every request gets the ingress's `X-Request-Id`, or a new UUID, and sends it back in the same header. Every line logged while a request is handled carries it as `requestId`, so `{app="…"} | json | requestId="…"` shows everything that happened in one request.
- **Access log:** [pino-http](https://github.com/pinojs/pino-http) writes one line per request in production (`requestId`, `method`, `route`, `status`, `responseTimeMs`, `contentLength`). `route` is the matched React Router pattern (`/anfrage/:token`), never the path, so tokens, ids and query strings stay out; it is `null` for paths without a route. Successful health checks are left out.
- **Audit trail:** actions of users, administrators and the system are logged with `logAudit()` and carry `audit: true`, an `event` (`appointment.confirmed`, `user.deleted`, …) and an `actorId` (a user or participant id, `system`, `cli`, or `anonymous` for someone who is not signed in). Every e-mail the app sends, except the magic link for signing in, is recorded as `email.sent` with its `kind` and `status` (`sent` or `failed`), with ids only. Sign-in is recorded as `auth.*` events: `auth.magic-link-sent`, `auth.magic-link-refused` and `auth.magic-link-throttled` (with the `limit` that was reached, `email` or `ip`) for a requested link, `auth.signed-in` and `auth.sign-in-failed` (with Better Auth's error code) for a clicked one, `auth.signed-out`, and `auth.access-denied` with the `requiredRole` when a signed-in user opens a page their roles do not allow. Query them with `| json | audit="true"`.
- **Errors:** loaders, actions and rendering report errors through `handleError` in `app/entry.server.tsx`. Uncaught exceptions and unhandled rejections are logged as `fatal`, then the process exits and Kubernetes restarts the pod.
- **No personal data:** logs hold opaque ids only, never e-mail addresses, names, SAFE-IDs, tokens, links, cookies or IP addresses. As a safety net, `logging.ts` redacts known keys (`email`, `token`, `safeId`, …), logs only the type, message, code, stack and cause of errors, and replaces e-mail addresses in them.

Use `log` and `logAudit` from `app/lib/infra/logging.ts`; oxlint rejects `console`.

### Error tracking with Sentry

Errors also go to the Sentry project [`a2j-jts`](https://digitalservice.sentry.io/projects/a2j-jts/), when `PUBLIC_SENTRY_DSN` is set (staging and production, in the infra repository). See [ADR 18](doc/adr/0018-structured-logging-and-error-tracking-with-sentry.md).

- **Server and daily job:** every line logged at `error` or `fatal` becomes a Sentry event, with its `requestId` as a tag. Don't call Sentry yourself: log the error. Expected failures belong at `warn`, which stays in Loki only.
- **Browser:** errors are reported from `app/entry.client.tsx`, for everyone.
- **Daily job:** the Cron Monitor `jts-daily` warns when a run fails or none starts. Its schedule is in `scripts/daily.ts` and must match the CronJob.
- **Personal data:** Sentry gets the same as the logs. `app/lib/infra/sentry-events.ts` scrubs URLs with the PostHog route rules and removes e-mail addresses before an event is sent.
- **Source maps:** CI uploads them when it builds the image (`SENTRY_AUTH_TOKEN`, a GitHub Actions secret).
- **Locally:** Sentry is off. To try it, set `PUBLIC_SENTRY_DSN` in `.env`.

## Security headers

`server.js` sends security headers on every response with [Helmet](https://helmetjs.github.io/), configured in [`app/lib/infra/security-headers.ts`](app/lib/infra/security-headers.ts). See [ADR 17](doc/adr/0017-send-security-headers-and-a-strict-content-security-policy.md) for what each one does and why.

- **Content Security Policy:** scripts and `<style>` elements run only with the nonce of the response, everything else loads only from the app itself. React Router's scripts, the Temporal polyfill in `root.tsx` and react-select's styles get the nonce; new inline `<script>` or `<style>` elements need it too (`useNonce()` from `app/lib/web/csp-nonce.tsx`). Style attributes (`style={{…}}`) are blocked: use CSS classes. Code that calls `eval` or `new Function` is blocked.
- **A new third party:** a script, API, font or image from another host is blocked until you add its origin to the matching directive in `security-headers.ts` (`connect-src` for requests, `img-src` for images, …), the way the PostHog host and Sentry's ingest origin are added to `connect-src`. Add a test to `security-headers.test.ts`.
- **Reports:** browsers report blocked content to `POST /verhandlungstermin-finder/csp-report`, which logs a `CSP violation` warning with the `directive`, what was `blocked` and the `route` of the page: `{app="…"} | json | msg="CSP violation"`. Reports from browser extensions are expected noise.
- **Development:** `pnpm dev` sends no CSP, because Vite injects scripts without a nonce. `pnpm test:e2e` runs the production build with the CSP, and `e2e/security-headers.spec.ts` fails on any violation.

## Daily job

`scripts/daily.ts` runs once a day, at 06:00 Berlin time, as the Kubernetes CronJob `jts-daily`
(defined in the infra repository, `manifests/base/cronjob-daily.yaml`). It runs every task in its
`DAILY_TASKS` one after another and exits with 1 if a task or one of its messages failed, so the
failed Job shows in Kubernetes. Running it again is safe: every task claims what it sends with a
conditional update, so nothing goes out twice.

It is built with the server into `build/server/daily.js` (a second entry in `vite.config.ts`),
because the e-mails and PDFs it sends import their logo and fonts through Vite. The CronJob runs
`node build/server/daily.js` in the app's image with the app's settings and secrets.

```bash
pnpm job:daily   # build, then run the job once against the local services
```

Tasks live in `app/jobs/`. To add one, write a `DailyTask` there and list it in `DAILY_TASKS`:

- `email-bounces`: reads the bounces of e-mail invitations and reminders from the sender mailbox
  and marks them as failed (see "Bounced e-mails"). It runs first, so a guest whose invitation
  bounced gets no reminder. If the mailbox cannot be reached, the task fails and the others still
  run.

- `response-deadline`: on the day of a Terminanfrage's Rückmeldedatum, reminds every guest who has
  not answered on each channel an invitation reached them before that day (e-mail and ERV), and
  from the day after, tells the judge that the deadline is over, if their setting asks for it and
  not everyone has answered. A reminder the job missed is not sent late; a notice is. ERV
  reminders are recorded in `participant_reminder` and settled by the server, which receives the
  replies.

- `delivery-failures`: tells the judge, in one e-mail per Terminanfrage, about invitations and
  reminders that did not reach a guest after the judge sent them: e-mails that bounced, ERV
  messages the ERV refused, and ERV messages without a reply after `ERV_REPLY_TIMEOUT_MS`. Rules in
  `app/core/domain/delivery-failure.ts`: it says nothing once a Termin is chosen, once the guest
  answered, or when a newer message on the same channel went out. `judge_notified_at` on
  `participant_invitation` and `participant_reminder` marks a failure as handled. An invitation
  that failed while the judge sent it is marked at once, because the page showed it. The task
  runs last, so it includes the bounces of the same run.

## Business Rules

- Data is stored in PostgreSQL.
- Only a `richter` creates and manages Terminanfragen and confirms the final slot. An `admin` does
  so only if they have the role `richter` too.
- Participants answer without signing in, through a survey link. A personal link answers once;
  the universal link of an appointment starts a new participant every time.
- Every Terminanfrage has a minimum duration in minutes. No proposed time slot may be shorter.
- A participant answers each slot with the times they are available in it: all of it, none of
  it, or one or more smaller windows. A window is at least the minimum duration long. Windows of
  one slot that overlap or touch are merged, in the survey and in the database.
- What is left of a slot is the time at which every participant who answered is available, in
  stretches of at least the minimum duration. The judge chooses the Termin from it. Participants
  are always offered every proposed slot, whatever the others answered.
- A Terminanfrage stays open when nothing is left of any slot: the judge decides what to do. Once
  every invited guest has answered, the judge gets the e-mail "Alle haben ihre Verfügbarkeiten
  angegeben" (unless switched off in the settings). Until migration `0026` such a Terminanfrage
  was closed as `cancelled`; that migration opened them again.
- Every Terminanfrage has a Rückmeldedatum (`appointment.response_deadline`), a Berlin calendar
  day by which the guests are asked to answer. It ends at 23:59 Berlin time and is shown that way
  everywhere ("Montag, 30. November 2026, 23:59 Uhr"). The draft page proposes the last of the
  judge's number of working days (Arbeitstage), counting today if it is one: 1 is today, 3 from
  Tuesday the 8th is Thursday the 10th (settings, 1 to 60, default 3; weekends and the court's
  public holidays, also uncertain ones, do not count). From 00:00 on the next day, an open
  Terminanfrage shows "Rückmeldedatum erreicht"; this is worked out from the date, no job sets it.
  Terminanfragen from before migration `0022` have none. The daily job (see "Daily job") reminds
  the guests who have not answered on the deadline day and tells the judge from the day after.
- The `richter` explicitly confirms the final appointment: a start time within what is left of
  one slot. The appointment runs until that remaining window ends and is at least the minimum
  duration long.
- What is left of a slot is never stored. It is worked out from the answers by
  `remainingWindows()` in `app/core/domain/availability.ts`, read through
  `app/adapters/appointments/availability.server.ts`. Answers and the confirmation are checked
  against it under a lock on the appointment row.
- Whether an answer is taken and whether it finishes the Terminanfrage is decided by
  `stateAfterAnswer()` in `app/core/domain/survey.ts`, without a database.
  `app/adapters/appointments/survey.server.ts` only reads and writes the rows.

### Glossary

| Term                | German                  | Meaning                                                                                 |
| ------------------- | ----------------------- | --------------------------------------------------------------------------------------- |
| slot                | Zeitfenster             | A time range the `richter` proposed.                                                    |
| availability window | (kleineres) Zeitfenster | A time range a participant is available in. It lies within a slot and may be all of it. |
| remaining window    | –                       | What is left of a slot once every answer is taken into account.                         |
| confirmed window    | Termin                  | The final appointment. It lies within a remaining window.                               |

## Code Style & Formatting

This project uses **oxfmt** and **oxlint** with automatic fixes on save (IntelliJ + VSCode).

### oxfmt

- Single quotes disabled
- Trailing commas on all
- Import sorting
- Configured in `.oxfmtrc.json`

### oxlint

- TypeScript strict mode
- React/JSX best practices
- A11y (accessibility) rules
- One import style per layer (see "Project Structure")
- Configured in `.oxlintrc.json`

**Run format + lint together:**

```bash
pnpm format:fix && pnpm lint:fix
```

## Container

### Docker

```bash
docker build -t a2j-justiz-termin-service .
docker run -p 3000:3000 a2j-justiz-termin-service
```

The container does not migrate: run `pnpm db:migrate` first. It needs the `DATABASE_*` variables from [Database](#database) and a reachable Postgres. Against the local compose database:

```bash
docker run -p 3000:3000 \
  -e DATABASE_HOST=host.docker.internal -e DATABASE_PORT=5433 \
  -e DATABASE_NAME=a2j-justiz-termin-service \
  -e DATABASE_USER=jts_app -e DATABASE_PASSWORD=jts_app \
  a2j-justiz-termin-service
```

On `SIGTERM` (Kubernetes) or `SIGINT` the container shuts down gracefully and exits with 0, or with 1 if closing its connections fails. See "Probes and shutdown" for the steps and their times.

### Podman

```bash
podman build -t a2j-justiz-termin-service .
podman run -p 3000:3000 localhost/a2j-justiz-termin-service
```

On macOS, start the Podman machine first if it isn't running:

```bash
podman machine start
```

## Deployment

Every push to `main` deploys, and so does the pipeline's daily run at 06:45 Berlin time in winter (07:45 in summer), which rebuilds `main` so base image fixes arrive without a merge. [`pipeline.yml`](.github/workflows/pipeline.yml) is the source of truth; its jobs, in order:

1. `checks`, the E2E shards and `build-image` run in parallel. A failure in any of them stops the deploy.
2. `publish-image` pushes and signs the image, while `vulnerability-scan` checks it; `create-sbom` follows the push.
3. Once both have passed, `deploy-staging` writes the image tag into the infra repository and waits for ArgoCD to sync. The migration job runs before the new pods start (see [Migrations](#migrations)).
4. `deploy-production` does the same for production once staging has synced. The GitHub environment `production` accepts only `main`.

Pull requests run step 1 only. Rolling back a release and the other operational tasks are described in the runbook in the infra repository.
