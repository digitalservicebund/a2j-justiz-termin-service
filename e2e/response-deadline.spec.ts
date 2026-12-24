import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";
import { sql, type Kysely } from "kysely";

import { holidayAt } from "../app/core/domain/court/holidays.server.ts";
import { isWeekend, nthWorkingDay } from "../app/core/domain/time/response-deadline.ts";
import { berlinDay } from "../app/core/domain/time/time-zone.ts";
import { moveToArbeitstage } from "../app/database/migrations/0023-response-working-days-arbeitstage.ts";
import type { Database } from "../app/database/types.ts";
import { BASE_PATH, expect, signIn, test, saveSlot } from "./fixtures.ts";

// The Berlin day `days` days from today, "YYYY-MM-DD", as a native date input takes it.
const inDays = (days: number) =>
  berlinDay(Temporal.Now.instant().add({ hours: days * 24 })).toString();

// The `count`th working day at the court from today on, today included if it is one. Without a
// court only the nationwide holidays count.
const workingDay = (count: number, courtCode: string | null = null) =>
  nthWorkingDay(
    berlinDay(Temporal.Now.instant()),
    count,
    (day) => holidayAt(courtCode, day) !== undefined,
  ).toString();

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
  await saveSlot(page);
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

  // Proposed: the third working day at the court, today included if it is one, never a weekend.
  await expect(page.getByRole("heading", { name: "Rückmeldedatum" })).toBeVisible();
  await expect(
    page.getByText("Verfahrensbeteiligte können bis 23:59 Uhr an diesem Tag antworten."),
  ).toBeVisible();
  const proposed = await deadlineField(page).inputValue();
  expect(proposed).toBe(workingDay(3, "B2402"));
  expect(proposed >= inDays(2)).toBe(true);
  expect(isWeekend(Temporal.PlainDate.from(proposed))).toBe(false);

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
  await guest.goto(`${BASE_PATH}/anfrage/${appointment.universal_token}`);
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
  await expect(row("574 C 9/99")).toContainText("0 Rückmeldungen");

  await page.goto(`${BASE_PATH}/overview/${reached}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Das Rückmeldedatum liegt in der Vergangenheit." }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Es ist unwahrscheinlich, dass Verfahrensbeteiligte jetzt noch ihre Verfügbarkeiten angeben.",
    ),
  ).toBeVisible();
  await page.getByRole("link", { name: "Zeitfenster überprüfen" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${reached}/select$`));

  await page.goto(`${BASE_PATH}/overview/${today}`);
  await expect(page.getByText("Das Rückmeldedatum liegt in der Vergangenheit.")).toHaveCount(0);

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
  await expect(page.getByText("Das Rückmeldedatum liegt in der Vergangenheit.")).toHaveCount(0);
});

test("the working days in the settings decide the proposed Rückmeldedatum", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/einstellungen`);
  // Without JavaScript the number stepper is a plain number field, without its buttons.
  const days = page.getByRole("spinbutton", { name: "Gewünschte Rückmeldung in Werktagen" });
  await expect(page.getByRole("button", { name: "Einen Werktag mehr" })).toHaveCount(0);
  const section = page
    .locator("form")
    .filter({ has: page.getByRole("heading", { name: "Rückmeldedatum" }) });
  await expect(days).toHaveValue("3");

  await days.fill("61");
  await section.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Bitte geben Sie eine Zahl zwischen 1 und 60 ein.")).toBeVisible();
  await expect(days).toHaveValue("61");

  // 0 working days mean nothing.
  await days.fill("0");
  await section.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Bitte geben Sie eine Zahl zwischen 1 und 60 ein.")).toBeVisible();
  await expect(days).toHaveValue("0");

  await days.fill("1");
  await section.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Ihr Rückmeldedatum wurde gespeichert.")).toBeVisible();
  await expect(days).toHaveValue("1");

  // 1 working day: today if it is one, else the next one.
  await page.goto(`${BASE_PATH}/overview/new`);
  await expect(deadlineField(page)).toHaveValue(workingDay(1));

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
  ).toEqual({ response_working_days: 1, notify_on_deadline_reached: false });
});

test("the migration to Arbeitstage moves 5 to 3 and 0 to 1 and keeps the other numbers", async ({
  users,
  ownerDb,
}) => {
  const judges = await Promise.all(
    [0, 1, 3, 5, 10].map(async (days) => ({
      days,
      id: (await users.create({ roles: ["richter"] })).id,
    })),
  );

  // The move runs in a transaction that is rolled back, so it leaves the judges of other specs as
  // they are. The old range allowed 0, so the transaction lifts the new constraint to store one.
  class Rollback {
    constructor(readonly rows: Array<{ user_id: string; response_working_days: number }>) {}
  }
  // As the owner: the transaction changes a constraint.
  const moved = await ownerDb
    .transaction()
    .execute(async (trx) => {
      await trx.schema
        .alterTable("richter")
        .dropConstraint("chk_richter_response_working_days")
        .execute();
      for (const { id, days } of judges) {
        await trx
          .insertInto("richter")
          .values({ user_id: id, response_working_days: days })
          .onConflict((oc) => oc.column("user_id").doUpdateSet({ response_working_days: days }))
          .execute();
      }
      await moveToArbeitstage(trx);
      throw new Rollback(
        await trx
          .selectFrom("richter")
          .select(["user_id", "response_working_days"])
          .where(
            "user_id",
            "in",
            judges.map(({ id }) => id),
          )
          .execute(),
      );
    })
    .catch((error: unknown) => {
      if (error instanceof Rollback) return error.rows;
      throw error;
    });

  const after = new Map(moved.map((row) => [row.user_id, row.response_working_days]));
  expect(judges.map(({ id, days }) => [days, after.get(id)])).toEqual([
    [0, 1],
    [1, 1],
    [3, 3],
    [5, 3],
    [10, 10],
  ]);
});

test("a new judge gets 3 working days from the database default", async ({ users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  await db
    .insertInto("richter")
    .values({ user_id: judge.id })
    .onConflict((oc) => oc.column("user_id").doNothing())
    .execute();
  await db
    .updateTable("richter")
    .set({ response_working_days: sql`default` })
    .where("user_id", "=", judge.id)
    .execute();

  expect(
    await db
      .selectFrom("richter")
      .select("response_working_days")
      .where("user_id", "=", judge.id)
      .executeTakeFirstOrThrow(),
  ).toEqual({ response_working_days: 3 });
});
