import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";
import type { Kysely } from "kysely";

import { isWeekend } from "../app/core/domain/time/response-deadline.ts";
import { berlinDay } from "../app/core/domain/time/time-zone.ts";
import type { Database } from "../app/database/types.ts";
import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

// The Berlin day `days` days from today, "YYYY-MM-DD", as a native date input takes it.
const inDays = (days: number) => berlinDay(new Date(Date.now() + days * 24 * 60 * 60 * 1000));

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
// The native date input, not the section it sits in, which has the same name.
const deadlineField = (page: Page) =>
  page.getByLabel("Rückmeldedatum", { exact: true }).and(page.locator("input"));

const BEFORE_DEADLINE =
  "Dieses Zeitfenster liegt vor dem Ende des Rückmeldedatums. Verfahrensbeteiligte haben möglicherweise noch nicht geantwortet.";

// Adds a slot from 09:00 to 11:00 on a day "YYYY-MM-DD".
async function addSlot(page: Page, day: string) {
  await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();
  await field(page, "Datum").fill(day);
  await field(page, "Beginn").fill("09:00");
  await field(page, "Ende").fill("11:00");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(/\/overview\/new\?entwurf=/);
}

// An open Terminanfrage with one slot in 2099 and the given Rückmeldedatum.
async function seedOpen(
  db: Kysely<Database>,
  userId: string,
  aktenzeichen: string,
  responseDeadline: string | null,
) {
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen,
      status: "open",
      universal_token: randomUUID(),
      court_code: "B2402",
      response_deadline: responseDeadline,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("time_slot")
    .values([
      { appointment_id: id, start_time: "2099-11-09T14:30:00Z", end_time: "2099-11-09T17:00:00Z" },
      { appointment_id: id, start_time: "2099-11-13T08:00:00Z", end_time: "2099-11-13T12:00:00Z" },
    ])
    .execute();
  return id;
}

