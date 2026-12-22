import type { Page } from "@playwright/test";

import { BASE_PATH, baseURL, expect, signIn, test } from "./fixtures.ts";

const SETTINGS = `${BASE_PATH}/einstellungen`;

async function fillSitzungstag(page: Page, weekday: string, start = "", end = "") {
  await page.getByRole("radio", { name: weekday }).check();
  await page.getByLabel("Beginn", { exact: true }).fill(start);
  await page.getByLabel("Ende", { exact: true }).fill(end);
  await page.getByRole("button", { name: "Speichern" }).click();
}

const rowTexts = (page: Page) =>
  page
    .getByRole("table", { name: "Sitzungstage" })
    .getByRole("row")
    .evaluateAll((rows) =>
      rows
        .slice(1)
        .map((row) => [...row.querySelectorAll("td")].slice(0, 2).map((cell) => cell.textContent)),
    );

test("a judge sets the Verhandlungszeiten and adds, changes and deletes Sitzungstage", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  await signIn(page, judge);

  await page
    .getByRole("navigation", { name: "Bereiche" })
    .getByRole("link", { name: "Einstellungen" })
    .click();
  await expect(page).toHaveURL(`${baseURL}/einstellungen`);
  await expect(
    page.getByRole("heading", { level: 2, name: "Verhandlungszeiten und Sitzungstage" }),
  ).toBeVisible();
  await expect(page.getByText("Sie haben keine Sitzungstage hinzugefügt.")).toBeVisible();

  // The general Verhandlungszeiten.
  const hours = page.getByRole("group", { name: "Übliche Verhandlungszeiten - Optional" });
  await hours.getByLabel("Beginn", { exact: true }).fill("08:30");
  await hours.getByLabel("Ende", { exact: true }).fill("16:00");
  await page.getByRole("button", { name: "Speichern" }).first().click();
  await expect(page.getByText("Gespeichert", { exact: true })).toBeVisible();
  await expect(hours.getByLabel("Beginn", { exact: true })).toHaveValue("08:30");

  await page.getByRole("link", { name: "Sitzungstag hinzufügen" }).click();
  await expect(page).toHaveURL(`${baseURL}/einstellungen/sitzungstage/neu`);
  await fillSitzungstag(page, "Donnerstag", "10:00", "15:30");
  await expect(page).toHaveURL(`${baseURL}/einstellungen`);

  await page.getByRole("link", { name: "Sitzungstag hinzufügen" }).click();
  // Without times of its own: the general ones apply.
  await fillSitzungstag(page, "Dienstag");

  expect(await rowTexts(page)).toEqual([
    ["Dienstag", ""],
    ["Donnerstag", "10:00 bis 15:30"],
  ]);

  await page.getByRole("link", { name: "Sitzungstag Donnerstag bearbeiten" }).click();
  await expect(page.getByRole("radio", { name: "Donnerstag" })).toBeChecked();
  await fillSitzungstag(page, "Mittwoch", "13:30", "15:00");

  await page.getByRole("button", { name: "Sitzungstag Dienstag löschen" }).click();

  expect(await rowTexts(page)).toEqual([["Mittwoch", "13:30 bis 15:00"]]);
  // Stored as Berlin wall-clock times, without a date or an offset.
  expect(
    await db
      .selectFrom("sitzungstag")
      .select(["weekday", "start_time", "end_time"])
      .where("user_id", "=", judge.id)
      .execute(),
  ).toEqual([{ weekday: 3, start_time: "13:30:00", end_time: "15:00:00" }]);
  expect(
    await db
      .selectFrom("richter")
      .select(["hearing_start_time", "hearing_end_time"])
      .where("user_id", "=", judge.id)
      .executeTakeFirst(),
  ).toEqual({ hearing_start_time: "08:30:00", hearing_end_time: "16:00:00" });

  // Emptied, the judge has no general Verhandlungszeiten any more.
  await hours.getByLabel("Beginn", { exact: true }).fill("");
  await hours.getByLabel("Ende", { exact: true }).fill("");
  await page.getByRole("button", { name: "Speichern" }).first().click();
  await expect(page.getByText("Gespeichert", { exact: true })).toBeVisible();
  expect(
    await db
      .selectFrom("richter")
      .select(["hearing_start_time", "hearing_end_time"])
      .where("user_id", "=", judge.id)
      .executeTakeFirst(),
  ).toEqual({ hearing_start_time: null, hearing_end_time: null });
});

