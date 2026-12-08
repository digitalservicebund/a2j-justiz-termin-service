import type { Locator, Page } from "@playwright/test";
import type { Kysely } from "kysely";

import type { Database } from "../app/database/types.ts";
import {
  BASE_PATH,
  expect,
  messages,
  notifyOnEachAnswer,
  readMail,
  signIn,
  test,
} from "./fixtures.ts";

const TOO_FEW = "Geben Sie mindestens zwei Zeitfenster an.";

// Dates relative to today so the "no past dates" rule never makes this test age badly, in the
// form of a native date input.
function inDays(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

type Window = { daysFromToday: number; start: string; end: string };

// Four different windows spread over a week in three weeks, after the proposed Rückmeldedatum
// (five working days from today), so no window is flagged as coming before it.
const nextWeek: Window[] = [
  { daysFromToday: 21, start: "09:00", end: "10:30" },
  { daysFromToday: 22, start: "11:00", end: "12:00" },
  { daysFromToday: 23, start: "13:30", end: "15:00" },
  { daysFromToday: 24, start: "16:00", end: "17:15" },
];

let judgeId: string;
let judgeEmail: string;

async function slotCount(db: Kysely<Database>, appointmentId: string) {
  const { count } = await db
    .selectFrom("time_slot")
    .select((eb) => eb.fn.countAll<string>().as("count"))
    .where("appointment_id", "=", appointmentId)
    .executeTakeFirstOrThrow();
  return Number(count);
}

// The id of the draft, from the form (`?entwurf=`) or from the page of one of its slots.
const appointmentId = (page: Page) => {
  const { pathname, searchParams } = new URL(page.url());
  return searchParams.get("entwurf") ?? pathname.split("/")[3]!;
};

async function draftExists(db: Kysely<Database>, id: string) {
  const rows = await db.selectFrom("appointment").select("id").where("id", "=", id).execute();
  return rows.length > 0;
}

test.beforeEach(async ({ page, users }) => {
  // New Terminanfragen take the judge's court.
  const judge = await users.create({ roles: ["richter"], courtCode: "B2402" });
  judgeId = judge.id;
  judgeEmail = judge.email;
  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/overview/new`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Geben Sie die Verhandlungsdaten an" }),
  ).toBeVisible();
});

// Only asked for with the pilot feature "min-duration", which is off by default.
const minDuration = (page: Page) =>
  page.getByRole("textbox", { name: "Mindestdauer der Verhandlung in Minuten" });

// A native date or time input of the slot page.
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

// Fills the page of a single time slot.
async function fillSlotPage(page: Page, window: Window) {
  await field(page, "Datum").fill(inDays(window.daysFromToday));
  await field(page, "Beginn").fill(window.start);
  await field(page, "Ende").fill(window.end);
}

// Adds a time slot the way a user does without JavaScript: through the page of its own.
async function addSlot(page: Page, window: Window) {
  await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();
  await expect(page).toHaveURL(/\/zeitfenster\/neu$/);
  await fillSlotPage(page, window);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(/\/overview\/new\?entwurf=/);
}

const slotRows = (page: Page) =>
  page.getByRole("table", { name: "Zeitfenster" }).locator("tbody tr");
const personRows = (page: Page) =>
  page.getByRole("table", { name: "Verfahrensbeteiligte" }).locator("tbody tr");

const ADD_BY_SAFE_ID = "Person mit SAFE-ID hinzufügen";
const ADD_BY_EMAIL = "Person mit E-Mail-Adresse hinzufügen";

// Obviously fake SAFE-IDs of the shape the ERV accepts.
const safeIdOf = (digit: string) =>
  `DE.Example.00000000-0000-4000-8000-00000000000${digit}.000${digit}`;

// Adds a person on the page of its own, the way a user does without JavaScript: by SAFE-ID or by
// e-mail address, with an optional name.
async function addPerson(
  page: Page,
  person: ({ email: string } | { safeId: string }) & { name?: string },
) {
  const bySafeId = "safeId" in person;
  await page.getByRole("button", { name: bySafeId ? ADD_BY_SAFE_ID : ADD_BY_EMAIL }).click();
  await expect(page).toHaveURL(
    bySafeId
      ? /\/verfahrensbeteiligte\/neu\?mit=safe-id$/
      : /\/verfahrensbeteiligte\/neu\?mit=e-mail$/,
  );
  await page
    .getByRole("textbox", { name: bySafeId ? "SAFE-ID" : "E-Mail-Adresse" })
    .fill(bySafeId ? person.safeId : person.email);
  if (person.name) await page.getByRole("textbox", { name: /^Name/ }).fill(person.name);
  await page.getByRole("button", { name: "Speichern" }).click();
}

// A draft that lives in the database only, for tests that need one in a given state.
async function seedDraft(db: Kysely<Database>, aktenzeichen: string, slots: number) {
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: judgeId,
      aktenzeichen,
      min_duration_minutes: 60,
      court_code: "B2402",
      response_deadline: inDays(14),
      status: "draft",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  for (let index = 0; index < slots; index += 1) {
    const day = new Date();
    day.setUTCDate(day.getUTCDate() + 30);
    const start = new Date(
      Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() - index, 10),
    );
    await db
      .insertInto("time_slot")
      .values({
        appointment_id: id,
        start_time: start,
        end_time: new Date(start.getTime() + 3_600_000),
      })
      .execute();
  }
  return id;
}

test("a richter creates a Terminanfrage with four time slots next week", async ({ page, db }) => {
  // Both tables start empty and say so.
  await expect(personRows(page)).toHaveText(["Sie haben keine Verfahrensbeteiligten hinzugefügt."]);
  await expect(slotRows(page)).toHaveText(["Sie haben keine Zeitfenster hinzugefügt."]);
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");

  // Every slot has a page of its own, and what was typed survives the trips there and back.
  for (const window of nextWeek) {
    await addSlot(page, window);
    await expect(page.getByRole("textbox", { name: "Aktenzeichen" })).toHaveValue("574 C 65412/26");
  }
  await expect(slotRows(page)).toHaveCount(4);
  await page.getByRole("button", { name: "Weiter" }).click();

  // The appointment is in the database as a draft, and its id is in the URL of the review.
  await expect(page).toHaveURL(/\/overview\/[^/]+\/confirm$/);
  const id = appointmentId(page);
  const draft = await db
    .selectFrom("appointment")
    .select(["aktenzeichen", "min_duration_minutes", "status", "user_id"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  expect(draft).toEqual({
    aktenzeichen: "574 C 65412/26",
    // Without the pilot feature the judge is not asked for a minimum duration.
    min_duration_minutes: null,
    status: "draft",
    user_id: judgeId,
  });
  expect(await slotCount(db, id)).toBe(4);

  // The review is read from the database, so it survives a reload and lists every window.
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Bitte überprüfen Sie Ihre Angaben" }),
  ).toBeVisible();
  const windows = page.getByRole("group", { name: "Zeitfenster", exact: true });
  await expect(windows.getByText(/^\d{2}:\d{2} bis \d{2}:\d{2}$/)).toHaveText([
    "09:00 bis 10:30",
    "11:00 bis 12:00",
    "13:30 bis 15:00",
    "16:00 bis 17:15",
  ]);
  await expect(
    page.getByRole("group", { name: "Verhandlungsdaten", exact: true }).getByText("574 C 65412/26"),
  ).toBeVisible();

  await page.getByRole("button", { name: "Terminanfrage erstellen" }).click();

  await expect(page).toHaveURL(new RegExp(`/overview/${id}/created$`));
  await expect(
    page.getByRole("heading", { name: "Sie haben die Terminanfrage erstellt." }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nächste Schritte" })).toBeVisible();
  // Publishing issues the token of the universal survey link, which is not the appointment id.
  const { universal_token } = await db
    .selectFrom("appointment")
    .select("universal_token")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  expect(universal_token).toBeTruthy();
  await expect(page.getByRole("textbox", { name: "Link zur Terminanfrage" })).toHaveValue(
    new RegExp(`/anfrage/${universal_token}$`),
  );
  // Copying by button needs JavaScript; without it the link is there to select by hand.
  await expect(page.getByRole("button", { name: /kopieren/ })).toHaveCount(0);

  // The judge is told by e-mail, with the windows as tentative calendar events and a link back.
  const mail = await readMail(
    page.request,
    judgeEmail,
    "Terminanfrage erstellt: Wir warten auf Rückmeldungen",
  );
  const terminUrl = new URL(`${BASE_PATH}/overview/${id}`, page.url()).href;
  expect(mail.text).toContain(terminUrl);
  const calendar = mail.attachments["terminanfrage.ics"]!;
  expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(4);
  expect(calendar).toContain("STATUS:TENTATIVE");
  expect(calendar).toContain("SEQUENCE:1");
  expect(calendar).toContain('ORGANIZER;CN="Verhandlungstermin-Finder":mailto:jts@example.com');
  expect(calendar.replace(/\r\n /g, "")).toContain(terminUrl);

  await page.getByRole("link", { name: "Zur Übersicht" }).click();
  await expect(page).toHaveURL(/\/overview$/);
  await expect(page.getByRole("heading", { name: "Übersicht" })).toBeAttached();
  const { status } = await db
    .selectFrom("appointment")
    .select("status")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  expect(status).toBe("open");
});

test("going back from the review keeps what was entered and updates the same draft", async ({
  page,
  db,
}) => {
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
  await addSlot(page, nextWeek[0]!);
  await addSlot(page, nextWeek[1]!);
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(
    page.getByRole("heading", { name: "Bitte überprüfen Sie Ihre Angaben" }),
  ).toBeVisible();
  const id = appointmentId(page);

  await page.getByRole("button", { name: "Zurück" }).click();

  await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${id}$`));
  await expect(page.getByRole("textbox", { name: "Aktenzeichen" })).toHaveValue("574 C 65412/26");
  await expect(slotRows(page)).toHaveCount(2);
  await expect(slotRows(page).nth(1)).toContainText("11:00 bis 12:00");
  await expect(page.getByRole("alert")).toHaveCount(0);

  // Changing the Aktenzeichen and continuing edits the draft instead of creating a second one.
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 99999/26");
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page).toHaveURL(new RegExp(`/overview/${id}/confirm$`));
  await expect(page.getByText("574 C 99999/26")).toBeVisible();
  const drafts = await db
    .selectFrom("appointment")
    .select(["id", "aktenzeichen", "status"])
    .where("user_id", "=", judgeId)
    .execute();
  expect(drafts).toEqual([{ id, aktenzeichen: "574 C 99999/26", status: "draft" }]);
  expect(await slotCount(db, id)).toBe(2);
});

