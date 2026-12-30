# Agent instructions

See [README.md](README.md) for the stack, project structure and styling rules.

## Before starting a task

Run `git fetch origin` first. Without it the checkout does not know about PRs that were merged on GitHub, and work starts from a stale `main`.

- **New task:** start a new branch from the fetched main: `git switch --no-track -c <branch> origin/main`. A new worktree starts from `origin/main` as well.
- **Continuing the current task:** stay on the current branch. If its PR is already merged (`gh pr view --json state`), the task is finished, so treat the request as a new task.
- **Unclear whether it is a new task:** ask the user before you change branches.

## Before every commit and push

Run these from the repository root. All of them must pass; CI runs the same checks and fails the build otherwise.

```bash
lefthook run pre-commit --all-files   # format (oxfmt) and lint (oxlint)
pnpm typecheck
pnpm test                             # unit tests (Vitest)
```

- `lefthook run pre-commit --all-files` runs the pre-commit hook from `lefthook.yml` over the whole project, not only the staged files. It formats and auto-fixes lint problems, so it can change files: review those changes and stage them. It exits non-zero if lint errors remain.
- Typecheck and tests are listed separately because the pre-push hook only runs them on `main`. On any other branch `lefthook run pre-push` skips them, even with `--force`, so run them yourself.
- Fix failures before committing or pushing. Do not skip the checks or the git hooks (`--no-verify`).
- Check the real result of each command: its exit code and its summary line. Do not pipe the output through `grep`, `head` or `tail`, because that can hide a failed command, for example "Command not found".
- The package scripts are `lint:check` and `lint:fix`. There is no `pnpm lint`.

## Shell scripts

Run any command with a loop, `set --` or a variable that holds several words in bash: `bash <<'EOF' … EOF` or `bash -c '…'`. The default shell on our machines is zsh, which keeps an unquoted `$var` as one word, so `for x in "a b" "c d"; do set -- $x; …` sets `$1` to the whole string and `$2` stays empty.

## End-to-end tests

CI also runs `pnpm test:e2e`. It needs Docker and starts its own isolated Compose project, so it does not touch the development database. Run it when you change routes or user-facing behaviour, and pass spec files to run only those:

```bash
pnpm test:e2e e2e/overview.spec.ts
```

### When local E2E is unreliable, let CI run it

Hand E2E to CI when the machine is overloaded (many worktrees or Compose projects running), when a local failure looks like infrastructure rather than your change, or when a spec passes on a rerun with no code change. Infrastructure failures are, for example, database connection or statement timeouts, a container that cannot reach RabbitMQ at startup, and `browser.newContext: Test ended`.

1. Stop rerunning E2E locally.
2. Push the branch and open or update the draft PR, so CI runs the full suite.
3. Watch it with `gh pr checks <pr> --watch`. Read a failure with `gh run view <run-id> --log-failed`.
4. Fix real failures and push again.

Only E2E moves to CI. Lint, format, typecheck and unit tests still run locally before every commit and push (see "Before every commit and push"). In the PR, say that E2E was left to CI and why. A flaky run is not a pass: report it as flaky.

## Working in parallel

