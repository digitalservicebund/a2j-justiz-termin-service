import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";
import type { Kysely } from "kysely";

import { windowKey } from "../app/core/domain/availability.ts";
import { instantFromSql } from "../app/core/domain/time/sql.ts";
import type { Database } from "../app/database/types.ts";
import { BASE_PATH, expect, signIn, test } from "./fixtures.ts";

// Monday 9 November 2099, 15:30 to 18:00, and Friday 13 November 2099, 09:00 to 13:00, Berlin
// time are 14:30 to 17:00 and 08:00 to 12:00 UTC.
//
// Person A, invited, can make the first slot from 16:00 to 17:30 only and the second not at all.
// Guest B answered behind the general link and can make both whole. Person C was invited and has
// not answered.
async function seedOpen(db: Kysely<Database>, userId: string) {
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen: "574 C 65412/26",
      status: "open",
      universal_token: randomUUID(),
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const slots = await db
    .insertInto("time_slot")
    .values([
      { appointment_id: id, start_time: "2099-11-09T14:30:00Z", end_time: "2099-11-09T17:00:00Z" },
      { appointment_id: id, start_time: "2099-11-13T08:00:00Z", end_time: "2099-11-13T12:00:00Z" },
    ])
    .returning(["id", "start_time", "end_time"])
    .execute();
  const [personA, guestB] = await db
    .insertInto("participant")
    .values([
      {
        appointment_id: id,
        type: "individual",
        name: "Person A",
        email: "person.a@example.com",
        token: randomUUID(),
        created_at: new Date(Date.UTC(2026, 0, 1, 9, 0)),
      },
      {
        appointment_id: id,
        type: "universal",
        name: "Guest B",
        created_at: new Date(Date.UTC(2026, 0, 1, 9, 2)),
      },
      {
        appointment_id: id,
        type: "individual",
        name: "Person C",
        email: "person.c@example.com",
        token: randomUUID(),
        created_at: new Date(Date.UTC(2026, 0, 1, 9, 1)),
      },
    ])
    .returning("id")
    .execute();
  const responses = await db
    .insertInto("participant_response")
    .values([
      { participant_id: personA!.id, slot_id: slots[0]!.id, status: "yes" },
      { participant_id: personA!.id, slot_id: slots[1]!.id, status: "no" },
      { participant_id: guestB!.id, slot_id: slots[0]!.id, status: "yes" },
      { participant_id: guestB!.id, slot_id: slots[1]!.id, status: "yes" },
    ])
    .returning(["id", "participant_id", "slot_id"])
    .execute();
  const responseOf = (participantId: string, slotId: string) =>
    responses.find((r) => r.participant_id === participantId && r.slot_id === slotId)!.id;
  await db
    .insertInto("participant_response_window")
    .values([
      {
        response_id: responseOf(personA!.id, slots[0]!.id),
        start_time: "2099-11-09T15:00:00Z",
        end_time: "2099-11-09T16:30:00Z",
      },
      {
        response_id: responseOf(guestB!.id, slots[0]!.id),
        start_time: "2099-11-09T14:30:00Z",
        end_time: "2099-11-09T17:00:00Z",
      },
      {
        response_id: responseOf(guestB!.id, slots[1]!.id),
        start_time: "2099-11-13T08:00:00Z",
        end_time: "2099-11-13T12:00:00Z",
      },
    ])
    .execute();
  return { id, slots };
}

const windows = (page: Page) => page.getByRole("table", { name: "Zeitfenster" });
const choose = (page: Page, name: RegExp) => windows(page).getByRole("link", { name }).click();
// The native time input for the start of the Termin.
const startTime = (page: Page) => page.getByLabel("Uhrzeit", { exact: true });