test("a draft is only visible to the richter who created it", async ({ page, users }) => {
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
  await addSlot(page, nextWeek[0]!);
  await addSlot(page, nextWeek[1]!);
  const formPath = new URL(page.url()).pathname + new URL(page.url()).search;
  const id = new URL(page.url()).searchParams.get("entwurf")!;

  await page.context().clearCookies();
  await signIn(page, await users.create({ roles: ["richter"] }));

  for (const path of [
    formPath,
    `${BASE_PATH}/overview/${id}/confirm`,
    `${BASE_PATH}/overview/${id}/zeitfenster/neu`,
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }
});

test("the form shows what is missing and keeps what was typed", async ({ page }) => {
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByText("Geben Sie ein Aktenzeichen an.")).toBeVisible();
  await expect(page).toHaveURL(/\/overview\/new$/);

  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByText(TOO_FEW)).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Aktenzeichen" })).toHaveValue("574 C 65412/26");
  await expect(page.getByText("Geben Sie ein Aktenzeichen an.")).toBeHidden();
});

test("without the pilot feature the form does not ask for a minimum duration, but a stored one applies", async ({
  page,
  db,
}) => {
  await expect(minDuration(page)).toHaveCount(0);

  const id = await seedDraft(db, "574 C 65412/26", 0);
  await db
    .updateTable("appointment")
    .set({ min_duration_minutes: 90 })
    .where("id", "=", id)
    .execute();
  await page.goto(`${BASE_PATH}/overview/new?entwurf=${id}`);
  await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();
  await expect(page.getByText("Mindestdauer der Verhandlung: 90 Minuten")).toBeVisible();
  await fillSlotPage(page, nextWeek[1]!);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByText("Das Zeitfenster muss mindestens 90 Minuten lang sein."),
  ).toBeVisible();

  // Saving the form keeps the stored minimum duration.
  await page.getByRole("link", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: ADD_BY_EMAIL }).click();
  await expect(page).toHaveURL(/\/verfahrensbeteiligte\/neu\?mit=e-mail$/);
  const { min_duration_minutes } = await db
    .selectFrom("appointment")
    .select("min_duration_minutes")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  expect(min_duration_minutes).toBe(90);
});

