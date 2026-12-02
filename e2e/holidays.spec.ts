import type { Page } from "@playwright/test";

import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

// Adds a slot from 09:00 to 11:00 on a day "YYYY-MM-DD", through the native date and time inputs.
async function addSlot(page: Page, day: string) {
  await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();
  await field(page, "Datum").fill(day);
  await field(page, "Beginn").fill("09:00");
  await field(page, "Ende").fill("11:00");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(/\/overview\/new\?entwurf=/);
}

test("a judge is warned about a time slot on a public holiday at the court", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  // Amtsgericht Augsburg: Bavarian holidays and the Augsburger Hohes Friedensfest.
  await db
    .insertInto("richter")
    .values({ user_id: judge.id, default_court_code: "D2102" })
    .execute();
  await signIn(page, judge);

  await page.goto(`${BASE_PATH}/overview/new`);
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 1/99");
  await page.getByRole("textbox", { name: "Mindestdauer der Verhandlung in Minuten" }).fill("60");

  // A working day: no warning.
  await addSlot(page, "2099-01-05");
  await expect(page.getByText(/Feiertag/)).toHaveCount(0);

  // Heilige Drei Könige in Bavaria, and the Friedensfest in Augsburg.
  await addSlot(page, "2099-01-06");
  await addSlot(page, "2099-08-08");
  const rows = page.getByRole("table", { name: "Zeitfenster" }).locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(page.getByRole("alert")).toContainText("2 Zeitfenster liegen auf einem Feiertag.");
  await expect(rows.nth(0)).not.toContainText("Feiertag");
  await expect(rows.nth(1)).toContainText("Feiertag: Heilige Drei Könige");
  await expect(rows.nth(2)).toContainText("Feiertag: Augsburger Friedensfest");

  // The review warns as well, and the Terminumfrage can still be created.
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).toHaveURL(/\/confirm$/);
  await expect(page.getByRole("alert")).toContainText("2 Zeitfenster liegen auf einem Feiertag.");
  await expect(page.getByText("Feiertag: Augsburger Friedensfest")).toBeVisible();
  await page.getByRole("button", { name: "Terminumfrage erstellen" }).click();
  await expect(page).toHaveURL(/\/created$/);
});
