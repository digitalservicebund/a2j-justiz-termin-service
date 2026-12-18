import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";
import type { Kysely } from "kysely";

import { markFinishedSurveys } from "../app/database/migrations/0021-judge-notifications.ts";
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

const AKTENZEICHEN = "574 C 65412/26";
const ANSWER_SUBJECT = "Neue Antwort auf Ihre Terminanfrage";
const FINISHED_SUBJECT = `Alle Verfahrensbeteiligten haben ihre Verfügbarkeiten angegeben. ${AKTENZEICHEN}.`;

const FINISHED_LABEL = "E-Mail, wenn eine Terminanfrage abgeschlossen ist";
const EACH_ANSWER_LABEL = "E-Mail bei jeder Antwort einer beteiligten Person";
const OFF_HINT = "Ohne diese E-Mail sehen Sie das Ergebnis nur in der Übersicht.";

// 15:30 to 18:00 and 09:00 to 13:00 Berlin time in November are 14:30 to 17:00 and 08:00 to 12:00
// UTC.
const FIRST = "Verfügbar am 9. November 2099, 15:30 bis 18:00";
const SECOND = "Verfügbar am 13. November 2099, 09:00 bis 13:00";

// An open survey with two slots and an invited guest (personal link) per name.
async function seedSurvey(db: Kysely<Database>, userId: string, guests: string[]) {
  const { id, universal_token } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen: AKTENZEICHEN,
      court_code: "B2402",
      status: "open",
      universal_token: randomUUID(),
    })
    .returning(["id", "universal_token"])
    .executeTakeFirstOrThrow();
  await db
    .insertInto("time_slot")
    .values([
      { appointment_id: id, start_time: "2099-11-09T14:30:00Z", end_time: "2099-11-09T17:00:00Z" },
      { appointment_id: id, start_time: "2099-11-13T08:00:00Z", end_time: "2099-11-13T12:00:00Z" },
    ])
    .execute();
  const tokens = await Promise.all(guests.map((name) => invite(db, id, name)));
  return { id, universal: universal_token!, tokens };
}

// Invites one more guest with a personal link, as the judge can while the survey runs.
async function invite(db: Kysely<Database>, appointmentId: string, name: string) {
  const token = randomUUID();
  await db
    .insertInto("participant")
    .values({ appointment_id: appointmentId, name, type: "individual", token })
    .execute();
  return token;
}

// Answers the survey behind the link with the given windows. The universal link needs a name.
async function answer(page: Page, token: string, windows: string[], name?: string) {
  await page.goto(`${BASE_PATH}/anfrage/${token}`);
  if (name) await page.getByRole("textbox", { name: "Ihr Name" }).fill(name);
  for (const window of windows) await page.getByRole("checkbox", { name: window }).check();
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Terminanfrage abschließen" }).click();
  await skipAbsences(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Danke für das Angeben Ihrer Verfügbarkeiten.",
  );
}

const appointment = (db: Kysely<Database>, id: string) =>
  db
    .selectFrom("appointment")
    .select(["status", "finished_notified_at"])
    .where("id", "=", id)
    .executeTakeFirstOrThrow();

test("with the defaults the judge gets one mail, when the last invited guest answered", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, universal, tokens } = await seedSurvey(db, judge.id, ["Guest D", "Guest E"]);

  // The answer of a guest of the universal link and of the first invited guest: no mail.
  await answer(page, universal, [FIRST, SECOND], "Guest C");
  await answer(page, tokens[0]!, [FIRST, SECOND]);
  expect(await mailsWithSubject(page.request, judge.email, ANSWER_SUBJECT)).toEqual([]);
  expect(await mailsWithSubject(page.request, judge.email, FINISHED_SUBJECT)).toEqual([]);
  expect((await appointment(db, id)).finished_notified_at).toBeNull();

  // The last invited guest finishes the survey.
  await answer(page, tokens[1]!, [FIRST]);
  const mail = await readMail(page.request, judge.email, FINISHED_SUBJECT);
  expect(mail.text).toContain("Alle haben ihre Verfügbarkeiten angegeben.");
  expect(mail.text).toContain(
    "Wählen Sie jetzt einen Termin aus, um die blockierten Zeitfenster wieder freizugeben.",
  );
  const terminUrl = new URL(`${BASE_PATH}/overview/${id}`, page.url()).href;
  // Mailpit gives the text with CRLF line ends.
  expect(mail.text).toContain(`Zeitfenster überprüfen:\r\n${terminUrl}\r\n`);
  expect(mail.text).toContain("Gericht: Amtsgericht Biberach an der Riß");
  expect(mail.attachments["terminanfrage.ics"]).toContain("STATUS:TENTATIVE");
  expect(await mailsWithSubject(page.request, judge.email, ANSWER_SUBJECT)).toEqual([]);

  // The survey stays open for the judge to choose.
  const after = await appointment(db, id);
  expect(after.status).toBe("open");
  expect(after.finished_notified_at).not.toBeNull();

  // A guest invited afterwards answers too, and so does another guest of the universal link: the
  // judge was told already.
  const late = await invite(db, id, "Guest F");
  await answer(page, late, [FIRST]);
  await answer(page, universal, [FIRST], "Guest G");
  expect(await mailsWithSubject(page.request, judge.email, FINISHED_SUBJECT)).toHaveLength(1);
  expect(await mailsWithSubject(page.request, judge.email, ANSWER_SUBJECT)).toEqual([]);
});

