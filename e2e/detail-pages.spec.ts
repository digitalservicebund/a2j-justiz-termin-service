import { randomUUID } from "node:crypto";

import type { Kysely } from "kysely";

import type { Database } from "../app/database/types.ts";
import { BASE_PATH, baseURL, expect, signIn, test } from "./fixtures.ts";

// 10:00 to 14:00 and 09:00 to 11:00 Berlin time in November are 09:00 to 13:00 and 08:00 to
// 10:00 UTC. Person A is available in the first and not in the second and shared an Abwesenheit;
// Guest B has not answered.
async function seed(db: Kysely<Database>, userId: string) {
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen: "574 C 65412/26",
      status: "open",
      universal_token: `token-${randomUUID()}`,
      response_deadline: "2099-11-02",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const [first, second] = await db
    .insertInto("time_slot")
    .values([
      { appointment_id: id, start_time: "2099-11-09T09:00:00Z", end_time: "2099-11-09T13:00:00Z" },
      { appointment_id: id, start_time: "2099-11-11T08:00:00Z", end_time: "2099-11-11T10:00:00Z" },
    ])
    .returning("id")
    .execute();
  const [personA, guestB] = await db
    .insertInto("participant")
    .values([
      {
        appointment_id: id,
        type: "individual",
        name: "Person A",
        email: "person.a@example.com",
        token: `token-${randomUUID()}`,
        created_at: new Date(Date.UTC(2026, 0, 1, 9, 0)),
      },
      {
        appointment_id: id,
        type: "individual",
        email: "guest.b@example.com",
        token: `token-${randomUUID()}`,
        created_at: new Date(Date.UTC(2026, 0, 1, 9, 1)),
      },
    ])
    .returning("id")
    .execute();
  const [yes] = await db
    .insertInto("participant_response")
    .values([
      { participant_id: personA!.id, slot_id: first!.id, status: "yes" },
      { participant_id: personA!.id, slot_id: second!.id, status: "no" },
    ])
    .returning("id")
    .execute();
  await db
    .insertInto("participant_response_window")
    .values({
      response_id: yes!.id,
      start_time: "2099-11-09T09:00:00Z",
      end_time: "2099-11-09T13:00:00Z",
    })
    .execute();
  await db
    .insertInto("absence")
    .values({ participant_id: personA!.id, start_day: "2099-12-22", end_day: "2100-01-10" })
    .execute();
  return { id, first: first!.id, second: second!.id, personA: personA!.id, guestB: guestB!.id };
}

