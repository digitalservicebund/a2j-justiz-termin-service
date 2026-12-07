import type { Page } from "@playwright/test";
import type { Kysely } from "kysely";

import type { Database } from "../app/database/types.ts";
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

// Saving records a choice for every pilot feature. This test only looks at the native inputs.
const choices = (db: Kysely<Database>, userId: string) =>
  db
    .selectFrom("pilot_feature")
    .select(["feature", "enabled"])
    .where("feature", "=", "native-date-time")
    .where("user_id", "=", userId)
    .execute();

test("a judge has native date and time inputs by default and switches them off and on", async ({
  page,
  users,
  db,
}) => {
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

  // On by default, without a choice: one native input each for the date and the times. 09:00 to
  // 10:30 Berlin time in January is 08:00 to 09:30 UTC.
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
  expect(await choices(db, judge.id)).toEqual([]);

  // Off: the separate fields, and the choice is kept against the default.
  await page.goto(SETTINGS);
  await expect(pilotCheckbox(page)).toBeChecked();
  await pilotCheckbox(page).uncheck();
  await savePilotFeatures(page);
  await expect(pilotCheckbox(page)).not.toBeChecked();
  expect(await choices(db, judge.id)).toEqual(
    expect.arrayContaining([
      { feature: "native-date-time", enabled: false },
      { feature: "min-duration", enabled: false },
    ]),
  );
  await page.goto(newSlot);
  await expect(
    page.getByRole("group", { name: "Datum" }).getByRole("textbox", { name: "Tag" }),
  ).toBeVisible();

  // On again: back to the native inputs.
  await page.goto(SETTINGS);
  await pilotCheckbox(page).check();
  await savePilotFeatures(page);
  expect(await choices(db, judge.id)).toEqual(
    expect.arrayContaining([
      { feature: "native-date-time", enabled: true },
      { feature: "min-duration", enabled: false },
    ]),
  );
  await page.goto(newSlot);
  await expect(page.getByLabel("Datum", { exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Tag" })).toHaveCount(0);
});
