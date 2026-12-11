import { randomUUID } from "node:crypto";

import type { Kysely } from "kysely";

import type { AppointmentStatus, Database } from "../app/database/types.ts";
import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

async function seed(
  db: Kysely<Database>,
  userId: string,
  aktenzeichen: string,
  status: AppointmentStatus,
  confirmed?: { start: string; end: string },
) {
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen,
      // A confirmed appointment needs its slot, so it is confirmed once the slot exists.
      status: confirmed ? "open" : status,
      universal_token: status === "draft" ? null : `token-${randomUUID()}`,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (confirmed) {
    const slot = await db
      .insertInto("time_slot")
      .values({ appointment_id: id, start_time: confirmed.start, end_time: confirmed.end })
      .returning("id")
      .executeTakeFirstOrThrow();
    await db
      .updateTable("appointment")
      .set({
        status,
        confirmed_slot_id: slot.id,
        confirmed_start_time: confirmed.start,
        confirmed_end_time: confirmed.end,
      })
      .where("id", "=", id)
      .execute();
  }
  return id;
}

test("overview lists the user's termin surveys with their status, grouped by status", async ({
  page,
  users,
  db,
}) => {
  const user = await users.create({ roles: ["richter"] });
  const other = await users.create({ roles: ["richter"] });
  await seed(db, user.id, "574 C 1/26", "cancelled");
  await seed(db, user.id, "574 C 2/26", "open");
  // 15:30 Berlin time in November is 14:30 UTC; 13:30 in August is 11:30 UTC.
  await seed(db, user.id, "574 C 3/26", "confirmed", {
    start: "2099-11-09T14:30:00Z",
    end: "2099-11-09T15:30:00Z",
  });
  await seed(db, user.id, "574 C 4/26", "confirmed", {
    start: "2020-08-03T11:30:00Z",
    end: "2020-08-03T12:30:00Z",
  });
  const draftId = await seed(db, user.id, "574 C 5/26", "draft");
  await seed(db, other.id, "574 C 9/26", "open");

  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview`);

  await expect(page.getByRole("heading", { name: "Übersicht" })).toBeAttached();
  await expect(page.getByRole("link", { name: "Terminanfrage erstellen" })).toBeVisible();
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText("574 C 5/26");
  await expect(rows.first()).toContainText("Entwurf");
  await expect(
    page.getByRole("row", { name: /574 C 1\/26.*Kein Zeitfenster passt/ }),
  ).toBeVisible();
  await expect(
    page.locator(".kern-badge--warning", { hasText: "Kein Zeitfenster passt" }),
  ).toBeVisible();
  await expect(page.locator(".kern-badge--danger")).toHaveCount(0);
  await expect(
    page.getByRole("row", { name: /574 C 2\/26.*Offen für Rückmeldungen/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("row", { name: /574 C 3\/26.*Termin ist \p{L}+, 9\. November 2099 um 15:30/u }),
  ).toBeVisible();
  // An appointment that is over loses the announcement and is greyed out.
  const past = page.getByRole("row", { name: /574 C 4\/26/ });
  await expect(past).toContainText(/\p{L}+, 3\. August 2020 um 13:30/u);
  await expect(past).not.toContainText("Termin ist");
  // Only the judge's own appointments are listed.
  await expect(page.getByText("574 C 9/26")).toHaveCount(0);

  // A draft may be incomplete, so it continues in the form.
  await page.getByRole("link", { name: "Terminanfrage 574 C 5/26 öffnen" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${draftId}$`));
});

