import { randomUUID } from "node:crypto";

import type { Kysely } from "kysely";

import { windowKey } from "../app/core/domain/availability.ts";
import type { AppointmentStatus, Database } from "../app/database/types.ts";
import {
  BASE_PATH,
  expect,
  mailsWithSubject,
  notifyOnEachAnswer,
  readMail,
  signIn,
  skipAbsences,
  test,
} from "./fixtures.ts";

// 15:30 to 18:00, 09:00 to 13:00 and 15:00 to 17:00 Berlin time in November are 14:30 to 17:00,
// 08:00 to 12:00 and 14:00 to 16:00 UTC.
async function seedSurvey(
  db: Kysely<Database>,
  userId: string,
  status: AppointmentStatus = "open",
  minDurationMinutes: number | null = null,
) {
  const { id, universal_token } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen: "574 C 65412/26",
      court_code: "B2402",
      // A confirmed appointment needs its slot, so it is confirmed once the slots exist.
      status: status === "confirmed" ? "open" : status,
      universal_token: randomUUID(),
      min_duration_minutes: minDurationMinutes,
    })
    .returning(["id", "universal_token"])
    .executeTakeFirstOrThrow();
  const slots = await db
    .insertInto("time_slot")
    .values([
      { appointment_id: id, start_time: "2099-11-09T14:30:00Z", end_time: "2099-11-09T17:00:00Z" },
      { appointment_id: id, start_time: "2099-11-13T08:00:00Z", end_time: "2099-11-13T12:00:00Z" },
      { appointment_id: id, start_time: "2099-11-13T14:00:00Z", end_time: "2099-11-13T16:00:00Z" },
    ])
    .returning("id")
    .execute();
  if (status === "confirmed") {
    await db
      .updateTable("appointment")
      .set({
        status,
        confirmed_slot_id: slots[0]!.id,
        confirmed_start_time: "2099-11-09T14:30:00Z",
        confirmed_end_time: "2099-11-09T17:00:00Z",
      })
      .where("id", "=", id)
      .execute();
  }
  return { id, token: universal_token!, slotIds: slots.map((slot) => slot.id) };
}

// The answers of an earlier participant. A "yes" covers the whole slot unless a window is given.
async function seedResponses(
  db: Kysely<Database>,
  participantId: string,
  answers: Array<{ slotId: string; status: "yes" | "no"; window?: [string, string] }>,
) {
  for (const { slotId, status, window } of answers) {
    const { id } = await db
      .insertInto("participant_response")
      .values({ participant_id: participantId, slot_id: slotId, status })
      .returning("id")
      .executeTakeFirstOrThrow();
    if (status === "no") continue;
    const slot = await db
      .selectFrom("time_slot")
      .select(["start_time", "end_time"])
      .where("id", "=", slotId)
      .executeTakeFirstOrThrow();
    await db
      .insertInto("participant_response_window")
      .values({
        response_id: id,
        start_time: window?.[0] ?? slot.start_time,
        end_time: window?.[1] ?? slot.end_time!,
      })
      .execute();
  }
}

// The key of an availability window, as the survey form submits it.
const key = (slotId: string, start: string, end: string) =>
  windowKey({ slotId, start: new Date(start), end: new Date(end) });

const ANSWER_SUBJECT = "Neue Antwort auf Ihre Terminanfrage";
const NO_WINDOW_SUBJECT = "Kein Zeitfenster passt allen Verfahrensbeteiligten. 574 C 65412/26.";

// The events of the calendar in a mail, with folded lines joined and the status of each.
const eventStatuses = (calendar: string) =>
  [...calendar.replace(/\r\n /g, "").matchAll(/^STATUS:(\w+)$/gm)].map(([, status]) => status);

const FIRST = "Verfügbar am 9. November 2099, 15:30 bis 18:00";
const SECOND = "Verfügbar am 13. November 2099, 09:00 bis 13:00";
const THIRD = "Verfügbar am 13. November 2099, 15:00 bis 17:00";

