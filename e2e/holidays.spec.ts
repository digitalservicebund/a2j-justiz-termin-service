import type { Page } from "@playwright/test";

import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

const field = (page: Page, group: string, label: string) =>
  page.getByRole("group", { name: group, exact: true }).getByRole("textbox", { name: label });

async function addSlot(page: Page, day: string, month: string, year: string) {
  await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();
  await field(page, "Datum", "Tag").fill(day);
  await field(page, "Datum", "Monat").fill(month);
  await field(page, "Datum", "Jahr").fill(year);
  await field(page, "Beginn", "Stunde").fill("09");
  await field(page, "Beginn", "Minute").fill("00");
  await field(page, "Ende", "Stunde").fill("11");
  await field(page, "Ende", "Minute").fill("00");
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
  await addSlot(page, "5", "1", "2099");
  await expect(page.getByText(/Feiertag/)).toHaveCount(0);

  // Heilige Drei Könige in Bavaria, and the Friedensfest in Augsburg.
  await addSlot(page, "6", "1", "2099");
  await addSlot(page, "8", "8", "2099");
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
