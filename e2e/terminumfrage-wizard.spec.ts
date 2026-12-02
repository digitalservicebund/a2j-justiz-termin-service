import type { Page } from "@playwright/test";
import type { Kysely } from "kysely";

import type { Database } from "../app/database/types.ts";
import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

const STEP_1 = "Geben Sie die Verhandlungsdaten an";
const STEP_2 = "Geben Sie die Zeitfenster an";

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const slotRows = (page: Page) =>
  page
    .getByRole("table", { name: "Zeitfenster" })
    .getByRole("row")
    .filter({
      has: page.getByRole("button", { name: /löschen$/ }),
    });

const appointmentId = (page: Page) => new URL(page.url()).pathname.split("/")[3]!;

async function slotsOf(db: Kysely<Database>, id: string) {
  const rows = await db
    .selectFrom("time_slot")
    .select(["start_time", "end_time"])
    .where("appointment_id", "=", id)
    .orderBy("start_time")
    .execute();
  return rows.map((row) => ({
    start: new Date(row.start_time).getTime(),
    end: new Date(row.end_time!).getTime(),
  }));
}

test("a judge creates a Terminumfrage in two steps with suggested time slots", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  await db
    .insertInto("richter")
    .values({ user_id: judge.id, default_court_code: "B2402" })
    .execute();
  await db
    .insertInto("pilot_feature")
    .values({ user_id: judge.id, feature: "terminumfrage-wizard", enabled: true })
    .execute();
  // Tuesdays and Thursdays from 9:00 to 13:00.
  await db
    .insertInto("sitzungstag")
    .values([
      { user_id: judge.id, weekday: 2, start_time: "09:00", end_time: "13:00" },
      { user_id: judge.id, weekday: 4, start_time: "09:00", end_time: "13:00" },
    ])
    .execute();
  await signIn(page, judge);

  // Step 1: the details, without time slots.
  await page.goto(`${BASE_PATH}/overview/new`);
  await expect(heading(page, STEP_1)).toBeVisible();
  await expect(page.getByText("Schritt 1 von 2")).toBeVisible();
  await expect(page.getByRole("table", { name: "Zeitfenster" })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 1/26");
  await page.getByRole("textbox", { name: "Mindestdauer der Verhandlung in Minuten" }).fill("45");
  await button(page, "Weiter").click();

  // Step 2: four suggestions of 90 minutes on Sitzungstage, in four different weeks.
  await expect(heading(page, STEP_2)).toBeVisible();
  await expect(page.getByText("Schritt 2 von 2")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText(
    /Wir haben Ihnen 4 Zeitfenster vorgeschlagen\. Prüfen Sie sie\./,
  );
  await expect(slotRows(page)).toHaveCount(4);
  const id = appointmentId(page);
  const suggested = await slotsOf(db, id);
  expect(suggested).toHaveLength(4);
  for (const { start, end } of suggested) {
    expect(end - start).toBe(90 * 60_000);
    expect([2, 4]).toContain(new Date(start).getUTCDay());
  }
  const weeks = suggested.map(({ start }) => Math.floor((start / 86_400_000 + 3) / 7));
  expect(new Set(weeks).size).toBe(4);
  // No row warns about a holiday. The server uses the real date, so this only catches a regression
  // when a holiday at court B2402 (Baden-Württemberg) falls on a suggested Tuesday or Thursday,
  // such as Christi Himmelfahrt or Fronleichnam. The unit tests in slot-suggestions.test.ts and
  // suggest.server.test.ts cover the holiday rule with a fixed `now`.
  await expect(page.getByText(/^Feiertag:/)).toHaveCount(0);

  // Deleting a slot keeps its time from being suggested again.
  await slotRows(page)
    .first()
    .getByRole("button", { name: /löschen$/ })
    .click();
  await expect(slotRows(page)).toHaveCount(3);
  const [deleted] = suggested;
  expect(
    await db
      .selectFrom("draft_rejected_slot")
      .select(["start_time", "end_time"])
      .where("appointment_id", "=", id)
      .execute(),
  ).toEqual([{ start_time: new Date(deleted!.start), end_time: new Date(deleted!.end) }]);

  await button(page, "Zeitfenster vorschlagen").click();
  await expect(page.getByRole("alert")).toHaveText(
    /Wir haben das Zeitfenster am .* vorgeschlagen\./,
  );
  await expect(slotRows(page)).toHaveCount(4);
  const afterSuggestion = await slotsOf(db, id);
  for (const { start, end } of afterSuggestion) {
    expect(start < deleted!.end && deleted!.start < end).toBe(false);
  }

  // Going back keeps the slots, and going on again adds no new batch.
  await button(page, "Zurück").click();
  await expect(heading(page, STEP_1)).toBeVisible();
  await button(page, "Weiter").click();
  await expect(heading(page, STEP_2)).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await slotsOf(db, id)).toEqual(afterSuggestion);

  // The review leads back to the time slots.
  await button(page, "Weiter").click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/confirm$`));
  await button(page, "Zurück").click();
  await expect(heading(page, STEP_2)).toBeVisible();
});

test("a draft whose slots were all deleted gets no new batch", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  await db
    .insertInto("richter")
    .values({ user_id: judge.id, default_court_code: "B2402" })
    .execute();
  await db
    .insertInto("pilot_feature")
    .values({ user_id: judge.id, feature: "terminumfrage-wizard", enabled: true })
    .execute();
  await signIn(page, judge);

  await page.goto(`${BASE_PATH}/overview/new`);
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 2/26");
  await page.getByRole("textbox", { name: "Mindestdauer der Verhandlung in Minuten" }).fill("30");
  await button(page, "Weiter").click();

  // Without Sitzungstage, the suggestions fall back to weekdays and the page says so.
  await expect(heading(page, STEP_2)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Legen Sie Ihre Sitzungstage in den Einstellungen fest" }),
  ).toBeVisible();
  await expect(slotRows(page)).toHaveCount(4);
  while ((await slotRows(page).count()) > 0) {
    const count = await slotRows(page).count();
    await slotRows(page)
      .first()
      .getByRole("button", { name: /löschen$/ })
      .click();
    await expect(slotRows(page)).toHaveCount(count - 1);
  }

  await button(page, "Zurück").click();
  await button(page, "Weiter").click();
  await expect(heading(page, STEP_2)).toBeVisible();
  await expect(page.getByText("Sie haben keine Zeitfenster angegeben.")).toBeVisible();

  // The judge can still ask for one.
  await button(page, "Zeitfenster vorschlagen").click();
  await expect(slotRows(page)).toHaveCount(1);
});