test("a guest of the universal link gives a name and availabilities, reviews them and finishes", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  await notifyOnEachAnswer(db, judge.id);
  const { id, token } = await seedSurvey(db, judge.id);

  // No login is needed.
  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Geben Sie Ihre Verfügbarkeiten an",
  );
  await expect(page.getByText("574 C 65412/26")).toBeVisible();
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([
    "9. November 2099",
    "13. November 2099",
  ]);
  await expect(page.getByRole("checkbox", { name: /^Verfügbar/ })).toHaveCount(3);

  await page.getByRole("textbox", { name: "Ihr Name" }).fill("Guest C");
  await page.getByRole("checkbox", { name: FIRST }).check();
  await page.getByRole("checkbox", { name: THIRD }).check();
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/zusammenfassung\\?`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Bitte überprüfen Sie Ihre Angaben",
  );
  await expect(page.getByText("574 C 65412/26")).toBeVisible();
  await expect(page.getByText("Guest C")).toBeVisible();
  await expect(page.getByText("15:30 bis 18:00 – verfügbar")).toBeVisible();
  await expect(page.getByText("09:00 bis 13:00 – nicht verfügbar")).toBeVisible();
  await expect(page.getByText("15:00 bis 17:00 – verfügbar")).toBeVisible();

  // Nothing is stored before the guest finishes, and going back keeps the answer.
  expect(
    await db.selectFrom("participant").select("id").where("appointment_id", "=", id).execute(),
  ).toEqual([]);
  await page.getByRole("button", { name: "Zurück" }).click();
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}\\?`));
  await expect(page.getByRole("textbox", { name: "Ihr Name" })).toHaveValue("Guest C");
  await expect(page.getByRole("checkbox", { name: FIRST })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: SECOND })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: THIRD })).toBeChecked();

  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();

  // Sharing Abwesenheiten is optional.
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/abwesenheiten\\?teilnehmer=`));
  await page.getByRole("link", { name: "Weiter" }).click();

  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/naechste-schritte\\?teilnehmer=`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Danke für das Angeben Ihrer Verfügbarkeiten.",
  );
  await expect(page.locator(".kern-alert--info")).toBeVisible();
  // A guest is not signed in: no sidebar, and the breadcrumb leads to the public start page.
  await expect(page.getByRole("navigation", { name: "Bereiche" })).toHaveCount(0);
  await expect(
    page
      .getByRole("navigation", { name: "Brotkrumen" })
      .getByRole("link", { name: "Verhandlungstermin-Finder" }),
  ).toHaveAttribute("href", `${BASE_PATH}/`);
  await expect(page.getByText("15:30 bis 18:00", { exact: true })).toBeVisible();
  await expect(page.getByText("15:00 bis 17:00", { exact: true })).toBeVisible();
  await expect(page.getByText("09:00 bis 13:00", { exact: true })).toHaveCount(0);

  // Only a signed-in user gets the sidebar on the same page.
  const resultUrl = page.url();
  await signIn(page, judge);
  await page.goto(resultUrl);
  await expect(page.getByRole("navigation", { name: "Bereiche" })).toBeVisible();
  await expect(page.getByText("15:30 bis 18:00", { exact: true })).toBeVisible();

  const participants = await db
    .selectFrom("participant")
    .select(["id", "name", "type", "token"])
    .where("appointment_id", "=", id)
    .execute();
  expect(participants).toEqual([
    { id: expect.any(String), name: "Guest C", type: "universal", token: null },
  ]);
  const responses = await db
    .selectFrom("participant_response")
    .innerJoin("time_slot", "time_slot.id", "participant_response.slot_id")
    .select(["time_slot.start_time", "participant_response.status"])
    .where("participant_response.participant_id", "=", participants[0]!.id)
    .orderBy("time_slot.start_time")
    .execute();
  expect(responses.map((response) => response.status)).toEqual(["yes", "no", "yes"]);

  // The judge is told who answered. The window Guest C is unavailable for is cancelled in the
  // calendar; the others list Guest C as available.
  const mail = await readMail(page.request, judge.email, ANSWER_SUBJECT);
  expect(mail.text).toContain("Guest C hat auf Ihre Terminanfrage geantwortet.");
  expect(mail.text).toContain("verfügbar: Guest C");
  expect(mail.text).toContain("Diese Zeitfenster wurden abgesagt.");
  const calendar = mail.attachments["terminanfrage.ics"]!;
  expect(eventStatuses(calendar)).toEqual(["TENTATIVE", "CANCELLED", "TENTATIVE"]);
  expect(calendar.replace(/\r\n /g, "")).toContain("Verfügbar: Guest C");
  expect(calendar).toContain("SEQUENCE:1");
});