test("a judge creates a Terminanfrage with a Rückmeldedatum, which the guests see", async ({
  page,
  browser,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"], courtCode: "B2402" });
  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/overview/new`);

  // Proposed: five working days after today, so at least a week ahead and never on a weekend.
  await expect(page.getByRole("heading", { name: "Rückmeldedatum" })).toBeVisible();
  await expect(
    page.getByText("Verfahrensbeteiligte können bis 23:59 Uhr an diesem Tag antworten."),
  ).toBeVisible();
  const proposed = await deadlineField(page).inputValue();
  expect(proposed >= inDays(7)).toBe(true);
  expect(isWeekend(proposed)).toBe(false);

  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 8/99");
  await addSlot(page, inDays(30));
  await addSlot(page, inDays(31));
  // Saving a slot kept the proposed Rückmeldedatum with the draft.
  await expect(deadlineField(page)).toHaveValue(proposed);

  // In the past: an error. Today would be allowed.
  await deadlineField(page).fill(inDays(-1));
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(
    page.getByText("Das Rückmeldedatum darf nicht in der Vergangenheit liegen."),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/overview\/new\?entwurf=/);

  // Empty: required.
  await deadlineField(page).fill("");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByText("Geben Sie ein Rückmeldedatum an.")).toBeVisible();

  // On the day of the first slot: allowed, but that slot is pointed out.
  await deadlineField(page).fill(inDays(30));
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).toHaveURL(/\/confirm$/);
  await expect(
    page.getByText("Ein Zeitfenster liegt vor dem Ende des Rückmeldedatums."),
  ).toBeVisible();
  await expect(page.getByText(BEFORE_DEADLINE)).toHaveCount(1);
  await expect(page.getByText(/, 23:59 Uhr$/)).toBeVisible();

  // Back on the draft page the slot carries the note as well.
  await page.getByRole("button", { name: "Zurück" }).click();
  await expect(page.getByText(BEFORE_DEADLINE)).toHaveCount(1);
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Terminanfrage erstellen" }).click();
  await expect(page).toHaveURL(/\/created$/);

  const appointment = await db
    .selectFrom("appointment")
    .select(["response_deadline", "universal_token"])
    .where("user_id", "=", judge.id)
    .executeTakeFirstOrThrow();
  expect(appointment.response_deadline).toBe(inDays(30));

  // The guests see when they have to answer by.
  const guest = await browser.newPage();
  await guest.goto(`${BASE_PATH}/umfrage/${appointment.universal_token}`);
  await expect(guest.getByText("Rückmeldung spätestens am")).toBeVisible();
  await expect(guest.getByText(/, 23:59 Uhr$/)).toBeVisible();
  await guest.close();
});

test("a judge sees when the Rückmeldedatum of an open Terminanfrage is reached", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const reached = await seedOpen(db, judge.id, "574 C 7/99", inDays(-1));
  const today = await seedOpen(db, judge.id, "574 C 9/99", inDays(0));
  await signIn(page, judge);

  await page.goto(`${BASE_PATH}/overview`);
  const row = (aktenzeichen: string) => page.locator("tbody tr", { hasText: aktenzeichen });
  await expect(row("574 C 7/99")).toContainText("Rückmeldedatum erreicht");
  // The deadline day itself is not over until 23:59.
  await expect(row("574 C 9/99")).toContainText("Offen für Rückmeldungen");

  await page.goto(`${BASE_PATH}/overview/${reached}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Das Rückmeldedatum wurde erreicht." }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Es ist unwahrscheinlich, dass Verfahrensbeteiligte jetzt noch ihre Verfügbarkeiten angeben.",
    ),
  ).toBeVisible();
  await page.getByRole("link", { name: "Zeitfenster überprüfen" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${reached}/select$`));

  await page.goto(`${BASE_PATH}/overview/${today}`);
  await expect(page.getByText("Das Rückmeldedatum wurde erreicht.")).toHaveCount(0);

  // Once the Termin is chosen, the deadline does not matter any more.
  const slot = await db
    .selectFrom("time_slot")
    .select("id")
    .where("appointment_id", "=", reached)
    .orderBy("start_time")
    .executeTakeFirstOrThrow();
  await db
    .updateTable("appointment")
    .set({
      status: "confirmed",
      confirmed_slot_id: slot.id,
      confirmed_start_time: "2099-11-09T14:30:00Z",
      confirmed_end_time: "2099-11-09T17:00:00Z",
    })
    .where("id", "=", reached)
    .execute();
  await page.goto(`${BASE_PATH}/overview`);
  await expect(row("574 C 7/99")).not.toContainText("Rückmeldedatum erreicht");
  await page.goto(`${BASE_PATH}/overview/${reached}`);
  await expect(page.getByText("Das Rückmeldedatum wurde erreicht.")).toHaveCount(0);
});

test("the working days in the settings decide the proposed Rückmeldedatum", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/einstellungen`);
  const days = page.getByRole("textbox", { name: "Gewünschte Rückmeldung in Werktagen" });
  const section = page
    .locator("form")
    .filter({ has: page.getByRole("heading", { name: "Rückmeldedatum" }) });
  await expect(days).toHaveValue("5");

  await days.fill("61");
  await section.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Bitte geben Sie eine Zahl zwischen 0 und 60 ein.")).toBeVisible();
  await expect(days).toHaveValue("61");

  await days.fill("0");
  await section.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Ihr Rückmeldedatum wurde gespeichert.")).toBeVisible();
  await expect(days).toHaveValue("0");

  // 0 working days: today.
  await page.goto(`${BASE_PATH}/overview/new`);
  await expect(deadlineField(page)).toHaveValue(inDays(0));

  // The e-mail once the deadline is reached is on by default and can be switched off.
  await page.goto(`${BASE_PATH}/einstellungen`);
  const notification = page.getByRole("checkbox", {
    name: "Benachrichtigung, wenn das Rückmeldedatum erreicht wurde",
  });
  await expect(notification).toBeChecked();
  await notification.uncheck();
  await page
    .locator("form")
    .filter({ has: notification })
    .getByRole("button", { name: "Speichern" })
    .click();
  await expect(page.getByText("Ihre E-Mail-Benachrichtigungen wurden gespeichert.")).toBeVisible();
  expect(
    await db
      .selectFrom("richter")
      .select(["response_working_days", "notify_on_deadline_reached"])
      .where("user_id", "=", judge.id)
      .executeTakeFirstOrThrow(),
  ).toEqual({ response_working_days: 0, notify_on_deadline_reached: false });
});