test("overview tells a user without appointments that there are none", async ({ page, users }) => {
  await signIn(page, await users.create());
  await page.goto(`${BASE_PATH}/overview`);

  await expect(page.getByText("Sie haben keine Terminanfrage.")).toBeVisible();
  await expect(page.getByRole("columnheader")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Problem mit dieser Seite melden" })).toBeVisible();
});

test("overview sorts and filters the termin surveys", async ({ page, users, db }) => {
  const user = await users.create({ roles: ["richter"] });
  await seed(db, user.id, "574 C 10/26", "open");
  await seed(db, user.id, "574 C 2/26", "open");
  await seed(db, user.id, "574 C 3/26", "draft");

  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview`);
  const aktenzeichen = page.locator("tbody tr td:first-child");
  await expect(aktenzeichen).toHaveText(["574 C 3/26", "574 C 2/26", "574 C 10/26"]);

  // Without JavaScript the choice only applies once the form is submitted.
  await page.getByLabel("Sortieren").selectOption("aktenzeichen");
  await page.getByRole("button", { name: "Anwenden" }).click();
  await expect(page).toHaveURL(/sort=aktenzeichen/);
  await expect(aktenzeichen).toHaveText(["574 C 2/26", "574 C 3/26", "574 C 10/26"]);

  await page.getByLabel("Filter").selectOption("open");
  await page.getByRole("button", { name: "Anwenden" }).click();
  await expect(page).toHaveURL(/filter=open/);
  await expect(aktenzeichen).toHaveText(["574 C 2/26", "574 C 10/26"]);

  await page.getByLabel("Filter").selectOption("cancelled");
  await page.getByRole("button", { name: "Anwenden" }).click();
  await expect(page.getByText("Keine Terminanfragen für diesen Filter.")).toBeVisible();
});

test("overview ignores an invalid sort and filter", async ({ page, users, db }) => {
  const user = await users.create({ roles: ["richter"] });
  await seed(db, user.id, "574 C 1/26", "open");

  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview?sort=bogus&filter=bogus`);

  await expect(page.getByRole("cell", { name: "574 C 1/26", exact: true })).toBeVisible();
  await expect(page.getByLabel("Sortieren")).toHaveValue("status");
  await expect(page.getByLabel("Filter")).toHaveValue("none");
});