test("a guest who has no time at all is told that no option works", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, token } = await seedSurvey(db, judge.id);

  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await page.getByRole("textbox", { name: "Ihr Name" }).fill("Guest C");
  await page.getByRole("checkbox", { name: "Kein Zeitfenster passt" }).check();
  await page.getByRole("button", { name: "Weiter" }).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Bitte überprüfen Sie Ihre Angaben",
  );
  await expect(page.getByText("– nicht verfügbar")).toHaveCount(3);
  await expect(page.getByText("09:00 bis 13:00 – nicht verfügbar")).toBeVisible();
  await expect(page.getByText(/– verfügbar$/)).toHaveCount(0);

  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();

  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/naechste-schritte\\?teilnehmer=`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Es gibt leider kein Zeitfenster, an dem alle Verfahrensbeteiligten Zeit haben.",
  );
  await expect(
    page.getByText("Das Gericht wird wahrscheinlich eine neue Terminanfrage erstellen."),
  ).toBeVisible();

  const statuses = await db
    .selectFrom("participant_response")
    .innerJoin("participant", "participant.id", "participant_response.participant_id")
    .select("participant_response.status")
    .where("participant.appointment_id", "=", id)
    .execute();
  expect(statuses.map((response) => response.status)).toEqual(["no", "no", "no"]);

  // No window is left, so the appointment is cancelled and the judge is told that the survey is
  // finished. With the defaults that is the only mail.
  const { status, finished_notified_at } = await db
    .selectFrom("appointment")
    .select(["status", "finished_notified_at"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  expect(status).toBe("cancelled");
  expect(finished_notified_at).not.toBeNull();
  const mail = await readMail(page.request, judge.email, NO_WINDOW_SUBJECT);
  expect(mail.text).toContain("Kein Zeitfenster passt.");
  // Mailpit gives the text with CRLF line ends.
  expect(mail.text).toContain(
    `Neue Terminanfrage starten:\r\n${new URL(`${BASE_PATH}/overview/new`, page.url()).href}\r\n`,
  );
  expect(await mailsWithSubject(page.request, judge.email, ANSWER_SUBJECT)).toEqual([]);
  expect(eventStatuses(mail.attachments["terminanfrage.ics"]!)).toEqual([
    "CANCELLED",
    "CANCELLED",
    "CANCELLED",
  ]);
});

test("every answer raises the calendar sequence, and the last window being ruled out cancels the appointment", async ({
  page,
  browser,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  await notifyOnEachAnswer(db, judge.id);
  const { id, token } = await seedSurvey(db, judge.id);
  const sequence = async () =>
    (
      await db
        .selectFrom("appointment")
        .select(["calendar_sequence", "status"])
        .where("id", "=", id)
        .executeTakeFirstOrThrow()
    ).calendar_sequence;

  // Guest C can only attend the first window.
  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await page.getByRole("textbox", { name: "Ihr Name" }).fill("Guest C");
  await page.getByRole("checkbox", { name: FIRST }).check();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();
  await skipAbsences(page);
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/naechste-schritte`));

  const first = await readMail(page.request, judge.email, ANSWER_SUBJECT);
  expect(first.attachments["terminanfrage.ics"]).toContain("SEQUENCE:1");
  expect(eventStatuses(first.attachments["terminanfrage.ics"]!)).toEqual([
    "TENTATIVE",
    "CANCELLED",
    "CANCELLED",
  ]);
  expect(await sequence()).toBe(1);

  // Guest D is only offered the first window and cannot attend it either.
  const guest = await browser.newPage();
  await guest.goto(`${BASE_PATH}/anfrage/${token}`);
  await expect(guest.getByRole("checkbox", { name: /^Verfügbar/ })).toHaveCount(1);
  await guest.getByRole("textbox", { name: "Ihr Name" }).fill("Guest D");
  await guest.getByRole("checkbox", { name: "Kein Zeitfenster passt" }).check();
  await guest.getByRole("button", { name: "Weiter" }).click();
  await guest.getByRole("button", { name: "Terminanfrage abschließen" }).click();

  // The guest who ruled out the last window still gets the sorry page, not a 404.
  await expect(guest.getByRole("heading", { level: 1 })).toHaveText(
    "Es gibt leider kein Zeitfenster, an dem alle Verfahrensbeteiligten Zeit haben.",
  );
  await guest.close();

  // The answer that leaves no window gets only the mail about the finished survey, not a second
  // mail about the answer.
  const second = await readMail(page.request, judge.email, NO_WINDOW_SUBJECT);
  expect(second.attachments["terminanfrage.ics"]).toContain("SEQUENCE:2");
  expect(await mailsWithSubject(page.request, judge.email, ANSWER_SUBJECT)).toHaveLength(1);
  expect(eventStatuses(second.attachments["terminanfrage.ics"]!)).toEqual([
    "CANCELLED",
    "CANCELLED",
    "CANCELLED",
  ]);
  expect(await sequence()).toBe(2);
  expect(
    (await db.selectFrom("appointment").select("status").where("id", "=", id).executeTakeFirst())
      ?.status,
  ).toBe("cancelled");

  // The survey of a cancelled appointment keeps telling later guests the same.
  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Es gibt leider kein Zeitfenster, an dem alle Verfahrensbeteiligten Zeit haben.",
  );
  // It names the court and lists what was proposed, but has no sidebar.
  await expect(page.getByRole("navigation", { name: "Bereiche" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Brotkrumen" })).toContainText("Terminanfrage");
  await expect(page.getByText("574 C 65412/26")).toBeVisible();
  await expect(page.getByText("Gericht", { exact: true })).toBeVisible();
  await expect(page.getByText("Amtsgericht Biberach an der Riß")).toBeVisible();
  await expect(page.getByText(/^\d\d:\d\d bis \d\d:\d\d$/)).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Problem mit dieser Seite melden" })).toBeVisible();
});

test("the form needs a name and an answer", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, token } = await seedSurvey(db, judge.id);

  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByText("Geben Sie Ihren Namen an.")).toBeVisible();
  await expect(
    page.getByText(
      "Wählen Sie mindestens ein Zeitfenster aus oder geben Sie an, dass kein Zeitfenster passt.",
    ),
  ).toBeVisible();

  // What was entered stays in place while the rest is corrected.
  await page.getByRole("textbox", { name: "Ihr Name" }).fill("Guest C");
  await page.getByRole("checkbox", { name: SECOND }).check();
  await page.getByRole("checkbox", { name: "Kein Zeitfenster passt" }).check();
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(
    page.getByText(
      "Sie können nicht zugleich Zeitfenster auswählen und angeben, dass keines passt.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Ihr Name" })).toHaveValue("Guest C");
  await expect(page.getByRole("checkbox", { name: SECOND })).toBeChecked();

  await page.getByRole("checkbox", { name: "Kein Zeitfenster passt" }).uncheck();
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/zusammenfassung`));

  expect(
    await db.selectFrom("participant").select("id").where("appointment_id", "=", id).execute(),
  ).toEqual([]);
});

test("the review and the result need a valid answer", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  const { token } = await seedSurvey(db, judge.id);

  // A made-up answer goes back to the form.
  await page.goto(
    `${BASE_PATH}/anfrage/${token}/zusammenfassung?name=Guest+C&verfuegbar=${randomUUID()}`,
  );
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}\\?name=Guest\\+C`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Geben Sie Ihre Verfügbarkeiten an",
  );

  // Neither does the result page show anything for someone who has not answered.
  await page.goto(`${BASE_PATH}/anfrage/${token}/naechste-schritte?teilnehmer=${randomUUID()}`);
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}$`));
  await page.goto(`${BASE_PATH}/anfrage/${token}/naechste-schritte`);
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}$`));
});

