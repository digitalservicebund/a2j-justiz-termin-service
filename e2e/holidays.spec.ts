import type { Page } from "@playwright/test";

import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const warning = (page: Page) =>
  page.getByRole("alert").filter({ hasText: "Bitte überprüfen Sie das Zeitfenster." });

// Adds a slot from 09:00 to 11:00 on a day "YYYY-MM-DD", through the native date and time inputs.
// On a holiday the first "Speichern" only warns, and the second, with the same values, saves.
async function addSlot(page: Page, day: string, warned?: string) {
  await page.getByRole("button", { name: "Zeitfenster manuell hinzufügen" }).click();
  await field(page, "Datum").fill(day);
  await field(page, "Beginn").fill("09:00");
  await field(page, "Ende").fill("11:00");
  await page.getByRole("button", { name: "Speichern" }).click();
  if (warned) {
    await expect(page).toHaveURL(/\/zeitfenster\/neu$/);
    await expect(warning(page)).toContainText(warned);
    await expect(field(page, "Datum")).toHaveValue(day);
    await page.getByRole("button", { name: "Speichern" }).click();
  }
  await expect(page).toHaveURL(/\/overview\/new\?entwurf=/);
}

test("a judge is warned about a time slot on a public holiday at the court", async ({
  page,
  users,
}) => {
  // Amtsgericht Augsburg: Bavarian holidays and the Augsburger Hohes Friedensfest.
  const judge = await users.create({ roles: ["richter"], courtCode: "D2102" });
  await signIn(page, judge);

  await page.goto(`${BASE_PATH}/overview/new`);
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 1/99");

  // A working day: no warning.
  await addSlot(page, "2099-01-05");
  await expect(page.getByText(/Feiertag/)).toHaveCount(0);

  // Heilige Drei Könige in Bavaria, and the Friedensfest in Augsburg.
  await addSlot(
    page,
    "2099-01-06",
    "Am 6. Januar 2099 ist Feiertag am Gericht (Heilige Drei Könige).",
  );
  await addSlot(
    page,
    "2099-08-08",
    "Am 8. August 2099 ist Feiertag am Gericht (Augsburger Friedensfest).",
  );
  const rows = page.getByRole("table", { name: "Zeitfenster" }).locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(page.getByRole("alert")).toContainText("2 Zeitfenster liegen auf einem Feiertag.");
  await expect(rows.nth(0)).not.toContainText("Feiertag");
  await expect(rows.nth(1)).toContainText("Feiertag: Heilige Drei Könige");
  await expect(rows.nth(2)).toContainText("Feiertag: Augsburger Friedensfest");

  // The review warns as well, and the Terminanfrage can still be created.
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).toHaveURL(/\/confirm$/);
  await expect(page.getByRole("alert")).toContainText("2 Zeitfenster liegen auf einem Feiertag.");
  await expect(page.getByText("Feiertag: Augsburger Friedensfest")).toBeVisible();
  await page.getByRole("button", { name: "Terminanfrage erstellen" }).click();
  await expect(page).toHaveURL(/\/created$/);
});

test("the warning comes back when the judge changes the date after it", async ({ page, users }) => {
  const judge = await users.create({ roles: ["richter"] });
  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/overview/new`);
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 2/99");

  await page.getByRole("button", { name: "Zeitfenster manuell hinzufügen" }).click();
  await field(page, "Datum").fill("2099-12-25");
  await field(page, "Beginn").fill("09:00");
  await field(page, "Ende").fill("11:00");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(warning(page)).toContainText(
    "Am 25. Dezember 2099 ist bundesweiter Feiertag (1. Weihnachtstag).",
  );

  // Another holiday: warned again instead of saved.
  await field(page, "Datum").fill("2099-12-26");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(/\/zeitfenster\/neu$/);
  await expect(warning(page)).toContainText(
    "Am 26. Dezember 2099 ist bundesweiter Feiertag (2. Weihnachtstag).",
  );

  // Errors come before warnings.
  await field(page, "Ende").fill("08:00");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Die Endzeit muss nach der Startzeit liegen")).toBeVisible();
  await expect(warning(page)).toHaveCount(0);

  // Corrected, it warns once more, and the second "Speichern" saves.
  await field(page, "Ende").fill("11:00");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(warning(page)).toBeVisible();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(/\/overview\/new\?entwurf=/);
  await expect(page.getByRole("table", { name: "Zeitfenster" }).locator("tbody tr")).toContainText(
    "Feiertag: 2. Weihnachtstag",
  );
});