test("a judge narrows the windows down, picks a Startzeit and confirms the Termin", async ({
  page,
  users,
  db,
}) => {
  const user = await users.create({ roles: ["richter"] });
  const { id, slots } = await seedOpen(db, user.id);

  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview/${id}`);
  await page.getByRole("link", { name: "Zeitfenster überprüfen" }).click();

  // Everyone counts: only Person A's time on Monday is left.
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/select$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Überprüfen Sie die Zeitfenster",
  );
  await expect(page.getByRole("list", { name: "Filter" }).getByRole("listitem")).toHaveText([
    "Teilnahmepflicht: Alle (3)",
    "Zeitliche Präferenz: Keine",
    "Mindestdauer: Keine",
  ]);
  await expect(page.getByText("1 Person hat noch nicht geantwortet.")).toBeVisible();
  await expect(windows(page).getByRole("row")).toHaveCount(2);
  await expect(windows(page).getByRole("row").nth(1)).toHaveText(
    /^\p{L}+, 9\. November 2099\s*16:00 bis 17:30\s*Termin auswählen$/u,
  );

  // Without Person A and in the afternoon.
  await page.getByRole("link", { name: "Filter bearbeiten" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Passen Sie die Filter an");
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  await page.getByRole("checkbox", { name: "Person A" }).uncheck();
  await page.getByRole("radio", { name: "Nachmittags" }).check();
  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(page).toHaveURL(new RegExp(`/overview/${id}/select\\?pflicht=`));
  await expect(page.getByRole("list", { name: "Filter" }).getByRole("listitem")).toHaveText([
    "Teilnahmepflicht: 2 von 3",
    "Zeitliche Präferenz: Nachmittags",
    "Mindestdauer: Keine",
  ]);
  await expect(windows(page).getByRole("row")).toHaveCount(3);
  await expect(windows(page).getByRole("row").nth(2)).toContainText("12:00 bis 13:00");

  // The filter page opens with the filters, and Abbrechen keeps them.
  await page.getByRole("link", { name: "Filter bearbeiten" }).click();
  await expect(page.getByRole("checkbox", { name: "Person A" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Guest B" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Nachmittags" })).toBeChecked();
  await page.getByRole("link", { name: "Abbrechen" }).click();
  await expect(windows(page).getByRole("row")).toHaveCount(3);

  // The whole Monday slot, prefilled with its start.
  await choose(page, /^Termin auswählen: \p{L}+, 9\. November 2099, 15:30 bis 18:00$/u);
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/select/startzeit\\?`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wählen Sie eine Startzeit aus");
  await expect(page.getByText("15:30 bis 18:00", { exact: true })).toBeVisible();
  await expect(page.getByText("Startzeit zwischen 15:30 und 18:00")).toBeVisible();
  await expect(startTime(page)).toHaveValue("15:30");

  // A start before the window is rejected and the entry stays in place.
  await startTime(page).fill("15:00");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByText("Die Startzeit muss zwischen 15:30 und 18:00 liegen.")).toBeVisible();
  await expect(startTime(page)).toHaveValue("15:00");

  // 17:00 suits the ticked people, though not Person A.
  await startTime(page).fill("17:00");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/select/confirm\\?`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Bitte überprüfen Sie Ihre Angaben",
  );
  await expect(page.getByText(/^\p{L}+, 9\. November 2099 um 17:00$/u)).toBeVisible();

  // Going back keeps the Startzeit.
  await page.getByRole("button", { name: "Zurück" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/select/startzeit\\?`));
  await expect(startTime(page)).toHaveValue("17:00");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Termin bestätigen" }).click();

  await expect(page).toHaveURL(new RegExp(`/overview/${id}/selected$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^Der Termin ist am \p{L}+, 9\. November 2099 um 17:00\.$/u,
  );
  // The confirmed window runs to the end of the window the ticked people left.
  expect(
    await db
      .selectFrom("appointment")
      .select(["status", "confirmed_slot_id", "confirmed_start_time", "confirmed_end_time"])
      .where("id", "=", id)
      .executeTakeFirstOrThrow(),
  ).toEqual({
    status: "confirmed",
    confirmed_slot_id: slots[0]!.id,
    confirmed_start_time: new Date("2099-11-09T16:00:00Z"),
    confirmed_end_time: new Date("2099-11-09T17:00:00Z"),
  });

  // Once confirmed, the choice is closed.
  await page.goto(`${BASE_PATH}/overview/${id}/select`);
  await expect(page).toHaveURL(new RegExp(`/overview/${id}$`));
});

test("the windows say when no window is left, and the Mindestdauer limits the Startzeit", async ({
  page,
  users,
  db,
}) => {
  const user = await users.create({ roles: ["richter"] });
  const { id } = await seedOpen(db, user.id);

  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview/${id}/select/filter`);

  // A Mindestdauer that is no duration is pointed out on the filter page.
  await page.getByLabel("Minuten").fill("75");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/select/filter\\?`));
  await expect(page.getByText(/Geben Sie die Mindestdauer in ganzen Stunden/)).toBeVisible();

  // Two hours: Person A's 90 minutes are too short.
  await page.getByLabel("Stunden").fill("2");
  await page.getByLabel("Minuten").fill("");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByText("Keine Zeitfenster für diese Filterauswahl verfügbar."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /^Termin auswählen/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Filter anpassen" }).click();
  await expect(page.getByLabel("Stunden")).toHaveValue("2");

  // One hour leaves Monday, and the Startzeit may be at most an hour before its end.
  await page.getByLabel("Stunden").fill("1");
  await page.getByRole("button", { name: "Speichern" }).click();
  await choose(page, /9\. November 2099, 16:00 bis 17:30$/u);
  await expect(page.getByText("Startzeit zwischen 16:00 und 16:30")).toBeVisible();
  await startTime(page).fill("16:45");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(
    page.getByText(
      "Die Startzeit darf nicht nach 16:30 liegen, damit mindestens 60 Minuten bleiben.",
    ),
  ).toBeVisible();
});

test("a judge with Sitzungstage sees only those by default", async ({ page, users, db }) => {
  const user = await users.create({ roles: ["richter"] });
  const { id } = await seedOpen(db, user.id);
  // Friday is a Sitzungstag, Monday is not.
  await db.insertInto("sitzungstag").values({ user_id: user.id, weekday: 5 }).execute();

  await signIn(page, user);
  await page.goto(`${BASE_PATH}/overview/${id}/select?pflicht=`);
  await expect(page.getByRole("list", { name: "Filter" })).toContainText("Wochentag: Sitzungstage");
  await expect(windows(page).getByRole("row")).toHaveCount(2);
  await expect(windows(page).getByRole("row").nth(1)).toContainText("13. November 2099");

  await page.getByRole("link", { name: "Filter bearbeiten" }).click();
  await expect(page.getByRole("radio", { name: "Sitzungstage" })).toBeChecked();
  await page
    .getByRole("group", { name: "Wochentag" })
    .getByRole("radio", { name: "Keine Präferenz" })
    .check();
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(windows(page).getByRole("row")).toHaveCount(3);
});

test("made-up choices and filters lead back to the windows", async ({ page, users, db }) => {
  const user = await users.create({ roles: ["richter"] });
  const { id, slots } = await seedOpen(db, user.id);
  const whole = windowKey({
    slotId: slots[0]!.id,
    start: instantFromSql(slots[0]!.start_time),
    end: instantFromSql(slots[0]!.end_time!),
  });

  await signIn(page, user);

  // Made-up filters fall back to their defaults.
  await page.goto(`${BASE_PATH}/overview/${id}/select?zeit=abends&wochentag=x`);
  await expect(page.getByRole("list", { name: "Filter" })).toContainText(
    "Zeitliche Präferenz: Keine",
  );

  // The whole slot is not left while everyone is required, neither for the Startzeit nor for
  // the review.
  await page.goto(`${BASE_PATH}/overview/${id}/select/startzeit?fenster=${whole}`);
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/select$`));
  await page.goto(`${BASE_PATH}/overview/${id}/select/confirm?fenster=${whole}&stunde=16&minute=0`);
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/select$`));
  await page.goto(`${BASE_PATH}/overview/${id}/select/startzeit?fenster=0`);
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/select$`));
});

test("another judge cannot see or choose a Termin for someone else's survey", async ({
  page,
  users,
  db,
}) => {
  const owner = await users.create({ roles: ["richter"] });
  const other = await users.create({ roles: ["richter"] });
  const { id } = await seedOpen(db, owner.id);

  await signIn(page, other);

  for (const path of [
    "select",
    "select/filter",
    "select/startzeit?fenster=0",
    "select/confirm?fenster=0&stunde=16&minute=0",
    "selected",
  ]) {
    const response = await page.goto(`${BASE_PATH}/overview/${id}/${path}`);
    expect(response?.status()).toBe(404);
  }
});