test("a personal link knows the guest, asks for no name and answers once", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id } = await seedSurvey(db, judge.id);
  const token = randomUUID();
  const { id: participantId } = await db
    .insertInto("participant")
    .values({ appointment_id: id, name: "Guest D", type: "individual", token })
    .returning("id")
    .executeTakeFirstOrThrow();

  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Geben Sie Ihre Verfügbarkeiten an",
  );
  await expect(page.getByRole("textbox", { name: "Ihr Name" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: SECOND }).check();
  await page.getByRole("button", { name: "Weiter" }).click();

  // The guest is known, so the review has no section for the name.
  await expect(page.getByRole("heading", { name: "Zeitfenster" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ihre Daten" })).toHaveCount(0);
  await expect(page.getByText("Guest D")).toHaveCount(0);
  await expect(page.getByText("09:00 bis 13:00 – verfügbar")).toBeVisible();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();

  await expect(page).toHaveURL(
    new RegExp(`/anfrage/${token}/abwesenheiten\\?teilnehmer=${participantId}$`),
  );
  await page.getByRole("link", { name: "Weiter" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/anfrage/${token}/naechste-schritte\\?teilnehmer=${participantId}$`),
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Danke für das Angeben Ihrer Verfügbarkeiten.",
  );
  await expect(page.getByText("09:00 bis 13:00", { exact: true })).toBeVisible();

  // No second participant was created, and opening the link again shows the result.
  expect(
    await db.selectFrom("participant").select("id").where("appointment_id", "=", id).execute(),
  ).toHaveLength(1);
  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/naechste-schritte\\?teilnehmer=`));
});

test("a window another participant has no time for is not offered", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  await notifyOnEachAnswer(db, judge.id);
  const { id, token, slotIds } = await seedSurvey(db, judge.id);
  const { id: other } = await db
    .insertInto("participant")
    .values({ appointment_id: id, name: "Guest E", type: "universal" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await seedResponses(db, other, [
    { slotId: slotIds[0]!, status: "no" },
    { slotId: slotIds[1]!, status: "yes" },
    { slotId: slotIds[2]!, status: "yes" },
  ]);

  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await expect(page.getByRole("checkbox", { name: /^Verfügbar/ })).toHaveCount(2);
  await expect(page.getByRole("checkbox", { name: FIRST })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "9. November 2099" })).toHaveCount(0);

  await page.getByRole("textbox", { name: "Ihr Name" }).fill("Guest C");
  await page.getByRole("checkbox", { name: THIRD }).check();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();
  await skipAbsences(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Danke für das Angeben Ihrer Verfügbarkeiten.",
  );

  // Guest E's earlier answer keeps the first window cancelled, Guest C cancels the second, and
  // the third lists both guests.
  const mail = await readMail(page.request, judge.email, ANSWER_SUBJECT);
  const calendar = mail.attachments["terminanfrage.ics"]!;
  expect(eventStatuses(calendar)).toEqual(["CANCELLED", "CANCELLED", "TENTATIVE"]);
  expect(calendar.replace(/\r\n /g, "")).toContain("Verfügbar: Guest E\\, Guest C");
  expect(calendar).toContain("SEQUENCE:1");
});

test("a guest sees the sorry page right away when every window is ruled out", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, token, slotIds } = await seedSurvey(db, judge.id);
  const { id: other } = await db
    .insertInto("participant")
    .values({ appointment_id: id, name: "Guest E", type: "universal" })
    .returning("id")
    .executeTakeFirstOrThrow();
  await seedResponses(
    db,
    other,
    slotIds.map((slotId) => ({ slotId, status: "no" as const })),
  );

  await page.goto(`${BASE_PATH}/anfrage/${token}`);

  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Es gibt leider kein Zeitfenster, an dem alle Verfahrensbeteiligten Zeit haben.",
  );
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Weiter" })).toHaveCount(0);

  // The review does not let anyone answer either.
  await page.goto(`${BASE_PATH}/anfrage/${token}/zusammenfassung?name=Guest+C&keines=1`);
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}$`));
});

test("unknown, draft and closed surveys are not found", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  const open = await seedSurvey(db, judge.id);
  const draft = await seedSurvey(db, judge.id, "draft");
  const confirmed = await seedSurvey(db, judge.id, "confirmed");

  // The appointment id is no link; only the universal token is.
  for (const token of [randomUUID(), open.id, draft.token, confirmed.token]) {
    for (const path of ["", "/zusammenfassung?keines=1&name=Guest+C", "/naechste-schritte"]) {
      const response = await page.goto(`${BASE_PATH}/anfrage/${token}${path}`);
      expect(response?.status()).toBe(404);
    }
  }
});

test("answering a survey that closed in the meantime stores nothing", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, token, slotIds } = await seedSurvey(db, judge.id);

  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await page.getByRole("textbox", { name: "Ihr Name" }).fill("Guest C");
  await page.getByRole("checkbox", { name: FIRST }).check();
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/zusammenfassung`));

  await db
    .updateTable("appointment")
    .set({
      status: "confirmed",
      confirmed_slot_id: slotIds[0]!,
      confirmed_start_time: "2099-11-09T14:30:00Z",
      confirmed_end_time: "2099-11-09T17:00:00Z",
    })
    .where("id", "=", id)
    .execute();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();

  await expect(page.getByText("404")).toBeVisible();
  expect(
    await db.selectFrom("participant").select("id").where("appointment_id", "=", id).execute(),
  ).toEqual([]);
});

