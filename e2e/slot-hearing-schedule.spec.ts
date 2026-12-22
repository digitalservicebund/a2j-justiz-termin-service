import type { Page } from "@playwright/test";

import { addSitzungstag, setHearingHours } from "../app/adapters/users/sitzungstage.server.ts";
import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const warning = (page: Page) =>
  page.getByRole("alert").filter({ hasText: "Bitte überprüfen Sie das Zeitfenster." });

test("a new time slot starts with the judge's Verhandlungszeiten and warns outside the Sitzungstage", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  await setHearingHours(db, judge.id, {
    start: Temporal.PlainTime.from("08:30"),
    end: Temporal.PlainTime.from("16:00"),
  });
  await addSitzungstag(db, judge.id, { weekday: 2, hours: null });
  await addSitzungstag(db, judge.id, {
    weekday: 4,
    hours: { start: Temporal.PlainTime.from("13:00"), end: Temporal.PlainTime.from("17:00") },
  });
  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/overview/new`);
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 3/99");

  // The general Verhandlungszeiten, not those of a Sitzungstag, and no date.
  await page.getByRole("button", { name: "Zeitfenster manuell hinzufügen" }).click();
  await expect(field(page, "Datum")).toHaveValue("");
  await expect(field(page, "Beginn")).toHaveValue("08:30");
  await expect(field(page, "Ende")).toHaveValue("16:00");

  // 2099-01-05 is a Monday: warned, then saved by a second "Speichern".
  await field(page, "Datum").fill("2099-01-05");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(warning(page)).toContainText(
    "Der 5. Januar 2099 ist ein Montag. Ihre Sitzungstage sind Dienstag und Donnerstag.",
  );
  await expect(field(page, "Beginn")).toHaveValue("08:30");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(/\/overview\/new\?entwurf=/);

  // A Thursday is saved at once. (6 January would be a holiday at the default court in Bayern.)
  await page.getByRole("button", { name: "Zeitfenster manuell hinzufügen" }).click();
  await field(page, "Datum").fill("2099-01-08");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(/\/overview\/new\?entwurf=/);

  const rows = page.getByRole("table", { name: "Zeitfenster" }).locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("08:30 bis 16:00");

  // Editing keeps the slot's own values.
  await rows
    .nth(0)
    .getByRole("button", { name: /bearbeiten$/ })
    .click();
  await expect(field(page, "Datum")).toHaveValue("2099-01-05");
  await expect(field(page, "Beginn")).toHaveValue("08:30");
});