test("the forms show what is wrong and save nothing", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  await signIn(page, judge);
  await page.goto(SETTINGS);

  const hours = page.getByRole("group", { name: "Übliche Verhandlungszeiten - Optional" });
  await hours.getByLabel("Beginn", { exact: true }).fill("16:00");
  await hours.getByLabel("Ende", { exact: true }).fill("08:00");
  await page.getByRole("button", { name: "Speichern" }).first().click();
  await expect(page.getByText("Die Endzeit muss nach der Startzeit liegen")).toBeVisible();
  await expect(hours.getByLabel("Beginn", { exact: true })).toHaveValue("16:00");

  await page.goto(`${SETTINGS}/sitzungstage/neu`);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Wählen Sie einen Sitzungstag aus")).toBeVisible();

  await fillSitzungstag(page, "Montag", "12:00", "09:00");
  await expect(page.getByText("Die Endzeit muss nach der Startzeit liegen")).toBeVisible();

  await fillSitzungstag(page, "Montag", "09:00", "");
  await expect(page.getByText("Geben Sie eine gültige Endzeit an")).toBeVisible();

  await fillSitzungstag(page, "Montag");
  await page.getByRole("link", { name: "Sitzungstag hinzufügen" }).click();
  await fillSitzungstag(page, "Montag", "11:00", "14:00");
  await expect(
    page.getByText(
      "Montag ist schon ein Sitzungstag. Ändern Sie seine Verhandlungszeiten in der Tabelle",
    ),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: "Montag" })).toBeChecked();

  await page.getByRole("link", { name: "Abbrechen" }).click();
  await expect(page).toHaveURL(`${baseURL}/einstellungen`);
  const rows = await db
    .selectFrom("sitzungstag")
    .select("id")
    .where("user_id", "=", judge.id)
    .execute();
  expect(rows).toHaveLength(1);
  expect(
    await db
      .selectFrom("richter")
      .select("hearing_start_time")
      .where("user_id", "=", judge.id)
      .executeTakeFirst(),
  ).toEqual({ hearing_start_time: null });
});

test("a judge cannot see or change another judge's Sitzungstag", async ({ page, users, db }) => {
  const other = await users.create({ roles: ["richter"] });
  const { id } = await db
    .insertInto("sitzungstag")
    .values({ user_id: other.id, weekday: 1, start_time: null, end_time: null })
    .returning("id")
    .executeTakeFirstOrThrow();

  await signIn(page, await users.create({ roles: ["richter"] }));
  expect((await page.goto(`${SETTINGS}/sitzungstage/${id}`))?.status()).toBe(404);
  expect((await page.request.post(SETTINGS, { form: { intent: `delete:${id}` } })).status()).toBe(
    404,
  );
  expect(
    await db.selectFrom("sitzungstag").select("id").where("id", "=", id).executeTakeFirst(),
  ).toBeDefined();
});

test("an admin has settings of their own", async ({ page, users }) => {
  await signIn(page, await users.createAdmin());
  await page
    .getByRole("navigation", { name: "Bereiche" })
    .getByRole("link", { name: "Einstellungen" })
    .click();
  await expect(page.getByText("Sie haben keine Sitzungstage hinzugefügt.")).toBeVisible();
});

test.describe("with JavaScript", () => {
  test.use({ javaScriptEnabled: true });

  test("the settings save themselves, without a Speichern button", async ({ page, users }) => {
    const judge = await users.create({ roles: ["richter"] });
    await signIn(page, judge);
    await page.goto(SETTINGS);

    await expect(page.getByRole("button", { name: "Speichern" })).toHaveCount(0);
    const hours = page.getByRole("group", { name: "Übliche Verhandlungszeiten - Optional" });
    await hours.getByLabel("Beginn", { exact: true }).fill("08:30");
    // Complete times save themselves, without a word.
    const hoursSaved = page.waitForResponse((response) => response.request().method() === "POST");
    await hours.getByLabel("Ende", { exact: true }).fill("16:00");
    await hoursSaved;

    const more = page.getByRole("button", { name: "Einen Werktag mehr" });
    const numberSaved = page.waitForResponse((response) => response.request().method() === "POST");
    await more.click();
    await numberSaved;
    await expect(more).toBeFocused();
    await expect(page.getByText("Gespeichert")).toHaveCount(0);

    await page.reload();
    await expect(hours.getByLabel("Beginn", { exact: true })).toHaveValue("08:30");
    await expect(hours.getByLabel("Ende", { exact: true })).toHaveValue("16:00");
    await expect(
      page.getByRole("spinbutton", {
        name: "Gewünschte Rückmeldung in Arbeitstagen (Montag bis Freitag)",
      }),
    ).not.toHaveValue("3");
  });
});