test("a smaller availability window is stored and narrows the slot for the next guest", async ({
  page,
  browser,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  await notifyOnEachAnswer(db, judge.id);
  const { id, token, slotIds } = await seedSurvey(db, judge.id, "open", 60);

  // Guest C is available from 16:00 to 17:00 and from 16:30 to 17:30 in the first slot, which
  // become one window, and for all of the second slot.
  const search = new URLSearchParams([
    ["name", "Guest C"],
    ["verfuegbar", key(slotIds[0]!, "2099-11-09T15:00:00Z", "2099-11-09T16:00:00Z")],
    ["verfuegbar", key(slotIds[0]!, "2099-11-09T15:30:00Z", "2099-11-09T16:30:00Z")],
    ["verfuegbar", key(slotIds[1]!, "2099-11-13T08:00:00Z", "2099-11-13T12:00:00Z")],
  ]);
  await page.goto(`${BASE_PATH}/anfrage/${token}/zusammenfassung?${search}`);
  await expect(page.getByText("15:30 bis 18:00 – teilweise verfügbar")).toBeVisible();
  await expect(page.getByText("16:00 bis 17:30 – verfügbar")).toBeVisible();
  await expect(page.getByText("09:00 bis 13:00 – verfügbar")).toBeVisible();
  await expect(page.getByText("15:00 bis 17:00 – nicht verfügbar")).toBeVisible();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();
  await skipAbsences(page);

  // The result names the exact window to keep free.
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/naechste-schritte`));
  await expect(page.getByText("16:00 bis 17:30", { exact: true })).toBeVisible();

  const windows = await db
    .selectFrom("participant_response_window")
    .innerJoin(
      "participant_response",
      "participant_response.id",
      "participant_response_window.response_id",
    )
    .innerJoin("participant", "participant.id", "participant_response.participant_id")
    .select([
      "participant_response.slot_id",
      "participant_response_window.start_time",
      "participant_response_window.end_time",
    ])
    .where("participant.appointment_id", "=", id)
    .orderBy("participant_response_window.start_time")
    .execute();
  expect(windows).toEqual([
    {
      slot_id: slotIds[0],
      start_time: new Date("2099-11-09T15:00:00Z"),
      end_time: new Date("2099-11-09T16:30:00Z"),
    },
    {
      slot_id: slotIds[1],
      start_time: new Date("2099-11-13T08:00:00Z"),
      end_time: new Date("2099-11-13T12:00:00Z"),
    },
  ]);

  // The judge reads the exact window, and the calendar event shrinks to it.
  const mail = await readMail(page.request, judge.email, ANSWER_SUBJECT);
  expect(mail.text).toContain("16:00 bis 17:30 Uhr: verfügbar: Guest C");
  const calendar = mail.attachments["terminanfrage.ics"]!;
  expect(eventStatuses(calendar)).toEqual(["TENTATIVE", "TENTATIVE", "CANCELLED"]);
  expect(calendar).toContain("DTSTART:20991109T150000Z");
  expect(calendar).toContain("DTEND:20991109T163000Z");

  // Guest D is offered what is left: the first slot from 16:00 to 17:30 only.
  const guest = await browser.newPage();
  await guest.goto(`${BASE_PATH}/anfrage/${token}`);
  await expect(guest.getByRole("checkbox", { name: /^Verfügbar/ })).toHaveCount(2);
  await expect(
    guest.getByRole("checkbox", { name: "Verfügbar am 9. November 2099, 16:00 bis 17:30" }),
  ).toBeVisible();
  await expect(guest.getByRole("checkbox", { name: FIRST })).toHaveCount(0);

  // The whole slot cannot be answered any more, and neither can a window shorter than the
  // minimum duration: both go back to the form.
  for (const stale of [
    key(slotIds[0]!, "2099-11-09T14:30:00Z", "2099-11-09T17:00:00Z"),
    key(slotIds[0]!, "2099-11-09T15:00:00Z", "2099-11-09T15:59:00Z"),
  ]) {
    await guest.goto(
      `${BASE_PATH}/anfrage/${token}/zusammenfassung?name=Guest+D&verfuegbar=${stale}`,
    );
    await expect(guest).toHaveURL(new RegExp(`/anfrage/${token}\\?name=Guest\\+D`));
  }
  await guest.close();

  expect(
    await db.selectFrom("participant").select("id").where("appointment_id", "=", id).execute(),
  ).toHaveLength(1);
});

test("the appointment is cancelled when the guests have no time in common that is long enough", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, token, slotIds } = await seedSurvey(db, judge.id, "open", 60);
  const { id: other } = await db
    .insertInto("participant")
    .values({ appointment_id: id, name: "Guest E", type: "universal" })
    .returning("id")
    .executeTakeFirstOrThrow();
  // Guest E can only attend the first slot, from 15:30 to 17:00.
  await seedResponses(db, other, [
    {
      slotId: slotIds[0]!,
      status: "yes",
      window: ["2099-11-09T14:30:00Z", "2099-11-09T16:00:00Z"],
    },
    { slotId: slotIds[1]!, status: "no" },
    { slotId: slotIds[2]!, status: "no" },
  ]);

  // Guest C is offered that window and can attend its first hour only. Together with a second
  // guest who can attend the last hour only, nothing would be left.
  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await expect(page.getByRole("checkbox", { name: /^Verfügbar/ })).toHaveCount(1);
  const firstHour = key(slotIds[0]!, "2099-11-09T14:30:00Z", "2099-11-09T15:30:00Z");
  await page.goto(
    `${BASE_PATH}/anfrage/${token}/zusammenfassung?name=Guest+C&verfuegbar=${firstHour}`,
  );
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();
  await skipAbsences(page);
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/naechste-schritte`));

  const status = () =>
    db
      .selectFrom("appointment")
      .select("status")
      .where("id", "=", id)
      .executeTakeFirstOrThrow()
      .then((row) => row.status);
  expect(await status()).toBe("open");

  // Guest D can only attend from 16:15, which leaves 15 minutes with Guest C: less than the
  // minimum duration, so the answer is not accepted as it stands. The form still shows the window,
  // so Guest D can remove it. Saying no then cancels the appointment.
  const lastPart = key(slotIds[0]!, "2099-11-09T15:15:00Z", "2099-11-09T15:30:00Z");
  await page.goto(
    `${BASE_PATH}/anfrage/${token}/zusammenfassung?name=Guest+D&verfuegbar=${lastPart}`,
  );
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}\\?name=Guest\\+D`));
  await expect(page.getByText("16:15 bis 16:30 – verfügbar")).toBeVisible();
  await page.getByRole("button", { name: /^Zeitfenster 16:15 bis 16:30 .* löschen$/ }).click();
  await expect(page.getByText("16:15 bis 16:30 – verfügbar")).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Kein Zeitfenster passt" }).check();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Es gibt leider kein Zeitfenster, an dem alle Verfahrensbeteiligten Zeit haben.",
  );
  expect(await status()).toBe("cancelled");
});

test("a guest adds, changes and removes smaller windows and finishes with them", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, token } = await seedSurvey(db, judge.id, "open", 60);
  const add = (window: string) =>
    page.getByRole("button", { name: `Kleineres Zeitfenster hinzufügen am ${window}` });
  const begin = page.getByLabel("Beginn", { exact: true });
  const finish = page.getByLabel("Ende", { exact: true });
  const fill = async (start: string, end: string) => {
    await begin.fill(start);
    await finish.fill(end);
  };

  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await page.getByRole("textbox", { name: "Ihr Name" }).fill("Guest C");
  await page.getByRole("checkbox", { name: FIRST }).check();
  await add("9. November 2099, 15:30 bis 18:00").click();

  // The page starts with the whole offered window.
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/zeitfenster\\?`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Geben Sie ein kleineres Zeitfenster an",
  );
  await expect(
    page.getByRole("heading", { level: 2, name: "Montag, 9. November 2099 von 15:30 bis 18:00" }),
  ).toBeVisible();
  await expect(begin).toHaveValue("15:30");
  await expect(finish).toHaveValue("18:00");

  // A window shorter than the minimum duration is rejected.
  await fill("16:00", "16:30");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByText("Das Zeitfenster muss mindestens 60 Minuten lang sein."),
  ).toBeVisible();

  await fill("16:00", "17:15");
  await page.getByRole("button", { name: "Speichern" }).click();

  // Back on the survey, the window replaces the tick, and the name is kept.
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}\\?`));
  await expect(page.getByRole("textbox", { name: "Ihr Name" })).toHaveValue("Guest C");
  await expect(page.getByText("Teilweise verfügbar")).toBeVisible();
  await expect(page.getByText("16:00 bis 17:15 – verfügbar")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: FIRST })).toHaveCount(0);

  // Changing it starts from its own times.
  await page
    .getByRole("button", {
      name: "Zeitfenster 16:00 bis 17:15 am 9. November 2099, 15:30 bis 18:00 ändern",
    })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Ändern Sie das kleinere Zeitfenster",
  );
  await expect(begin).toHaveValue("16:00");
  await expect(finish).toHaveValue("17:15");
  await fill("16:15", "17:15");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("16:15 bis 17:15 – verfügbar")).toBeVisible();

  // A second window that touches the first becomes one with it.
  await add("9. November 2099, 15:30 bis 18:00").click();
  await fill("17:15", "18:00");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("16:15 bis 18:00 – verfügbar")).toBeVisible();
  await expect(page.getByText(/– verfügbar$/)).toHaveCount(1);

  // A window that is removed again leaves the box empty.
  await add("13. November 2099, 15:00 bis 17:00").click();
  await fill("15:00", "16:00");
  await page.getByRole("button", { name: "Speichern" }).click();
  await page
    .getByRole("button", {
      name: "Zeitfenster 15:00 bis 16:00 am 13. November 2099, 15:00 bis 17:00 löschen",
    })
    .click();
  await expect(page.getByRole("checkbox", { name: THIRD })).not.toBeChecked();
  await expect(page.getByText("Teilweise verfügbar")).toHaveCount(1);

  // Cancelling the page keeps the draft as it was.
  await add("13. November 2099, 09:00 bis 13:00").click();
  await page.getByRole("link", { name: "Abbrechen" }).click();
  await expect(page.getByText("16:15 bis 18:00 – verfügbar")).toBeVisible();

  await page.getByRole("checkbox", { name: SECOND }).check();
  await page.getByRole("button", { name: "Weiter" }).click();
  await expect(page.getByText("15:30 bis 18:00 – teilweise verfügbar")).toBeVisible();
  await expect(page.getByText("16:15 bis 18:00 – verfügbar")).toBeVisible();
  await expect(page.getByText("09:00 bis 13:00 – verfügbar")).toBeVisible();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();
  await skipAbsences(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Danke für das Angeben Ihrer Verfügbarkeiten.",
  );

  const windows = await db
    .selectFrom("participant_response_window")
    .innerJoin(
      "participant_response",
      "participant_response.id",
      "participant_response_window.response_id",
    )
    .innerJoin("participant", "participant.id", "participant_response.participant_id")
    .select(["participant_response_window.start_time", "participant_response_window.end_time"])
    .where("participant.appointment_id", "=", id)
    .orderBy("participant_response_window.start_time")
    .execute();
  expect(windows).toEqual([
    { start_time: new Date("2099-11-09T15:15:00Z"), end_time: new Date("2099-11-09T17:00:00Z") },
    { start_time: new Date("2099-11-13T08:00:00Z"), end_time: new Date("2099-11-13T12:00:00Z") },
  ]);
});

test("the survey names the weekday of every date, and cancelling throws the draft away", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { token } = await seedSurvey(db, judge.id);

  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  // 9 and 13 November 2099 are a Monday and a Friday.
  await expect(page.getByText("Montag", { exact: true })).toBeVisible();
  await expect(page.getByText("Freitag", { exact: true })).toBeVisible();

  await page.getByRole("textbox", { name: "Ihr Name" }).fill("Guest C");
  await page.getByRole("checkbox", { name: FIRST }).check();
  await page.getByRole("link", { name: "Abbrechen" }).click();

  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}$`));
  await expect(page.getByRole("textbox", { name: "Ihr Name" })).toHaveValue("");
  await expect(page.getByRole("checkbox", { name: FIRST })).not.toBeChecked();
});

