import { randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { Kysely } from "kysely";

import type { AppointmentStatus, Database } from "../app/database/types.ts";
import { BASE_PATH, expect, passSecondFactor, signIn, skipAbsences, test } from "./fixtures.ts";

// Every page runs through axe-core in the light and the dark colour scheme. The app follows the
// system preference, so a colour that does not switch with it (a fixed palette token instead of a
// semantic one) shows up here as a contrast violation in one of the two schemes.

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

type ColorScheme = "light" | "dark";

// axe-core is a script, but every spec runs with JavaScript switched off, and Playwright cannot run
// a script in such a page. So axe checks a copy: the page's current markup, served at the same
// address to a page that runs scripts, in the same colour scheme and size. A content security policy
// keeps the app's own scripts from running there; axe, which Playwright injects, is not affected.
// The app's styles load from the server as usual. axe sees the page as it is without JavaScript.
async function analyze(page: Page, colorScheme: ColorScheme) {
  const html = await page.content();
  const url = page.url();
  const context = await page
    .context()
    .browser()!
    .newContext({ colorScheme, viewport: page.viewportSize(), javaScriptEnabled: true });
  try {
    // As for the page itself, requests to other sites only slow the copy down.
    await context.route(
      (address) => address.origin !== new URL(url).origin,
      (route) => route.abort(),
    );
    const copy = await context.newPage();
    await copy.route(
      (address) => address.href === url,
      (route) =>
        route.fulfill({
          contentType: "text/html",
          headers: { "Content-Security-Policy": "script-src 'none'" },
          body: html,
        }),
    );
    await copy.goto(url);
    return await new AxeBuilder({ page: copy }).withTags(WCAG_TAGS).analyze();
  } finally {
    await context.close();
  }
}

async function expectAccessible(page: Page, colorScheme: ColorScheme, where: string) {
  await expect(page.getByRole("heading", { level: 1 }), `${where} has rendered`).toBeVisible();
  const { violations } = await analyze(page, colorScheme);
  const summary = violations.map(({ id, help, nodes }) => ({
    id,
    help,
    targets: nodes.map((node) => node.target.join(" ")),
  }));
  expect(summary, `axe violations on ${where}`).toEqual([]);
}

// 15:30 to 18:00 and 09:00 to 13:00 Berlin time in November are 14:30 to 17:00 and 08:00 to 12:00 UTC.
async function seed(db: Kysely<Database>, userId: string, status: AppointmentStatus) {
  const { id, universal_token } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen: "574 C 65412/26",
      court_code: "B2402",
      // A confirmed appointment needs its slot, so it is confirmed once the slots exist.
      status: status === "confirmed" ? "open" : status,
      universal_token: randomUUID(),
      min_duration_minutes: 60,
    })
    .returning(["id", "universal_token"])
    .executeTakeFirstOrThrow();
  const slots = await db
    .insertInto("time_slot")
    .values([
      { appointment_id: id, start_time: "2099-11-09T14:30:00Z", end_time: "2099-11-09T17:00:00Z" },
      { appointment_id: id, start_time: "2099-11-13T08:00:00Z", end_time: "2099-11-13T12:00:00Z" },
    ])
    .returning("id")
    .execute();
  const { id: participantId } = await db
    .insertInto("participant")
    .values({
      appointment_id: id,
      name: "Person A",
      email: "person.a@example.com",
      type: "individual",
      token: randomUUID(),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (status === "confirmed") {
    await db
      .updateTable("appointment")
      .set({
        status,
        confirmed_slot_id: slots[0]!.id,
        confirmed_start_time: "2099-11-09T14:30:00Z",
        confirmed_end_time: "2099-11-09T17:00:00Z",
      })
      .where("id", "=", id)
      .execute();
  }
  return { id, token: universal_token!, slotIds: slots.map((slot) => slot.id), participantId };
}

// A judge with a Terminanfrage in every state, a shared Abwesenheit and a Sitzungstag, so each page
// shows all its parts. The judge's pages are split over several tests, so they run in parallel;
// each test seeds its own judge.
async function seedJudge(db: Kysely<Database>, judgeId: string) {
  const draft = await seed(db, judgeId, "draft");
  const open = await seed(db, judgeId, "open");
  const confirmed = await seed(db, judgeId, "confirmed");
  // A slot the guest cannot attend, so the calendar also shows a cancelled entry with its
  // greyed, struck-through time.
  const ruledOut = await seed(db, judgeId, "open");
  await db
    .insertInto("participant_response")
    .values({
      participant_id: ruledOut.participantId,
      slot_id: ruledOut.slotIds[1]!,
      status: "no",
    })
    .execute();
  // A slot on Christmas Day, so the draft and its review also show the holiday warning.
  await db
    .insertInto("time_slot")
    .values({
      appointment_id: draft.id,
      start_time: "2099-12-25T08:00:00Z",
      end_time: "2099-12-25T10:00:00Z",
    })
    .execute();
  // An Abwesenheit a guest shared, so the detail page lists it.
  await db
    .insertInto("absence")
    .values({
      participant_id: open.participantId,
      start_day: "2099-12-22",
      end_day: "2099-12-23",
    })
    .execute();
  const sitzungstag = await db
    .insertInto("sitzungstag")
    .values({ user_id: judgeId, weekday: 2, start_time: "10:00", end_time: "17:00" })
    .returning("id")
    .executeTakeFirstOrThrow();
  // The first slot of the open Terminanfrage, on any weekday: nobody has answered for it.
  const firstWindow = `fenster=${open.slotIds[0]}_${Date.parse("2099-11-09T14:30:00Z")}_${Date.parse("2099-11-09T17:00:00Z")}&wochentag=alle`;
  return { draft, open, confirmed, sitzungstagId: sitzungstag.id, firstWindow };
}

function cookieBanner(page: Page) {
  return page.getByRole("region", { name: /Nutzung analysieren/ });
}

// Answers the real banner. The pages with it are checked in the public pages' test, the pages behind
// the sign-in are checked without it, as most people see them.
async function declineInCookieBanner(page: Page) {
  await cookieBanner(page).getByRole("button", { name: "Ablehnen" }).click();
  await expect(cookieBanner(page)).toHaveCount(0);
}

async function expectPagesAccessible(
  page: Page,
  colorScheme: ColorScheme,
  pages: Array<readonly [path: string, where: string]>,
) {
  for (const [path, where] of pages) {
    await page.goto(`${BASE_PATH}${path}`);
    await expectAccessible(page, colorScheme, where);
  }
}

// Each test checks many pages, and axe takes a while on each.
test.describe.configure({ timeout: 120_000 });

// The pages load an icon font from Google Fonts, which can take seconds and plays no part in the
// checks. Only the app's own requests go through.
test.beforeEach(async ({ context, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await context.route(
    (address) => address.origin !== origin,
    (route) => route.abort(),
  );
});

for (const colorScheme of ["light", "dark"] as const) {
  // The tag lets CI give these slow tests runners of their own (see the e2e job in
  // .github/workflows/pipeline.yml).
  test.describe(`in the ${colorScheme} colour scheme`, { tag: "@accessibility" }, () => {
    test.use({ colorScheme });

    test("the public pages are accessible", async ({ page, users, db }) => {
      const judge = await users.create({ roles: ["richter"] });
      const { id: appointmentId, token, slotIds } = await seed(db, judge.id, "open");

      // Nobody has answered the cookie banner yet, so the first pages are checked with it.
      await page.goto(`${BASE_PATH}/`);
      await expect(cookieBanner(page)).toBeVisible();
      await expectAccessible(page, colorScheme, "the welcome page");

      await page.goto(`${BASE_PATH}/kitchen-sink/cookie-banner/fehler`);
      await expect(cookieBanner(page).getByRole("alert")).toBeVisible();
      await expectAccessible(page, colorScheme, "the cookie banner with an error");
      await page.goto(`${BASE_PATH}/`);

      // The login form with an error.
      await page.getByRole("textbox", { name: "E‑Mail-Adresse" }).fill("kein-e-mail");
      await page.getByRole("button", { name: "Anmelden", exact: true }).click();
      await expect(page.locator(".login-form--error")).toBeVisible();
      await expectAccessible(page, colorScheme, "the welcome page with a login error");

      await page.goto(`${BASE_PATH}/gibt-es-nicht`);
      await expectAccessible(page, colorScheme, "the not-found page");

      await page.goto(`${BASE_PATH}/cookie-einstellungen`);
      await expectAccessible(page, colorScheme, "the cookie settings");

      // The cookie settings with an error: saved without an answer.
      await page.getByRole("button", { name: "Speichern" }).click();
      await expect(page.locator(".kern-fieldset--error")).toBeVisible();
      await expectAccessible(page, colorScheme, "the cookie settings with an error");

      // Most people see the pages after answering, so the rest is checked without the banner. After
      // the error above: once answered, the settings show the answer and cannot be saved without one.
      await page.goto(`${BASE_PATH}/anfrage/${token}`);
      await declineInCookieBanner(page);
      await expectAccessible(page, colorScheme, "the survey");

      // The survey with an error: no name and no answer.
      await page.getByRole("button", { name: "Weiter" }).click();
      await expect(page.getByText("Geben Sie Ihren Namen an.")).toBeVisible();
      await expectAccessible(page, colorScheme, "the survey with errors");

      await page.goto(
        `${BASE_PATH}/anfrage/${token}/zeitfenster?name=Guest+C&angebot=${slotIds[0]}`,
      );
      await expectAccessible(page, colorScheme, "the smaller window of the survey");

      // A guest who answered shares Abwesenheiten, beside the judge's Sitzungstage. Before the
      // answer below, which rules every window out and skips this step.
      const { id: guestId } = await db
        .insertInto("participant")
        .values({ appointment_id: appointmentId, name: "Guest D", type: "universal" })
        .returning("id")
        .executeTakeFirstOrThrow();
      await db
        .insertInto("participant_response")
        .values({ participant_id: guestId, slot_id: slotIds[0]!, status: "no" })
        .execute();
      await db
        .insertInto("absence")
        .values({ participant_id: guestId, start_day: "2099-12-22", end_day: "2100-01-10" })
        .execute();
      await db
        .insertInto("sitzungstag")
        .values({ user_id: judge.id, weekday: 2, start_time: null, end_time: null })
        .execute();
      await page.goto(`${BASE_PATH}/anfrage/${token}/abwesenheiten?teilnehmer=${guestId}`);
      await expect(page.getByText("Dienstags")).toBeVisible();
      await expectAccessible(page, colorScheme, "the Abwesenheiten of the survey");

      await page.goto(
        `${BASE_PATH}/anfrage/${token}/abwesenheiten/neu?teilnehmer=${guestId}&art=zeitraum`,
      );
      await page.getByRole("button", { name: "Speichern" }).click();
      await expect(page.getByText("Geben Sie ein gültiges Enddatum an.")).toBeVisible();
      await expectAccessible(page, colorScheme, "a new Abwesenheit with errors");

      await page.goto(`${BASE_PATH}/anfrage/${token}/zusammenfassung?name=Guest+C&keines=1`);
      await expectAccessible(page, colorScheme, "the survey review");

      await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();
      await skipAbsences(page);
      await expect(page).toHaveURL(/\/naechste-schritte\?teilnehmer=/);
      await expectAccessible(page, colorScheme, "the survey result");
    });

    test("the judge's overview, calendar and settings are accessible", async ({
      page,
      users,
      db,
    }) => {
      const judge = await users.create({ roles: ["richter"] });
      const { sitzungstagId } = await seedJudge(db, judge.id);
      await signIn(page, judge);
      await declineInCookieBanner(page);

      await expectPagesAccessible(page, colorScheme, [
        ["/overview", "the overview"],
        ["/kalender", "the calendar"],
        ["/kalender-abonnieren", "the calendar subscription"],
        ["/einstellungen", "the settings"],
        ["/einstellungen/sitzungstage/neu", "a new Sitzungstag"],
        [`/einstellungen/sitzungstage/${sitzungstagId}`, "a Sitzungstag"],
      ]);

      await page.goto(`${BASE_PATH}/einstellungen/sitzungstage/neu`);
      await page.getByRole("button", { name: "Speichern" }).click();
      await expect(page.getByRole("alert").first()).toBeVisible();
      await expectAccessible(page, colorScheme, "a new Sitzungstag with errors");
    });

    test("the judge's setup is accessible", async ({ page, users, db }) => {
      const judge = await users.create({ roles: ["richter"] });
      const { sitzungstagId } = await seedJudge(db, judge.id);
      await signIn(page, judge);
      await declineInCookieBanner(page);

      await expectPagesAccessible(page, colorScheme, [
        ["/einrichtung", "the setup of the Verhandlungszeiten and Sitzungstage"],
        [`/einrichtung/sitzungstage/${sitzungstagId}`, "a Sitzungstag in the setup"],
        ["/einrichtung/rueckmeldedatum", "the setup of the Rückmeldedatum"],
        ["/einrichtung/abgeschlossen", "the end of the setup"],
      ]);

      await page.goto(`${BASE_PATH}/einrichtung`);
      await page.getByLabel("Beginn", { exact: true }).fill("09:00");
      await page.getByRole("button", { name: "Weiter" }).click();
      await expect(page.getByRole("alert").first()).toBeVisible();
      await expectAccessible(page, colorScheme, "the setup with errors");

      await page.goto(`${BASE_PATH}/einrichtung/rueckmeldedatum`);
      await page.getByLabel("Gewünschte Rückmeldung in Werktagen").fill("61");
      await page.getByRole("button", { name: "Weiter" }).click();
      await expect(page.getByRole("alert").first()).toBeVisible();
      await expectAccessible(page, colorScheme, "the setup of the Rückmeldedatum with errors");
    });

    test("the pages of a draft Terminanfrage are accessible", async ({ page, users, db }) => {
      const judge = await users.create({ roles: ["richter"] });
      const { draft } = await seedJudge(db, judge.id);
      await signIn(page, judge);
      await declineInCookieBanner(page);

      await expectPagesAccessible(page, colorScheme, [
        ["/overview/new", "a new Terminanfrage"],
        [`/overview/new?entwurf=${draft.id}`, "a draft Terminanfrage"],
        [`/overview/${draft.id}/zeitfenster/neu`, "a new time slot"],
        [`/overview/${draft.id}/zeitfenster/${draft.slotIds[0]}`, "a time slot"],
        [
          `/overview/${draft.id}/verfahrensbeteiligte/neu?mit=safe-id`,
          "a new participant by SAFE-ID",
        ],
        [
          `/overview/${draft.id}/verfahrensbeteiligte/neu?mit=e-mail`,
          "a new participant by e-mail",
        ],
        [`/overview/${draft.id}/verfahrensbeteiligte/${draft.participantId}`, "a participant"],
        [`/overview/${draft.id}/confirm`, "the review of a draft"],
      ]);

      // Forms with errors.
      await page.goto(`${BASE_PATH}/overview/new`);
      await page.getByRole("button", { name: "Weiter" }).click();
      await expect(page.getByRole("alert").first()).toBeVisible();
      await expectAccessible(page, colorScheme, "a new Terminanfrage with errors");

      for (const method of ["safe-id", "e-mail"]) {
        await page.goto(`${BASE_PATH}/overview/${draft.id}/verfahrensbeteiligte/neu?mit=${method}`);
        await page.getByRole("button", { name: "Speichern" }).click();
        await expect(page.getByRole("alert").first()).toBeVisible();
        await expectAccessible(page, colorScheme, `a new participant by ${method} with errors`);
      }
    });

    test("the pages of an open and a confirmed Terminanfrage are accessible", async ({
      page,
      users,
      db,
    }) => {
      const judge = await users.create({ roles: ["richter"] });
      const { open, confirmed, firstWindow } = await seedJudge(db, judge.id);
      await signIn(page, judge);
      await declineInCookieBanner(page);

      await expectPagesAccessible(page, colorScheme, [
        [`/overview/${open.id}/created`, "the created page"],
        [`/overview/${open.id}`, "an open Terminanfrage"],
        [`/overview/${open.id}/select`, "the windows without any on a Sitzungstag"],
        [`/overview/${open.id}/select?wochentag=alle`, "the windows to choose a Termin from"],
        [`/overview/${open.id}/select/filter`, "the filters of the windows"],
        [`/overview/${open.id}/select/filter?minuten=75`, "the filters with an error"],
        [`/overview/${open.id}/select/startzeit?${firstWindow}`, "the Startzeit"],
        [
          `/overview/${open.id}/select/confirm?${firstWindow}&stunde=16&minute=0`,
          "the review of a Termin",
        ],
        [`/overview/${confirmed.id}/selected`, "the confirmed Termin"],
        [`/overview/${confirmed.id}`, "a confirmed Terminanfrage"],
      ]);
    });

    test("the empty overview is accessible", async ({ page, users }) => {
      await signIn(page, await users.create({ roles: ["richter"] }));
      await declineInCookieBanner(page);
      await expectAccessible(page, colorScheme, "the empty overview");
      await page.goto(`${BASE_PATH}/einstellungen`);
      await expectAccessible(page, colorScheme, "the empty settings");
    });

    test("the administration is accessible", async ({ page, users }) => {
      const judge = await users.create({ roles: ["richter"] });
      await users.allowedDomain();
      const admin = await users.createAdmin();
      await signIn(page, admin, { secondFactor: false });
      await declineInCookieBanner(page);

      // The second factor: its setup, with an error, and the code of a later session.
      await page.goto(`${BASE_PATH}/admin`);
      await expectAccessible(page, colorScheme, "the setup of the second factor");
      await page.getByRole("button", { name: "Einrichten" }).click();
      await expect(page.getByText("Geben Sie den 6-stelligen Code")).toBeVisible();
      await expectAccessible(page, colorScheme, "the setup of the second factor with an error");
      await passSecondFactor(page, admin);
      await page.context().clearCookies();
      await signIn(page, admin, { secondFactor: false });
      await declineInCookieBanner(page);
      await page.goto(`${BASE_PATH}/admin`);
      await expectAccessible(page, colorScheme, "the code of the second factor");
      await passSecondFactor(page, admin);

      await expectPagesAccessible(page, colorScheme, [
        ["/admin", "the administration"],
        [
          "/admin?rolle=richter&gericht=echte&sortierung=gericht-z-a",
          "the administration, filtered",
        ],
        ["/admin/users/neu/richter", "a new judge"],
        ["/admin/users/neu/admin", "a new administrator"],
        ["/admin/domains/neu", "a new domain"],
        // With a court in the field, which once lacked contrast in the dark colour scheme.
        [`/admin/users/${judge.id}`, "a judge to edit"],
        [`/admin/users/${admin.id}`, "the own account to edit"],
      ]);

      await page.goto(`${BASE_PATH}/admin/users/neu/richter`);
      await page.getByRole("button", { name: "Speichern" }).click();
      await expect(page.getByText("Wählen Sie ein Gericht aus", { exact: true })).toBeVisible();
      await expectAccessible(page, colorScheme, "a new judge with errors");

      await page.goto(`${BASE_PATH}/admin/domains/neu`);
      await page.getByRole("button", { name: "Speichern" }).click();
      await expect(page.getByText("Wählen Sie ein Gericht aus", { exact: true })).toBeVisible();
      await expectAccessible(page, colorScheme, "a new domain with errors");
    });
  });
}
