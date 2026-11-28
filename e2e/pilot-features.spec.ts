import type { Page } from "@playwright/test";

import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

const SETTINGS = `${BASE_PATH}/einstellungen`;
const NATIVE_DATE_TIME = "Datum und Uhrzeit mit der Auswahl Ihres Browsers eingeben";

const pilotCheckbox = (page: Page) => page.getByRole("checkbox", { name: NATIVE_DATE_TIME });

async function savePilotFeatures(page: Page) {
  await page
    .locator("form")
    .filter({ has: pilotCheckbox(page) })
    .getByRole("button", { name: "Speichern" })
    .click();
  await expect(page.getByText("Ihre Pilotfunktionen wurden gespeichert.")).toBeVisible();
}

test("a judge switches native date and time inputs on and off", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: judge.id,
      aktenzeichen: "574 C 1/26",
      court_code: "B2402",
      status: "draft",
      min_duration_minutes: 60,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const newSlot = `${BASE_PATH}/overview/${id}/zeitfenster/neu`;
  await signIn(page, judge);

  // Off by default: the separate fields of today.
  await page.goto(newSlot);
  await expect(
    page.getByRole("group", { name: "Datum" }).getByRole("textbox", { name: "Tag" }),
  ).toBeVisible();

  await page.goto(SETTINGS);
  await expect(pilotCheckbox(page)).not.toBeChecked();
  await pilotCheckbox(page).check();
  await savePilotFeatures(page);
  await expect(pilotCheckbox(page)).toBeChecked();
  expect(
    await db
      .selectFrom("pilot_feature")
      .select("feature")
      .where("user_id", "=", judge.id)
      .execute(),
  ).toEqual([{ feature: "native-date-time" }]);

  // On: one native input each for the date and the times. 09:00 to 10:30 Berlin time in January
  // is 08:00 to 09:30 UTC.
  await page.goto(newSlot);
  await expect(page.getByRole("textbox", { name: "Tag" })).toHaveCount(0);
  await page.getByLabel("Datum", { exact: true }).fill("2099-01-07");
  await page.getByLabel("Beginn", { exact: true }).fill("09:00");
  await page.getByLabel("Ende", { exact: true }).fill("08:00");
  await page.getByRole("button", { name: "Speichern" }).click();

  // A rejected submit shows the message and keeps what was entered in the native inputs.
  await expect(page.getByText("Die Endzeit muss nach der Startzeit liegen.")).toBeVisible();
  await expect(page.getByLabel("Datum", { exact: true })).toHaveValue("2099-01-07");
  await expect(page.getByLabel("Ende", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Ende", { exact: true }).fill("10:30");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${id}$`));
  expect(
    await db
      .selectFrom("time_slot")
      .select(["start_time", "end_time"])
      .where("appointment_id", "=", id)
      .execute(),
  ).toEqual([
    {
      start_time: new Date("2099-01-07T08:00:00Z"),
      end_time: new Date("2099-01-07T09:30:00Z"),
    },
  ]);

  // Off again: back to the separate fields.
  await page.goto(SETTINGS);
  await pilotCheckbox(page).uncheck();
  await savePilotFeatures(page);
  await page.goto(newSlot);
  await expect(
    page.getByRole("group", { name: "Datum" }).getByRole("textbox", { name: "Tag" }),
  ).toBeVisible();
  expect(
    await db.selectFrom("pilot_feature").selectAll().where("user_id", "=", judge.id).execute(),
  ).toEqual([]);
});