test("a guest shares Abwesenheiten after answering, and the judge sees them", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, token } = await seedSurvey(db, judge.id);
  // General hours, a Tuesday with them and a Thursday with hours of its own.
  await db
    .insertInto("richter")
    .values({ user_id: judge.id, hearing_start_time: "08:30", hearing_end_time: "16:30" })
    .onConflict((oc) =>
      oc.column("user_id").doUpdateSet({ hearing_start_time: "08:30", hearing_end_time: "16:30" }),
    )
    .execute();
  await db
    .insertInto("sitzungstag")
    .values([
      { user_id: judge.id, weekday: 4, start_time: "09:30", end_time: "17:00" },
      { user_id: judge.id, weekday: 2, start_time: null, end_time: null },
    ])
    .execute();

  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  await page.getByRole("textbox", { name: "Ihr Name" }).fill("Guest C");
  await page.getByRole("checkbox", { name: FIRST }).check();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();

  // The answer is saved, then comes the optional step.
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/abwesenheiten\\?teilnehmer=`));
  const listUrl = page.url();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Optional: Teilen Sie Abwesenheiten mit dem Gericht. Das erhöht die Wahrscheinlichkeit, einen passenden Termin zu finden.",
  );
  await expect(
    page
      .getByRole("region", { name: "Verhandlungszeiten des Richters bzw. der Richterin" })
      .getByRole("listitem"),
  ).toHaveText(["Dienstags von 08:30 bis 16:30", "Donnerstags von 09:30 bis 17:00"]);
  await expect(page.getByText("Sie haben keine Abwesenheiten hinzugefügt.")).toBeVisible();

  // A single day.
  await page.getByRole("link", { name: "Tag hinzufügen" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Fügen Sie Ihre Abwesenheit hinzu",
  );
  await page.getByLabel("Datum").fill("2099-11-12");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(listUrl);
  await expect(page.getByRole("cell", { name: "12. November 2099", exact: true })).toBeVisible();

  // A range whose end is before its start is refused, and saved once corrected.
  await page.getByRole("link", { name: "Zeitraum hinzufügen" }).click();
  await page.getByLabel("Startdatum").fill("2099-12-22");
  await page.getByLabel("Enddatum").fill("2099-12-20");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Das Enddatum darf nicht vor dem Startdatum liegen.")).toBeVisible();
  await expect(page.getByLabel("Startdatum")).toHaveValue("2099-12-22");
  await page.getByLabel("Enddatum").fill("2100-01-10");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page).toHaveURL(listUrl);
  await expect(
    page.getByRole("cell", { name: "22. Dezember 2099 bis 10. Januar 2100", exact: true }),
  ).toBeVisible();

  // Changing the day keeps it a single day.
  await page.getByRole("link", { name: "Abwesenheit 12. November 2099 bearbeiten" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ändern Sie Ihre Abwesenheit");
  await expect(page.getByLabel("Datum")).toHaveValue("2099-11-12");
  await page.getByLabel("Datum").fill("2099-11-11");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("cell", { name: "11. November 2099", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "12. November 2099", exact: true })).toHaveCount(0);

  // Deleting the range.
  await page
    .getByRole("button", { name: "Abwesenheit 22. Dezember 2099 bis 10. Januar 2100 löschen" })
    .click();
  await expect(page).toHaveURL(listUrl);
  await expect(page.getByRole("cell", { name: /Dezember/ })).toHaveCount(0);

  await page.getByRole("link", { name: "Weiter" }).click();
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}/naechste-schritte\\?teilnehmer=`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Danke für das Angeben Ihrer Verfügbarkeiten.",
  );

  const stored = await db
    .selectFrom("absence")
    .innerJoin("participant", "participant.id", "absence.participant_id")
    .select(["participant.name", "absence.start_day", "absence.end_day"])
    .where("participant.appointment_id", "=", id)
    .execute();
  expect(stored).toEqual([{ name: "Guest C", start_day: "2099-11-11", end_day: "2099-11-11" }]);

  // The judge sees who shared Abwesenheiten, and on the page of the person, when.
  await signIn(page, judge);
  await page.goto(`${BASE_PATH}/overview/${id}`);
  await expect(page.getByRole("row").filter({ hasText: "Guest C" })).toContainText("Abwesenheiten");
  await page.getByRole("link", { name: "Angaben von Guest C ansehen" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Guest C");
  const section = page.getByRole("region", { name: "Abwesenheiten" });
  await expect(section.getByText("11. November 2099")).toBeVisible();
});