test("overview shows a party the sidebar with the overview and the calendar subscription linked", async ({
  page,
  users,
}) => {
  await signIn(page, await users.create());
  await page.goto(`${BASE_PATH}/overview`);

  const nav = page.getByRole("navigation", { name: "Bereiche" });
  await expect(nav.getByRole("link", { name: "Übersicht" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(nav.getByRole("link", { name: "Kalender", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Kalender abonnieren" })).toBeVisible();
  await expect(nav.getByRole("link")).toHaveCount(3);
  // The settings are for judges only.
  await expect(nav.getByText("Einstellungen")).toHaveCount(0);
});

test("a richter can open the create-termin page from the overview", async ({ page, users }) => {
  await signIn(page, await users.create({ roles: ["richter"] }));
  await page.goto(`${BASE_PATH}/overview`);

  await page.getByRole("link", { name: "Terminanfrage erstellen" }).click();

  await expect(page).toHaveURL(/\/overview\/new$/);
  await expect(page.getByRole("heading", { name: "Verhandlungsdaten" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Aktenzeichen" })).toBeVisible();
});

test("a cancelled termin survey opens a detail page with its time windows", async ({
  page,
  users,
  db,
}) => {
  const user = await users.create({ roles: ["richter"] });
  const id = await seed(db, user.id, "574 C 65412/26", "cancelled");
  // 10:00 to 14:00 and 09:00 to 11:00 Berlin time in September are 08:00 to 12:00 and 07:00 to 09:00 UTC.
  await db
    .insertInto("time_slot")
    .values([
      { appointment_id: id, start_time: "2026-09-17T08:00:00Z", end_time: "2026-09-17T12:00:00Z" },
      { appointment_id: id, start_time: "2026-09-21T07:00:00Z", end_time: "2026-09-21T09:00:00Z" },
    ])
    .execute();

  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview`);
  await page.getByRole("link", { name: "Terminanfrage 574 C 65412/26 öffnen" }).click();

  await expect(page).toHaveURL(new RegExp(`/overview/${id}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Es gibt leider kein Zeitfenster, an dem alle Verfahrensbeteiligten Zeit haben.",
  );
  await expect(page.getByText("Starten Sie eine neue Terminanfrage.")).toBeVisible();
  const sidebar = page.getByRole("navigation", { name: "Bereiche" });
  await expect(sidebar.getByRole("link", { name: "Übersicht" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(sidebar.getByRole("link", { name: "Kalender abonnieren" })).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "Donnerstag, 17. September 2026", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("cell", { name: "10:00 bis 14:00", exact: true })).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "Montag, 21. September 2026", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("cell", { name: "09:00 bis 11:00", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "Zur Übersicht" }).click();
  await expect(page).toHaveURL(/\/overview$/);
  await page.goBack();

  await page.getByRole("link", { name: "Terminanfrage erstellen" }).click();
  await expect(page).toHaveURL(/\/overview\/new$/);
});

test("another judge cannot open the detail page of a termin survey", async ({
  page,
  users,
  db,
}) => {
  const owner = await users.create({ roles: ["richter"] });
  const other = await users.create({ roles: ["richter"] });
  const id = await seed(db, owner.id, "574 C 7/26", "cancelled");

  await signIn(page, other);
  const response = await page.goto(`${BASE_PATH}/overview/${id}`);

  expect(response?.status()).toBe(404);
});

test("a confirmed termin survey opens a detail page announcing the date", async ({
  page,
  users,
  db,
}) => {
  const user = await users.create({ roles: ["richter"] });
  // 15:30 Berlin time in November is 14:30 UTC.
  const id = await seed(db, user.id, "574 C 65412/26", "confirmed", {
    start: "2099-11-09T14:30:00Z",
    end: "2099-11-09T15:30:00Z",
  });

  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview`);
  await page.getByRole("link", { name: "Terminanfrage 574 C 65412/26 öffnen" }).click();

  await expect(page).toHaveURL(new RegExp(`/overview/${id}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^Der Termin ist am \p{L}+, dem 9\. November 2099 um 15:30\.$/u,
  );
  await expect(page.getByText(/^Termin ist \p{L}+, 9\. November 2099 um 15:30$/u)).toHaveCount(0);
  await expect(page.getByText("574 C 65412/26", { exact: true }).last()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Zeitfenster" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Zurück zu den Terminanfragen" })).toHaveCount(0);

  await page.getByRole("link", { name: "Zur Übersicht" }).click();
  await expect(page).toHaveURL(/\/overview$/);
});

test("an open termin survey opens a detail page with its survey link", async ({
  page,
  users,
  db,
}) => {
  const user = await users.create({ roles: ["richter"] });
  const id = await seed(db, user.id, "574 C 65412/26", "open");
  await db
    .insertInto("time_slot")
    .values([
      { appointment_id: id, start_time: "2026-09-17T08:00:00Z", end_time: "2026-09-17T12:00:00Z" },
      { appointment_id: id, start_time: "2026-09-21T07:00:00Z", end_time: "2026-09-21T09:00:00Z" },
    ])
    .execute();

  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview`);
  await page.getByRole("link", { name: "Terminanfrage 574 C 65412/26 öffnen" }).click();

  await expect(page).toHaveURL(new RegExp(`/overview/${id}$`));
  await expect(page.getByText("Offen für Rückmeldungen")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Es haben noch keine Verfahrensbeteiligten ihre Verfügbarkeiten angegeben.",
  );
  const banner = page.locator(".kern-alert--info");
  await expect(banner.getByRole("link", { name: "Zeitfenster überprüfen" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Zur Übersicht", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "10:00 bis 14:00", exact: true })).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "Montag, 21. September 2026", exact: true }),
  ).toBeVisible();

  // The copy button needs JavaScript, so without it the link has to be easy to copy by hand.
  await expect(page.getByRole("button", { name: /kopieren/ })).toHaveCount(0);
  const { universal_token } = await db
    .selectFrom("appointment")
    .select("universal_token")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  const link = page.getByRole("textbox", { name: "Link zur Terminanfrage" });
  await expect(link).toHaveValue(new RegExp(`/anfrage/${universal_token}$`));
  await expect(link).toHaveAttribute("readonly", "");
  await expect(link).toHaveAccessibleDescription(/Strg\+C/);

  // The whole link, which is long, is visible and can be selected with the keyboard.
  await link.click();
  await page.keyboard.press("ControlOrMeta+A");
  const { selected, scrolls } = await link.evaluate((element: HTMLTextAreaElement) => ({
    selected: element.value.slice(element.selectionStart, element.selectionEnd),
    scrolls: element.scrollHeight > element.clientHeight,
  }));
  expect(selected).toBe(await link.inputValue());
  expect(scrolls).toBe(false);
});

test("a past termin opens a detail page that looks back at it", async ({ page, users, db }) => {
  const user = await users.create({ roles: ["richter"] });
  // 13:30 Berlin time in August is 11:30 UTC.
  const id = await seed(db, user.id, "574 C 65412/26", "confirmed", {
    start: "2020-08-03T11:30:00Z",
    end: "2020-08-03T12:30:00Z",
  });
  await db
    .insertInto("time_slot")
    .values({
      appointment_id: id,
      start_time: "2020-07-27T08:00:00Z",
      end_time: "2020-07-27T12:00:00Z",
    })
    .execute();

  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview/${id}`);

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^Der Termin war am \p{L}+, dem 3\. August 2020 um 13:30\.$/u,
  );
  await expect(page.getByRole("link", { name: "Zur Übersicht" })).toBeVisible();
  await expect(page.locator(".kern-badge")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Zeitfenster" })).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "Montag, 27. Juli 2020", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("cell", { name: "10:00 bis 14:00", exact: true })).toBeVisible();
});