test.describe("with the pilot feature for the minimum duration", () => {
  test.beforeEach(async ({ page, db }) => {
    await db
      .insertInto("pilot_feature")
      .values({ user_id: judgeId, feature: "min-duration", enabled: true })
      .execute();
    await page.reload();
    await expect(minDuration(page)).toBeVisible();
  });

  test("the minimum duration is needed to continue and keeps what was typed", async ({ page }) => {
    await page.getByRole("button", { name: "Weiter" }).click();

    await expect(page.getByText("Geben Sie eine Mindestdauer an.")).toBeVisible();
    await expect(minDuration(page)).toHaveAttribute("aria-invalid", "true");

    await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
    await minDuration(page).fill("60");
    await page.getByRole("button", { name: "Weiter" }).click();

    await expect(page.getByText(TOO_FEW)).toBeVisible();
    await expect(minDuration(page)).toHaveValue("60");
    await expect(page.getByText("Geben Sie eine Mindestdauer an.")).toBeHidden();
  });

  test("a minimum duration that is not a whole number of minutes is refused and nothing is saved", async ({
    page,
    db,
  }) => {
    await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 1/26");
    await minDuration(page).fill("1,5");

    await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();

    await expect(
      page.getByText("Geben Sie die Mindestdauer in ganzen Minuten an, zum Beispiel 30."),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/overview\/new$/);
    await expect(minDuration(page)).toHaveValue("1,5");
    await expect(page.getByRole("textbox", { name: "Aktenzeichen" })).toHaveValue("574 C 1/26");
    const drafts = await db
      .selectFrom("appointment")
      .select("id")
      .where("user_id", "=", judgeId)
      .execute();
    expect(drafts).toEqual([]);

    await minDuration(page).fill("1440");
    await page.getByRole("button", { name: "Weiter" }).click();
    await expect(
      page.getByText("Die Mindestdauer darf höchstens 1439 Minuten betragen."),
    ).toBeVisible();
  });

  test("no time slot can be shorter than the minimum duration", async ({ page, db }) => {
    await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 1/26");
    await minDuration(page).fill("90");
    await addSlot(page, nextWeek[0]!);

    // An hour is too short for a slot of its own page.
    await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();
    await expect(page.getByText("Mindestdauer der Verhandlung: 90 Minuten")).toBeVisible();
    await fillSlotPage(page, nextWeek[1]!);
    await page.getByRole("button", { name: "Speichern" }).click();

    await expect(
      page.getByText("Das Zeitfenster muss mindestens 90 Minuten lang sein."),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/zeitfenster\/neu$/);
    await expect(field(page, "Ende")).toHaveValue("12:00");
    await expect(field(page, "Ende")).toHaveAttribute("aria-invalid", "true");
    const id = appointmentId(page);
    expect(await slotCount(db, id)).toBe(1);

    // Exactly the minimum is long enough.
    await field(page, "Ende").fill("12:30");
    await page.getByRole("button", { name: "Speichern" }).click();
    await expect(slotRows(page)).toHaveCount(2);

    // Raising the minimum afterwards flags the slots that are too short now, and does not continue.
    await minDuration(page).fill("120");
    await page.getByRole("button", { name: "Weiter" }).click();
    await expect(page).toHaveURL(/\/overview\/new/);
    for (const index of [0, 1]) {
      await expect(slotRows(page).nth(index)).toContainText(
        "Das Zeitfenster muss mindestens 120 Minuten lang sein.",
      );
    }
    await expect(minDuration(page)).toHaveValue("120");

    // A hand-made request for the review is sent back too, and nothing is published.
    await page.goto(`${BASE_PATH}/overview/${id}/confirm`);
    await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${id}$`));

    await minDuration(page).fill("90");
    await page.getByRole("button", { name: "Weiter" }).click();
    await expect(page).toHaveURL(/\/confirm$/);
    const data = page.getByRole("group", { name: "Verhandlungsdaten", exact: true });
    await expect(data.getByText("90 Minuten")).toBeVisible();
    const { min_duration_minutes } = await db
      .selectFrom("appointment")
      .select("min_duration_minutes")
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    expect(min_duration_minutes).toBe(90);
  });
});

test("one time slot is not enough", async ({ page }) => {
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
  await addSlot(page, nextWeek[0]!);

  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByText(TOO_FEW)).toBeVisible();
  await expect(slotRows(page)).toHaveCount(1);

  // A second valid window resolves it.
  await addSlot(page, nextWeek[1]!);
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).toHaveURL(/\/confirm$/);
});

test("a time slot with a problem is flagged in place and nothing is saved", async ({
  page,
  db,
}) => {
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
  await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();
  const url = page.url();
  await fillSlotPage(page, { ...nextWeek[1]!, end: "10:00" });

  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(page.getByText("Die Endzeit muss nach der Startzeit liegen.")).toBeVisible();
  await expect(page).toHaveURL(url);
  await expect(field(page, "Beginn")).toHaveValue("11:00");
  await expect(field(page, "Ende")).toHaveValue("10:00");
  await expect(field(page, "Ende")).toHaveAttribute("aria-invalid", "true");
  expect(await slotCount(db, appointmentId(page))).toBe(0);

  // Fixing it and saving again works.
  await field(page, "Ende").fill("12:00");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(slotRows(page)).toHaveCount(1);
});

test("an empty time slot is not saved", async ({ page }) => {
  await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();

  await page.getByRole("button", { name: "Speichern" }).click();

  await expect(page.getByText("Geben Sie ein gültiges Datum an.")).toBeVisible();
  await expect(page.getByText("Geben Sie eine gültige Startzeit an.")).toBeVisible();
  await expect(page.getByText("Geben Sie eine gültige Endzeit an.")).toBeVisible();
});

test("a time slot that overlaps another names it, and one that only touches is fine", async ({
  page,
}) => {
  await addSlot(page, nextWeek[0]!);
  await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();

  await fillSlotPage(page, { ...nextWeek[0]!, start: "10:00", end: "11:00" });
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByText(/überschneidet sich mit dem Zeitfenster am .*09:00 bis 10:30\./),
  ).toBeVisible();

  await field(page, "Beginn").fill("10:30");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(slotRows(page)).toHaveCount(2);
});

test("a time slot can be edited, copied and deleted", async ({ page, db }) => {
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
  await addSlot(page, nextWeek[0]!);
  await addSlot(page, nextWeek[1]!);
  const id = new URL(page.url()).searchParams.get("entwurf")!;
  const first = slotRows(page).first();

  // Edit: the page starts with the slot's values, and saving replaces it.
  await first.getByRole("button", { name: /bearbeiten$/ }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/zeitfenster/(?!neu)[^/]+$`));
  await expect(field(page, "Beginn")).toHaveValue("09:00");
  await field(page, "Ende").fill("10:45");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(slotRows(page)).toHaveCount(2);
  await expect(slotRows(page).first()).toContainText("09:00 bis 10:45");
  await expect(page.getByRole("textbox", { name: "Aktenzeichen" })).toHaveValue("574 C 65412/26");

  // Copy: the page starts with the same values, but saving adds a slot; it must not overlap.
  await slotRows(page)
    .first()
    .getByRole("button", { name: /kopieren$/ })
    .click();
  await expect(page).toHaveURL(/\/zeitfenster\/neu\?kopie=/);
  await expect(field(page, "Ende")).toHaveValue("10:45");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText(/überschneidet sich mit dem Zeitfenster am/)).toBeVisible();
  await field(page, "Datum").fill(inDays(12));
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(slotRows(page)).toHaveCount(3);
  expect(await slotCount(db, id)).toBe(3);

  // Delete: gone at once, and the other slots stay.
  await slotRows(page)
    .last()
    .getByRole("button", { name: /löschen$/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${id}$`));
  await expect(slotRows(page)).toHaveCount(2);
  expect(await slotCount(db, id)).toBe(2);
});

test("a slot can be deleted below two, but then the form cannot continue", async ({ page }) => {
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
  await addSlot(page, nextWeek[0]!);
  await addSlot(page, nextWeek[1]!);

  await slotRows(page)
    .first()
    .getByRole("button", { name: /löschen$/ })
    .click();
  await expect(slotRows(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByText(TOO_FEW)).toBeVisible();
});

test("Enter in the Aktenzeichen continues instead of editing the first slot", async ({ page }) => {
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
  await addSlot(page, nextWeek[0]!);
  await addSlot(page, nextWeek[1]!);

  await page.getByRole("textbox", { name: "Aktenzeichen" }).press("Enter");

  await expect(page).toHaveURL(/\/confirm$/);
});

// Browsers report colours in different formats, so they are compared as RGBA through a canvas.
const paint = (locator: Locator) =>
  locator.evaluate((element) => {
    const context = document.createElement("canvas").getContext("2d")!;
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data.join(",");
  });

test("the rows of the tables alternate between white and the grey of the page", async ({
  page,
  db,
}) => {
  const id = await seedDraft(db, "574 C 65412/26", 4);
  await db
    .insertInto("participant")
    .values(
      ["a", "b", "c"].map((letter) => ({
        appointment_id: id,
        email: `person.${letter}@example.com`,
        type: "individual" as const,
        token: `token-${id}-${letter}`,
      })),
    )
    .execute();

  await page.goto(`${BASE_PATH}/overview/new?entwurf=${id}`);

  const WHITE = "255,255,255,255";
  const NOT_PAINTED = "0,0,0,0";

  // Odd rows are white; even rows are not painted, so the grey of the page shows through.
  for (const rows of [personRows(page), slotRows(page)]) {
    const cell = (index: number) => rows.nth(index).locator("td").first();
    expect(await paint(cell(0))).toBe(WHITE);
    expect(await paint(cell(1))).toBe(NOT_PAINTED);
    expect(await paint(cell(2))).toBe(WHITE);
  }
  expect(await paint(slotRows(page).nth(3).locator("td").first())).toBe(NOT_PAINTED);
  expect(await paint(page.locator(".flow-page"))).toBe("243,244,247,255");
});

test("the form stops offering time slots at twenty", async ({ page, db }) => {
  const id = await seedDraft(db, "574 C 65412/26", 20);

  await page.goto(`${BASE_PATH}/overview/new?entwurf=${id}`);

  await expect(slotRows(page)).toHaveCount(20);
  await expect(page.getByRole("button", { name: "Zeitfenster hinzufügen" })).toBeDisabled();
  await expect(page.getByText("Sie können höchstens 20 Zeitfenster angeben.")).toBeVisible();
});

test("giving up removes a draft that is still empty and keeps one with content", async ({
  page,
  db,
}) => {
  await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();
  const id = appointmentId(page);
  expect(await draftExists(db, id)).toBe(true);

  // The slot page has no draft to lose: its "Abbrechen" only goes back.
  await page.getByRole("link", { name: "Abbrechen" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${id}$`));
  expect(await draftExists(db, id)).toBe(true);

  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page).toHaveURL(/\/overview$/);
  expect(await draftExists(db, id)).toBe(false);

  // With an Aktenzeichen, the draft stays, and the overview offers to continue it.
  await page.goto(`${BASE_PATH}/overview/new`);
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
  await page.getByRole("button", { name: "Zeitfenster hinzufügen" }).click();
  const kept = appointmentId(page);
  await page.getByRole("link", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page).toHaveURL(/\/overview$/);
  expect(await draftExists(db, kept)).toBe(true);
  await expect(page.locator("tbody").getByText("Entwurf", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Terminanfrage 574 C 65412/26 öffnen" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${kept}$`));
  await expect(page.getByRole("textbox", { name: "Aktenzeichen" })).toHaveValue("574 C 65412/26");
});