Several agents can work at the same time, each in its own git worktree (`git worktree add`, or the Agent tool's `isolation: "worktree"`).

- Right after creating a worktree, run `scripts/worktree-setup.sh`. It gives the worktree its own ports, Docker Compose project and database through a git-ignored `.env`. See "Parallel work with git worktrees" in the README.
- Never run `docker compose down`, `pnpm docker:reset` or `docker compose` with another project name from a worktree. Use plain `docker compose` and `pnpm` there, which act on that worktree's project.
- Work in your worktree only. Do not edit the main checkout or other worktrees.
- Migrations are numbered sequentially. Check the highest number on `main` before you add one, and renumber when a rebase brings in the same number.
- Remove a finished worktree with `scripts/worktree-teardown.sh`, then `git worktree remove`.
- In a Claude Code cloud environment, `scripts/cloud-setup.sh` is the setup script. Without Docker there, `pnpm test:e2e` and `pnpm dev` do not work; leave E2E to CI and say so in the PR.

### Choosing a model for subagents

Give each subagent the cheapest model that does its task well, and set the model explicitly when you spawn it:

- **Smallest, fastest tier** for read-only lookups: finding files, usages or a config value, summarising logs.
- **Mid tier** for well-scoped implementation with a clear brief: a test, a kitchen-sink entry, a mechanical refactor, a lint or type error.
- **Most capable tier** (often the session's own model) for design decisions, Figma comparison, reviews, and debugging when the cause is unknown.

When a cheaper model's result needs rework, give the task to the next tier up.

## Tests

- Unit and component tests live next to the code they test as `*.test.ts(x)`, e.g. `app/components/shared/FlowPage.test.tsx`. E2E specs live in `e2e/`.
- Shared test helpers live in `tests/` and are imported with `~tests/…`.
- Add or update tests for every behaviour change, including the failure cases.
- Each layer owns its own kind of check, so a fact is asserted in one place:
  - **Unit tests** own pure logic: schemas, domain functions, and what a loader or action answers (status, redirect target, returned data, which adapter it called).
  - **Component tests** own what a page shows for a given loader or action result: texts, error messages, links. Find elements by role and accessible name, the way a user does. Assert a class name only for a choice the page makes that has no accessible equivalent, such as a warning banner instead of a success banner. How a variant looks belongs to the test of the shared component.
  - **E2E specs** own flows across pages and requests, without JavaScript, against the real database.
- Call loaders and actions in tests with `callLoader()` and `callAction()` from `~tests/route`. They give one plain outcome (`thrown`, `status`, `location`, `headers`, `data`) for redirects, `data()` and plain objects, returned or thrown.

## Test and placeholder data

Never use data that looks real in tests, seed data, fixtures, stories or placeholder text.

- E-mail addresses must end in `example.com`, for example `person.a@example.com`.
- Personal information such as names must be obviously fake: `Person A`, `Judge B`, `Guest C`. Do not use realistic names.
- Courts are named `Court X`, `Court Y`, `Court Z` and so on, not real court names.

## Dates and times

All date and time logic lives in `app/core/domain/time/`. Everything is Berlin time (`Europe/Berlin`).

- Prefer the Temporal API over `Date` whenever possible. A moment is a `Temporal.Instant`, a calendar day a `Temporal.PlainDate`, a time of day a `Temporal.PlainTime`. Use `Date` only where a library requires it, such as Kysely rows and better-auth.
- Compare Temporal values with `Temporal.Instant.compare()`, `Temporal.PlainDate.compare()` or `.equals()`. `<`, `>` and `===` do not work on them: the relational operators throw at runtime, `===` compares identity, and TypeScript flags neither.
- Convert at the edges, with one module per edge:
  - Database: `sql.ts` (`instantFromSql`, `dayToSql`, …) in the adapters, and `rowToRange()` and `confirmedWindow()` for time slot rows. The pg client and `app/database/types.ts` keep `Date` and strings.
  - Loaders: React Router cannot send Temporal values to the browser. Return formatted text, or strings from `wire.ts` that the component turns back.
  - Forms: `calendarDateFrom()` and `parseTimeOfDay()` for input. `berlinInstant()` turns a Berlin date and time into an instant. Check it first with `checkBerlinTime()`, and reject a time that the clock change skips or repeats instead of picking one.
- Ask "which day is this?" with `berlinDay()`, and work in Berlin time with `inBerlin()`. Shortly after midnight in Berlin the UTC day is still the day before.
- Show dates and times with the functions in `format.ts`. Keep `Intl.DateTimeFormat` and `"Europe/Berlin"` inside `app/core/domain/time/`.
- Pure functions take `now` as an argument. Only loaders, actions, adapters and jobs call `Temporal.Now.instant()`.
- Browsers without Temporal (Safari) get `temporal-polyfill` from a blocking `<script>` in the `<head>` of `app/root.tsx`. Keep it blocking: React Router starts the route modules from an async module script, so a deferred script or an import would run too late. `e2e/temporal-polyfill.spec.ts` checks this.

## Logging

Log with `log` and `logAudit` from `app/lib/infra/logging.ts`, never with `console` (oxlint rejects it). See "Logging" in the README.

- Keep the message constant and put ids into fields: `log.error({ err: error, appointmentId }, "ERV invitation not sent")`, not `` `… ${appointmentId}` ``.
- Pass errors as `err`. Only that key gets the error serializer.
- Every line at `error` or `fatal` also becomes a Sentry event (ADR 18). Log expected failures at `warn`, and don't call Sentry yourself.
- Never log a request's path or URL: it can hold a token. The access log names the route pattern instead.
- Log ids only. Never log e-mail addresses, names, SAFE-IDs, tokens, links, cookies or IP addresses, not even at `debug`.
- Record what a user, administrator or the system did with `logAudit(event, { actorId, … })`. Add new event names to the `AuditEvent` type.
- In tests that check logging, mock the module with `loggingMock()` from `~tests/logging` and assert on `log.*` and `logAudit`.

## Database migrations

The pods of the previous release keep serving while a new pod migrates, so every migration must work with the previous release. See "Migrations" in the README.

- Add, don't break: new tables, nullable columns or columns with a default are fine. Never drop, rename, tighten (`not null`, a stricter constraint) or retype a column or table that the previous release still reads or writes.
- Split such a change into expand and contract steps in separate pull requests and releases. Mark the contract step with `// contract: <since which release nothing uses it>` on the line of the change or the line above.
- `app/database/backward-compatible-migrations.test.ts` enforces this for new migrations. Don't silence it with a `contract:` comment unless the previous release really no longer uses what you remove.
- Keep migrations short: they run with a 5-second `lock_timeout` and a 10-second `statement_timeout`. Backfill large tables in batches, not in one statement.

## Public repository

This repository is open source: everything in it and around it on GitHub is public, including code, comments, docs, commit messages, branch names, and the titles, descriptions, comments and images of issues and pull requests. The infra repository and the team's other tools are private, and so is what you read through their connectors.

- Write public text in your own words, as a description of this repository's code and behaviour.
- Material from private places stays there. Link to it instead: a link only opens for people who can sign in. This covers internal discussions, decisions, plans, and the content of tickets and documents.
- Keep internal details out: names and ids of internal systems and accounts, internal hostnames, how secrets are stored, and incident or security details. Refer to the infra repository by name, for example "configured in the infra repository".
- Screenshots of a Figma design are fine in the pull request that builds it, because the page becomes public with the merge (see "Screenshots in pull requests"). Designs that are not built in that pull request stay in Figma.

## Personal data

`doc/datenfluss.md` describes which personal data the app collects, where it goes and when it is deleted. It is written in German on purpose; keep it in German.

- When a change adds, sends or deletes personal data, or changes how long it is kept, update `doc/datenfluss.md` in the same pull request.
- Every route needs a rule in `app/lib/analytics/route-rules.ts` that says what PostHog may see of its URL. Decide for each parameter: `"remove"` for a token, an id or anything a person entered, `"keep"` only for fixed words. `route-rules.test.ts` fails for a route without a rule. When you keep a parameter, add a case to `scrub-urls.test.ts`.
- Such a change may also affect the privacy policy or other data protection documents. Say so in the pull request description, so the team can check them.

## Git hooks

`lefthook.yml` defines pre-commit and pre-push hooks, but they are not installed automatically. Run `lefthook install` once per clone. Running `lefthook run` also installs the git hooks into `.git/hooks` as a side effect.

## Kitchen sink

`/kitchen-sink` shows pages in each of their states with fixture data, so a designer can compare them with Figma. See "Kitchen sink" in the README.

- When you add a page or change what a page shows, add or update its entry: `<route>.kitchen-sink.ts` next to the route, listed in `app/routes/kitchen-sink/entries.ts`. Give every state that looks different its own entry state, including error and empty states.
- When you add an e-mail or change what it says, add or update its entry: `<template>.kitchen-sink.server.ts` next to the template, listed in `app/routes/kitchen-sink/email-entries.server.ts`, with one state per variant.
- When you add a PDF or change what it contains, add or update its entry: `<renderer>.kitchen-sink.server.ts` next to the renderer, listed in `app/routes/kitchen-sink/pdf-entries.server.ts`. A PDF that adapts to a lot of data may cover its cases in one state with fixture data that holds all of them.
- Set each state's `status` truthfully: `designed` if it matches its Figma node, `differs` with the reason if it deviates on purpose, `needs-design` if there is no node for it. Built without a design means `needs-design`, so the designer finds it.
- Link the Figma node of the state if it has one of its own, else the node of the page.
- Screens that Figma designs but the app does not have yet are listed in `app/routes/kitchen-sink/not-built.ts`. Remove a screen there in the pull request that builds it.
- Fixture data follows the rules under "Test and placeholder data".

## Implementing a Figma design

Use the Figma MCP server when asked to build or change a page from a Figma link. Its output is a reference to adapt, not code to paste.

1. **Check the node.** Confirm it shows the state the request describes. If it does not, ask for the right link before writing code.
2. **Read the design.** Create a session, then get the design context and a screenshot of the node. For large frames, request only the content frame: `AppShell` already provides header and footer.
3. **Translate to this project.** Figma returns React with Tailwind. Do not add Tailwind. Use KERN Native markup and tokens, reuse the shared components, and put page-specific rules in a colocated CSS file.
4. **Extend, don't duplicate.** If the design is another state of an existing page, extend that route and share the common parts.
5. **Test it.** Add unit tests and an E2E test, including the failure cases.
6. **Screenshot and compare.** Take a screenshot of the result at the design's width, using the design's sample values, and compare it with the Figma screenshot. Fix every deviation and repeat until they match. Do not commit the screenshots.
7. **Update the kitchen sink.** Add the implemented states to the route's kitchen-sink entry with their Figma nodes and status.
8. **Run the checks** from "Before every commit and push".
9. **Open a draft PR** from an up-to-date `main`. Put the Figma link of the implemented node in the description (`https://www.figma.com/design/<fileKey>/...?node-id=...`), also when you only changed a node. Mention anything that differs from the design on purpose or has no behaviour yet.
10. **Attach the screenshots** as described in "Screenshots in pull requests", with the Figma node as before and the kitchen-sink state as after.

## Screenshots in pull requests

Every pull request that changes what a page or an e-mail shows has before/after screenshots of each changed page or state.

- **Before** is what the change is measured against: the Figma node when the change implements a design, otherwise the same page or state on `main`. Take that one in a worktree of `origin/main` (see "Working in parallel"), with the same data and width as the after.
- **After** is the same page or state on your branch, typically its kitchen-sink state.
- **Taking them:** the kitchen sink needs no sign-in and shows fixture data, also for e-mails. `pnpm test:e2e` starts the app with its services; a temporary spec that opens the kitchen-sink state and calls `page.screenshot()` takes the picture. Delete the spec afterwards and do not commit screenshots.
- **Uploading them:** `gh pr create --attach` and `gh pr comment --attach` upload images and append them at the end of the body. Then edit the body (`gh pr edit --body-file`, or `gh api -X PATCH repos/{owner}/{repo}/issues/comments/<id> -F body=@<file>` for a comment) to place their URLs in the table.

Put them in one HTML `<table>` with the header row `Before` | `After`:

- Per page or state, a full-width row with its name in bold and a one-line note on what matches and what differs, then a row with the two images.
- Under each image, a caption that says what it shows and links its source: `Figma <a href="…">node-id</a>`, `main, 1280 px: kitchen sink <a href="…">entryId/stateId</a>` or `This branch, 1280 px: kitchen sink <a href="…">entryId/stateId</a>`.
- A screenshot without a counterpart (a state without a design, a new page without a before) goes in the PR body below the table, with the same caption and link.
- The kitchen-sink link is `https://a2j-justiz-termin-service.dev.tech.digitalservice.dev/verhandlungstermin-finder/kitchen-sink/<entryId>/<stateId>`. It shows the change only once the PR is merged to `main` and deployed to dev, so say so above the table.

```html
<table>
  <tr>
    <th>Before</th>
    <th>After</th>
  </tr>
  <tr>
    <td colspan="2"><strong>Overview, empty</strong><br />Matches, except …</td>
  </tr>
  <tr>
    <td valign="top"><img src="…" /><br />Figma <a href="…">2632-75209</a></td>
    <td valign="top">
      <img src="…" /><br />This branch, 1280 px: kitchen sink <a href="…">uebersicht/leer</a>
    </td>
  </tr>
</table>
```