test("with the mail for every answer the judge gets it for each answer but the last", async ({
  page,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  await notifyOnEachAnswer(db, judge.id);
  const { universal, tokens } = await seedSurvey(db, judge.id, ["Guest D", "Guest E"]);

  await answer(page, universal, [FIRST, SECOND], "Guest C");
  await expect
    .poll(async () => (await mailsWithSubject(page.request, judge.email, ANSWER_SUBJECT)).length)
    .toBe(1);
  await answer(page, tokens[0]!, [FIRST, SECOND]);
  await expect
    .poll(async () => (await mailsWithSubject(page.request, judge.email, ANSWER_SUBJECT)).length)
    .toBe(2);
  expect((await readMail(page.request, judge.email, ANSWER_SUBJECT)).text).toContain(
    "Guest D hat auf Ihre Terminanfrage geantwortet.",
  );

  // The last answer only gets the mail about the finished survey.
  await answer(page, tokens[1]!, [SECOND]);
  await readMail(page.request, judge.email, FINISHED_SUBJECT);
  expect(await mailsWithSubject(page.request, judge.email, ANSWER_SUBJECT)).toHaveLength(2);
});

test("a judge switches the finished mail off and on in the settings, and gets no old notice", async ({
  page,
  browser,
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, tokens } = await seedSurvey(db, judge.id, ["Guest D"]);
  await signIn(page, judge);

  await page.goto(`${BASE_PATH}/einstellungen`);
  const section = page
    .locator("form")
    .filter({ has: page.getByRole("checkbox", { name: FINISHED_LABEL }) });
  await expect(section.getByRole("checkbox", { name: FINISHED_LABEL })).toBeChecked();
  await expect(section.getByRole("checkbox", { name: EACH_ANSWER_LABEL })).not.toBeChecked();
  await expect(page.getByText(OFF_HINT)).toHaveCount(0);

  await section.getByRole("checkbox", { name: FINISHED_LABEL }).uncheck();
  await section.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Ihre E-Mail-Benachrichtigungen wurden gespeichert.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: FINISHED_LABEL })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: EACH_ANSWER_LABEL })).not.toBeChecked();
  await expect(page.getByText(OFF_HINT)).toBeVisible();
  // The court stays as the administration set it.
  expect(
    await db
      .selectFrom("richter")
      .innerJoin("user", "user.id", "richter.user_id")
      .select(["user.court_code", "notify_on_finished", "notify_on_each_answer"])
      .where("user_id", "=", judge.id)
      .executeTakeFirstOrThrow(),
  ).toEqual({ court_code: "B2402", notify_on_finished: false, notify_on_each_answer: false });

  // The only invited guest answers: no mail, but the survey counts as finished.
  const guest = await browser.newPage();
  await answer(guest, tokens[0]!, [FIRST]);
  await guest.close();
  expect((await appointment(db, id)).finished_notified_at).not.toBeNull();
  expect(await mailsWithSubject(page.request, judge.email, FINISHED_SUBJECT)).toEqual([]);

  // Switched on again, the next answer to that survey does not bring the old notice.
  await page.goto(`${BASE_PATH}/einstellungen`);
  await section.getByRole("checkbox", { name: FINISHED_LABEL }).check();
  await section.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Ihre E-Mail-Benachrichtigungen wurden gespeichert.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: FINISHED_LABEL })).toBeChecked();
  const late = await invite(db, id, "Guest E");
  await answer(page, late, [FIRST]);
  expect(await mailsWithSubject(page.request, judge.email, FINISHED_SUBJECT)).toEqual([]);
});

// Ends the transaction of the backfill check with what it found, so nothing stays changed.
class Rollback extends Error {
  constructor(readonly ids: string[]) {
    super("rollback");
  }
}

test("migration 0021 counts the surveys that are already finished as told", async ({
  users,
  db,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  // "cancelled" was a status until migration 0026, which opened those Terminanfragen again.
  const seed = async (status: "draft" | "open" | "cancelled", guests: string[]) => {
    const { id } = await seedSurvey(db, judge.id, guests);
    await db
      .updateTable("appointment")
      .set({ status: status as AppointmentStatus })
      .where("id", "=", id)
      .execute();
    return id;
  };
  const answered = async (appointmentId: string, name: string) => {
    const { id } = await db
      .selectFrom("participant")
      .select("id")
      .where("appointment_id", "=", appointmentId)
      .where("name", "=", name)
      .executeTakeFirstOrThrow();
    const { id: slotId } = await db
      .selectFrom("time_slot")
      .select("id")
      .where("appointment_id", "=", appointmentId)
      .executeTakeFirstOrThrow();
    await db
      .insertInto("participant_response")
      .values({ participant_id: id, slot_id: slotId, status: "yes" })
      .execute();
  };

  const cancelled = await seed("cancelled", ["Guest D"]);
  const allAnswered = await seed("open", ["Guest D", "Guest E"]);
  await answered(allAnswered, "Guest D");
  await answered(allAnswered, "Guest E");
  const oneWaiting = await seed("open", ["Guest D", "Guest E"]);
  await answered(oneWaiting, "Guest D");
  const universalOnly = await seed("open", []);
  const draft = await seed("draft", ["Guest D"]);
  await answered(draft, "Guest D");
  const ids = [cancelled, allAnswered, oneWaiting, universalOnly, draft];

  // The backfill runs in a transaction that is rolled back, so it leaves the surveys of other specs
  // as they are.
  const marked = await db
    .transaction()
    .execute(async (trx) => {
      await markFinishedSurveys(trx);
      const rows = await trx
        .selectFrom("appointment")
        .select(["id", "finished_notified_at"])
        .where("id", "in", ids)
        .execute();
      throw new Rollback(
        rows.filter((row) => row.finished_notified_at !== null).map(({ id }) => id),
      );
    })
    .catch((error: unknown) => {
      if (error instanceof Rollback) return error.ids;
      throw error;
    });

  expect(marked.sort()).toEqual([cancelled, allAnswered].sort());
});