test("a draft without an Aktenzeichen is still named in the overview", async ({ page, db }) => {
  const id = await seedDraft(db, "", 1);

  await page.goto(`${BASE_PATH}/overview`);
  await page.getByRole("link", { name: "Terminanfrage Ohne Aktenzeichen öffnen" }).click();

  await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${id}$`));
});

test("an incomplete draft cannot be reviewed or published", async ({ page, db }) => {
  const id = await seedDraft(db, "574 C 65412/26", 1);

  await page.goto(`${BASE_PATH}/overview/${id}/confirm`);
  await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${id}$`));

  // Even a hand-made submission of the review does not publish it.
  const response = await page.request.post(`${BASE_PATH}/overview/${id}/confirm`, {
    form: { intent: "create" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(302);
  const { status } = await db
    .selectFrom("appointment")
    .select("status")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  expect(status).toBe("draft");
});

test("people can be added, edited and deleted on pages of their own", async ({ page, db }) => {
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");

  await addPerson(page, { email: " Person.A@Example.com ", name: "Person A" });
  await expect(page.getByRole("textbox", { name: "Aktenzeichen" })).toHaveValue("574 C 65412/26");
  await expect(personRows(page)).toHaveCount(1);
  await expect(personRows(page).first()).toContainText("person.a@example.com");
  await expect(personRows(page).first()).toContainText("Person A");
  const id = appointmentId(page);

  // Every person gets a personal link, but nobody is e-mailed before or after.
  const [stored] = await db
    .selectFrom("participant")
    .select(["email", "name", "type", "token"])
    .where("appointment_id", "=", id)
    .execute();
  expect(stored).toMatchObject({
    email: "person.a@example.com",
    name: "Person A",
    type: "individual",
  });
  expect(stored!.token).toMatch(/^[\w-]{32}$/);

  // Edit: the page starts with the saved values, and saving replaces them.
  await personRows(page)
    .first()
    .getByRole("button", { name: /bearbeiten$/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/verfahrensbeteiligte/(?!neu)[^/]+$`));
  await expect(page.getByRole("textbox", { name: "E-Mail-Adresse" })).toHaveValue(
    "person.a@example.com",
  );
  await page.getByRole("textbox", { name: "E-Mail-Adresse" }).fill("person.d@example.com");
  await page.getByRole("textbox", { name: /^Name/ }).fill("");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(personRows(page)).toHaveCount(1);
  await expect(personRows(page).first()).toContainText("person.d@example.com");
  await expect(personRows(page).first()).not.toContainText("Person A");
  const [edited] = await db
    .selectFrom("participant")
    .select(["email", "name", "token"])
    .where("appointment_id", "=", id)
    .execute();
  expect(edited).toEqual({ email: "person.d@example.com", name: null, token: stored!.token });

  // Delete: gone at once, back to the empty state.
  await personRows(page)
    .first()
    .getByRole("button", { name: /löschen$/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`/overview/new\\?entwurf=${id}$`));
  await expect(personRows(page)).toHaveText(["Sie haben keine Verfahrensbeteiligten hinzugefügt."]);
  expect(
    await db.selectFrom("participant").select("id").where("appointment_id", "=", id).execute(),
  ).toEqual([]);
});

test("people may share an address and a name", async ({ page, db }) => {
  await addPerson(page, { email: "office@example.com", name: "Person B" });
  await addPerson(page, { email: "office@example.com", name: "Person B" });
  await expect(personRows(page)).toHaveCount(2);

  const rows = await db
    .selectFrom("participant")
    .select(["email", "safe_id", "name"])
    .where("appointment_id", "=", appointmentId(page))
    .orderBy("created_at")
    .execute();
  expect(rows).toEqual([
    { email: "office@example.com", safe_id: null, name: "Person B" },
    { email: "office@example.com", safe_id: null, name: "Person B" },
  ]);
});

test("the page of a person by e-mail flags what is wrong in place and saves nothing", async ({
  page,
  db,
}) => {
  await page.getByRole("button", { name: ADD_BY_EMAIL }).click();
  const url = page.url();
  // One way to reach the person, which is required, and an optional name.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Wie lautet die E-Mail-Adresse der Person?",
  );
  await expect(page.getByRole("textbox")).toHaveCount(2);
  await expect(page.getByRole("textbox", { name: "Name - Optional" })).toHaveAccessibleDescription(
    "Ergänzen Sie den Namen, wenn Sie keine persönliche E-Mail-Adresse der Person haben.",
  );

  // A name alone is not enough.
  await page.getByRole("textbox", { name: /^Name/ }).fill("Person A");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Geben Sie eine E-Mail-Adresse an.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "E-Mail-Adresse" })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page).toHaveURL(url);

  await page.getByRole("textbox", { name: "E-Mail-Adresse" }).fill("person.a");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Geben Sie eine gültige E-Mail-Adresse an.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "E-Mail-Adresse" })).toHaveValue("person.a");
  await expect(page.getByRole("textbox", { name: /^Name/ })).toHaveValue("Person A");
  expect(
    await db
      .selectFrom("participant")
      .select("id")
      .where("appointment_id", "=", appointmentId(page))
      .execute(),
  ).toEqual([]);
});

test("the page of a person by SAFE-ID flags what is wrong in place and saves nothing", async ({
  page,
  db,
}) => {
  await page.getByRole("button", { name: ADD_BY_SAFE_ID }).click();
  const url = page.url();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Wie lautet die SAFE-ID der Person?",
  );
  await expect(page.getByRole("textbox")).toHaveCount(2);
  await expect(page.getByRole("textbox", { name: "Name - Optional" })).toHaveAccessibleDescription(
    "Ergänzen Sie den Namen, wenn Sie keine persönliche SAFE-ID der Person haben.",
  );

  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Geben Sie eine SAFE-ID an.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "SAFE-ID" })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page).toHaveURL(url);

  // The same check as before an invitation is sent through the ERV.
  await page.getByRole("textbox", { name: "SAFE-ID" }).fill("DE.Example.a1");
  await page.getByRole("textbox", { name: /^Name/ }).fill("Person A");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Geben Sie eine gültige SAFE-ID an.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "SAFE-ID" })).toHaveValue("DE.Example.a1");
  await expect(page.getByRole("textbox", { name: /^Name/ })).toHaveValue("Person A");

  await page.getByRole("textbox", { name: "SAFE-ID" }).fill("a".repeat(256));
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Die SAFE-ID darf höchstens 255 Zeichen lang sein.")).toBeVisible();
  expect(
    await db
      .selectFrom("participant")
      .select("id")
      .where("appointment_id", "=", appointmentId(page))
      .execute(),
  ).toEqual([]);
});

test("a person is added and edited by SAFE-ID", async ({ page, db }) => {
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
  const upper = "DE.Example.00000000-0000-4000-8000-00000000000A.000A";
  await addPerson(page, { safeId: ` ${upper} `, name: "Person A" });
  await addPerson(page, { safeId: safeIdOf("b") });
  await expect(personRows(page)).toHaveCount(2);
  await expect(personRows(page).first()).toContainText(upper);
  await expect(personRows(page).first()).toContainText("Person A");
  await expect(personRows(page).nth(1)).toHaveText(safeIdOf("b"));
  const id = appointmentId(page);

  // The SAFE-ID is stored as typed, apart from the spaces around it.
  expect(
    await db
      .selectFrom("participant")
      .select(["email", "safe_id", "name"])
      .where("appointment_id", "=", id)
      .orderBy("created_at")
      .execute(),
  ).toEqual([
    { email: null, safe_id: upper, name: "Person A" },
    { email: null, safe_id: safeIdOf("b"), name: null },
  ]);

  // Edit: the page for the SAFE-ID opens with the saved values, and saving replaces them.
  await personRows(page)
    .first()
    .getByRole("button", { name: /bearbeiten$/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/verfahrensbeteiligte/(?!neu)[^/?]+$`));
  await expect(page.getByRole("textbox", { name: "SAFE-ID" })).toHaveValue(upper);
  await expect(page.getByRole("textbox", { name: /E-Mail-Adresse/ })).toHaveCount(0);
  await page.getByRole("textbox", { name: "SAFE-ID" }).fill(safeIdOf("c"));
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(personRows(page).first()).toContainText(safeIdOf("c"));

  await addSlot(page, nextWeek[0]!);
  await addSlot(page, nextWeek[1]!);
  await page.getByRole("button", { name: "Weiter" }).click();
  const people = page.getByRole("group", { name: "Verfahrensbeteiligte", exact: true });
  await expect(people.getByRole("listitem")).toHaveText([
    `SAFE-ID: ${safeIdOf("c")}, Person A`,
    `SAFE-ID: ${safeIdOf("b")}`,
  ]);
});

test("a new person needs a known way in the URL", async ({ page }) => {
  await page.getByRole("button", { name: ADD_BY_EMAIL }).click();
  const path = new URL(page.url()).pathname;

  for (const search of ["", "?mit=fax"]) {
    expect((await page.goto(`${path}${search}`))?.status()).toBe(404);
  }
});

test("people added with both ways or only a name keep working", async ({ page, db }) => {
  const id = await seedDraft(db, "574 C 65412/26", 0);
  // The form lists people by created_at, then by their random id. Rows inserted together share
  // created_at, so each gets its own to keep the order of the rows below.
  await db
    .insertInto("participant")
    .values([
      {
        appointment_id: id,
        email: "person.a@example.com",
        safe_id: safeIdOf("a"),
        name: "Person A",
        type: "individual",
        token: `token-${id}-both`,
        created_at: new Date("2026-01-01T09:00:00Z"),
      },
      {
        appointment_id: id,
        name: "Person B",
        type: "individual",
        token: `token-${id}-name`,
        created_at: new Date("2026-01-01T09:01:00Z"),
      },
    ])
    .execute();
  await page.goto(`${BASE_PATH}/overview/new?entwurf=${id}`);

  // Both: the page for the SAFE-ID, which leaves the address as it is.
  await personRows(page)
    .first()
    .getByRole("button", { name: /bearbeiten$/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Wie lautet die SAFE-ID der Person?",
  );
  await expect(page.getByRole("textbox", { name: "SAFE-ID" })).toHaveValue(safeIdOf("a"));
  await page.getByRole("textbox", { name: "SAFE-ID" }).fill(safeIdOf("b"));
  await page.getByRole("textbox", { name: /^Name/ }).fill("");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(personRows(page).first()).toContainText(safeIdOf("b"));
  await expect(personRows(page).first()).toContainText("person.a@example.com");

  // Only a name: the page for the address, which now needs one.
  await personRows(page)
    .nth(1)
    .getByRole("button", { name: /bearbeiten$/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Wie lautet die E-Mail-Adresse der Person?",
  );
  await expect(page.getByRole("textbox", { name: "E-Mail-Adresse" })).toHaveValue("");
  await expect(page.getByRole("textbox", { name: /^Name/ })).toHaveValue("Person B");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Geben Sie eine E-Mail-Adresse an.")).toBeVisible();
  await page.getByRole("textbox", { name: "E-Mail-Adresse" }).fill("person.b@example.com");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(personRows(page).nth(1)).toContainText("person.b@example.com");

  expect(
    await db
      .selectFrom("participant")
      .select(["email", "safe_id", "name"])
      .where("appointment_id", "=", id)
      .orderBy("token")
      .execute(),
  ).toEqual([
    { email: "person.a@example.com", safe_id: safeIdOf("b"), name: null },
    { email: "person.b@example.com", safe_id: null, name: "Person B" },
  ]);
});

test("the form stops offering people at twenty", async ({ page, db }) => {
  const id = await seedDraft(db, "574 C 65412/26", 0);
  await db
    .insertInto("participant")
    .values(
      Array.from({ length: 20 }, (_, index) => ({
        appointment_id: id,
        email: `person.${index}@example.com`,
        type: "individual" as const,
        token: `token-${id}-${index}`,
      })),
    )
    .execute();

  await page.goto(`${BASE_PATH}/overview/new?entwurf=${id}`);

  await expect(personRows(page)).toHaveCount(20);
  await expect(page.getByRole("button", { name: ADD_BY_SAFE_ID })).toBeDisabled();
  await expect(page.getByRole("button", { name: ADD_BY_EMAIL })).toBeDisabled();
  await expect(page.getByText("Sie können höchstens 20 Personen angeben.")).toBeVisible();
});

test("the people are reviewed, published with personal links and never e-mailed", async ({
  page,
  db,
  users,
}) => {
  const personEmail = users.email();
  await page.getByRole("textbox", { name: "Aktenzeichen" }).fill("574 C 65412/26");
  await addPerson(page, { email: personEmail });
  await addPerson(page, { safeId: safeIdOf("b"), name: "Person B" });
  await addSlot(page, nextWeek[0]!);
  await addSlot(page, nextWeek[1]!);
  const id = appointmentId(page);

  await page.getByRole("button", { name: "Weiter" }).click();
  const people = page.getByRole("group", { name: "Verfahrensbeteiligte", exact: true });
  await expect(people.getByRole("listitem")).toHaveText([
    personEmail,
    `SAFE-ID: ${safeIdOf("b")}, Person B`,
  ]);
  await page.getByRole("button", { name: "Terminanfrage erstellen" }).click();
  await expect(page).toHaveURL(new RegExp(`/overview/${id}/created$`));

  const stored = await db
    .selectFrom("participant")
    .select(["email", "type", "token"])
    .where("appointment_id", "=", id)
    .orderBy("created_at")
    .execute();
  expect(stored.map(({ email, type }) => ({ email, type }))).toEqual([
    { email: personEmail, type: "individual" },
    { email: null, type: "individual" },
  ]);
  expect(new Set(stored.map(({ token }) => token)).size).toBe(2);

  // Only the judge is told; the people get no e-mail (the invitations are not sent yet).
  await readMail(page.request, judgeEmail, "Terminanfrage erstellt: Wir warten auf Rückmeldungen");
  expect(await messages(page.request, personEmail)).toEqual([]);

  // The personal link of a person who only has an address knows them, so the judge is told by
  // that address.
  const { id: judgeId } = await db
    .selectFrom("user")
    .select("id")
    .where("email", "=", judgeEmail)
    .executeTakeFirstOrThrow();
  await notifyOnEachAnswer(db, judgeId);
  await page.goto(`${BASE_PATH}/anfrage/${stored[0]!.token}`);
  await expect(page.getByRole("textbox", { name: "Ihr Name" })).toHaveCount(0);
  await page
    .getByRole("checkbox", { name: /^Verfügbar/ })
    .first()
    .check();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Danke für das Angeben Ihrer Verfügbarkeiten.",
  );
  const answer = await readMail(page.request, judgeEmail, "Neue Antwort auf Ihre Terminanfrage");
  expect(answer.text).toContain(`${personEmail} hat auf Ihre Terminanfrage geantwortet.`);
});

test("only the richter who created the draft can open the page of a person", async ({
  page,
  users,
}) => {
  await page.getByRole("button", { name: ADD_BY_SAFE_ID }).click();
  const path = `${new URL(page.url()).pathname}?mit=safe-id`;

  await page.context().clearCookies();
  await signIn(page, await users.create({ roles: ["richter"] }));
  expect((await page.goto(path))?.status()).toBe(404);

  await page.context().clearCookies();
  await signIn(page, await users.create({ roles: ["klaeger"] }));
  expect((await page.goto(path))?.status()).toBe(403);
});

test("only a richter can open the slot page", async ({ page, users }) => {
  await page.context().clearCookies();
  await signIn(page, await users.create({ roles: ["klaeger"] }));

  const response = await page.goto(`${BASE_PATH}/overview/anything/zeitfenster/neu`);

  expect(response?.status()).toBe(403);
});

test("only a richter can open the page", async ({ page, users }) => {
  await page.context().clearCookies();
  await signIn(page, await users.create({ roles: ["klaeger"] }));

  const response = await page.goto(`${BASE_PATH}/overview/new`);

  expect(response?.status()).toBe(403);
});