test("Abwesenheiten belong to the guest who answered", async ({ page, users, db }) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, token } = await seedSurvey(db, judge.id);
  const personal = randomUUID();
  const { id: participantId } = await db
    .insertInto("participant")
    .values({ appointment_id: id, name: "Guest D", type: "individual", token: personal })
    .returning("id")
    .executeTakeFirstOrThrow();

  // Not before the answer.
  await page.goto(`${BASE_PATH}/anfrage/${personal}/abwesenheiten`);
  await expect(page).toHaveURL(new RegExp(`/anfrage/${personal}$`));
  await page.goto(`${BASE_PATH}/anfrage/${token}/abwesenheiten?teilnehmer=${randomUUID()}`);
  await expect(page).toHaveURL(new RegExp(`/anfrage/${token}$`));

  await page.goto(`${BASE_PATH}/anfrage/${personal}`);
  await page.getByRole("checkbox", { name: FIRST }).check();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/anfrage/${personal}/abwesenheiten\\?teilnehmer=${participantId}$`),
  );

  // A day in the past is refused.
  await page.getByRole("link", { name: "Tag hinzufügen" }).click();
  await page.getByLabel("Datum").fill("2001-01-01");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Das Datum darf nicht in der Vergangenheit liegen.")).toBeVisible();

  // Someone else's Abwesenheit is not found, also when the address names its owner.
  const { id: otherId } = await db
    .insertInto("participant")
    .values({ appointment_id: id, name: "Guest E", type: "universal" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const { id: foreign } = await db
    .insertInto("absence")
    .values({ participant_id: otherId, start_day: "2099-12-01", end_day: "2099-12-01" })
    .returning("id")
    .executeTakeFirstOrThrow();
  const response = await page.goto(
    `${BASE_PATH}/anfrage/${personal}/abwesenheiten/${foreign}?teilnehmer=${otherId}`,
  );
  expect(response?.status()).toBe(404);
});