test("the judge follows the answers from the Terminanfrage to a person and to a Zeitfenster, and chooses the Termin there", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, first } = await seed(db, judge.id);

  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/overview/${id}`);

  // Person A answered, Guest B is still asked.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Die Terminanfrage ist aktiv und die Verfahrensbeteiligten können ihre Verfügbarkeiten teilen.",
  );
  const people = page.getByRole("table", { name: "Verfahrensbeteiligte" });
  await expect(people.getByRole("row").filter({ hasText: "Person A" })).toContainText(
    "Verfügbarkeiten, Abwesenheiten",
  );
  await expect(people.getByRole("row").filter({ hasText: "guest.b@example.com" })).toContainText(
    "Keine Rückmeldung",
  );

  // The page of Person A.
  await page.getByRole("link", { name: "Angaben von Person A ansehen" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/verfahrensbeteiligte/[^/]+/angaben$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Person A");
  await expect(page.getByText("person.a@example.com")).toBeVisible();
  const windows = page.getByRole("table", { name: "Zeitfenster" });
  await expect(windows.getByRole("row").nth(1)).toContainText("Verfügbar");
  await expect(windows.getByRole("row").nth(2)).toContainText("Nicht verfügbar");
  await expect(
    page
      .getByRole("region", { name: "Abwesenheiten" })
      .getByText("22. Dezember 2099 bis 10. Januar 2100"),
  ).toBeVisible();

  // Back to the Terminanfrage, then the first Zeitfenster.
  await page.getByRole("link", { name: "Zur Terminanfrage" }).click();
  await expect(page).toHaveURL(`${baseURL}/overview/${id}`);
  await page
    .getByRole("link", {
      name: /^Zeitfenster \p{L}+, 9\. November 2099, 10:00 bis 14:00 ansehen$/u,
    })
    .click();
  await expect(page).toHaveURL(`${baseURL}/overview/${id}/zeitfenster/${first}/rueckmeldungen`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^\p{L}+, 9\. November 2099 von 10:00 bis 14:00$/u,
  );
  const answers = page.getByRole("table", { name: "Rückmeldungen" });
  await expect(answers.getByRole("row").filter({ hasText: "Person A" })).toContainText("Verfügbar");
  await expect(answers.getByRole("row").filter({ hasText: "guest.b@example.com" })).toContainText(
    "Keine Rückmeldung",
  );

  // Termin auswählen opens the Startzeit of what is left of this Zeitfenster, on any weekday.
  await page.getByRole("link", { name: "Termin auswählen" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/select/startzeit\\?fenster=${first}_`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Wählen Sie eine Startzeit aus");
  await expect(page.getByText(/^\p{L}+, 9\. November 2099$/u)).toBeVisible();
  await expect(page.getByText("10:00 bis 14:00", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Uhrzeit", { exact: true })).toHaveValue("10:00");
  await page.getByLabel("Uhrzeit", { exact: true }).fill("10:30");
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/select/confirm`));
  await expect(page.getByText(/^\p{L}+, 9\. November 2099 um 10:30$/u)).toBeVisible();
});

test("a Zeitfenster that someone cannot make offers no Termin", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, second } = await seed(db, judge.id);

  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/overview/${id}/zeitfenster/${second}/rueckmeldungen`);

  await expect(
    page.getByText("In diesem Zeitfenster haben nicht alle Verfahrensbeteiligten Zeit."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Termin auswählen" })).toHaveCount(0);
  await expect(
    page
      .getByRole("table", { name: "Rückmeldungen" })
      .getByRole("row")
      .filter({ hasText: "Person A" }),
  ).toContainText("Nicht verfügbar");
});

test("only the judge who owns the Terminanfrage sees the pages of its people and Zeitfenster", async ({
  page,
  users,
  db,
}) => {
  const owner = await users.create({ roles: ["richter"] });
  const other = await users.create({ roles: ["richter"] });
  const admin = await users.create({ roles: ["admin"] });
  const adminJudge = await users.create({ roles: ["admin", "richter"] });
  const { id, first, personA } = await seed(db, owner.id);
  const pages = [
    `${BASE_PATH}/overview/${id}`,
    `${BASE_PATH}/overview/${id}/verfahrensbeteiligte/${personA}/angaben`,
    `${BASE_PATH}/overview/${id}/zeitfenster/${first}/rueckmeldungen`,
  ];

  await signIn(page, other);
  for (const path of pages) {
    expect((await page.request.get(path)).status(), path).toBe(404);
  }
  // Ids of the own Terminanfrage do not open those of another one either.
  const own = await seed(db, other.id);
  expect(
    (
      await page.request.get(
        `${BASE_PATH}/overview/${own.id}/verfahrensbeteiligte/${personA}/angaben`,
      )
    ).status(),
  ).toBe(404);
  expect(
    (
      await page.request.get(`${BASE_PATH}/overview/${own.id}/zeitfenster/${first}/rueckmeldungen`)
    ).status(),
  ).toBe(404);

  // An administrator who is no judge sees no judge's page at all.
  await page.context().clearCookies();
  await signIn(page, admin, { landing: "/admin" });
  for (const path of pages) {
    expect((await page.request.get(path)).status(), path).toBe(403);
  }

  // An administrator who is a judge is no judge of this one either.
  await page.context().clearCookies();
  await signIn(page, adminJudge);
  for (const path of pages) {
    expect((await page.request.get(path)).status(), path).toBe(404);
  }
});
