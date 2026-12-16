import { randomUUID } from "node:crypto";

import type { Kysely } from "kysely";

import { berlinDay } from "../app/core/domain/time/time-zone.ts";
import type { AppointmentStatus, Database } from "../app/database/types.ts";
import {
  BASE_PATH,
  expect,
  mailsWithSubject,
  readErvMessage,
  readMail,
  ervMessages,
  runDailyJob,
  test,
} from "./fixtures.ts";

// The daily job (scripts/daily.ts) as the CronJob runs it: the built build/server/daily.js against
// the E2E database, Mailpit and the fake ERV Versand. It handles every due Terminanfrage in the
// database, so each test only looks at the guests and judges it seeded.

const REMINDER_SUBJECT = "Teilen Sie spätestens noch heute Ihre Verfügbarkeiten.";
const noticeSubject = (aktenzeichen: string) =>
  `Das Rückmeldedatum liegt in der Vergangenheit. ${aktenzeichen}.`;

const DAY_MS = 24 * 60 * 60 * 1000;
const today = () => berlinDay(Temporal.Now.instant()).toString();
const yesterday = () => berlinDay(Temporal.Now.instant().subtract({ hours: 24 })).toString();
const twoDaysAgo = new Date(Date.now() - 2 * DAY_MS);

// Obviously fake contacts, new per test, so each test finds its own mails and ERV messages.
const newEmail = (who: string) => `${who}.${randomUUID()}@example.com`;
const newSafeId = () => `DE.Example.${randomUUID()}.0001`;

async function seedAppointment(
  db: Kysely<Database>,
  userId: string,
  { status = "open", responseDeadline }: { status?: AppointmentStatus; responseDeadline: string },
) {
  const aktenzeichen = `574 C ${Math.floor(Math.random() * 90_000) + 10_000}/26`;
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen,
      status: status === "confirmed" ? "open" : status,
      universal_token: randomUUID(),
      court_code: "B2402",
      response_deadline: responseDeadline,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const [slot] = await db
    .insertInto("time_slot")
    .values([
      { appointment_id: id, start_time: "2099-11-09T14:30:00Z", end_time: "2099-11-09T17:00:00Z" },
      { appointment_id: id, start_time: "2099-11-13T08:00:00Z", end_time: "2099-11-13T12:00:00Z" },
    ])
    .returning("id")
    .execute();
  if (status === "confirmed") {
    await db
      .updateTable("appointment")
      .set({
        status,
        confirmed_slot_id: slot!.id,
        confirmed_start_time: "2099-11-09T14:30:00Z",
        confirmed_end_time: "2099-11-09T17:00:00Z",
      })
      .where("id", "=", id)
      .execute();
  }
  return { id, aktenzeichen, slotId: slot!.id };
}

// A guest the judge listed, invited on the given channels at `invitedAt`.
async function seedGuest(
  db: Kysely<Database>,
  appointmentId: string,
  {
    name,
    email = null,
    safeId = null,
    invitedAt = twoDaysAgo,
  }: { name: string; email?: string | null; safeId?: string | null; invitedAt?: Date },
) {
  const token = randomUUID();
  const { id } = await db
    .insertInto("participant")
    .values({
      appointment_id: appointmentId,
      name,
      email,
      safe_id: safeId,
      type: "individual",
      token,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const channels = [...(email ? ["email" as const] : []), ...(safeId ? ["erv" as const] : [])];
  for (const channel of channels) {
    await db
      .insertInto("participant_invitation")
      .values({ participant_id: id, channel, status: "sent", created_at: invitedAt })
      .execute();
  }
  return { id, token };
}

test("on the deadline day each guest who has not answered is reminded on every channel they were invited on, once", async ({
  users,
  db,
  request,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const { id, aktenzeichen, slotId } = await seedAppointment(db, judge.id, {
    responseDeadline: today(),
  });
  const byEmail = newEmail("guest.a");
  const bySafeId = newSafeId();
  const both = { email: newEmail("guest.b"), safeId: newSafeId() };
  const answered = newEmail("guest.c");
  const invitedToday = newEmail("guest.d");
  const guestA = await seedGuest(db, id, { name: "Guest A", email: byEmail });
  const guestB = await seedGuest(db, id, { name: "Guest B", safeId: bySafeId });
  await seedGuest(db, id, { name: "Guest C", ...both });
  const guestD = await seedGuest(db, id, { name: "Guest D", email: answered });
  await db
    .insertInto("participant_response")
    .values({ participant_id: guestD.id, slot_id: slotId, status: "no" })
    .execute();
  await seedGuest(db, id, { name: "Guest E", email: invitedToday, invitedAt: new Date() });

  const run = runDailyJob();
  expect(run.status, run.output).toBe(0);

  // By e-mail, with the guest's personal link.
  const mail = await readMail(request, byEmail, REMINDER_SUBJECT);
  expect(mail.text).toContain(`${BASE_PATH}/anfrage/${guestA.token}`);
  expect(mail.text).toContain(`Aktenzeichen: ${aktenzeichen}`);
  expect(mail.text).toContain("Amtsgericht Biberach an der Riß darauf Rücksicht nehmen kann.");

  // Through the ERV, with the reminder PDF; the server settles it with the reply.
  const message = await readErvMessage(request, bySafeId);
  expect(message.xjustizMessage).toContain(
    `<tns:kurzrubrum>Erinnerung: Terminanfrage zum Aktenzeichen ${aktenzeichen}</tns:kurzrubrum>`,
  );
  expect(Object.keys(message.attachments)).toEqual(["Nachrichtentext.pdf"]);
  await expect
    .poll(
      async () =>
        (
          await db
            .selectFrom("participant_reminder")
            .select("status")
            .where("participant_id", "=", guestB.id)
            .executeTakeFirst()
        )?.status,
    )
    .toBe("sent");

  // A guest invited both ways is reminded both ways.
  await readMail(request, both.email, REMINDER_SUBJECT);
  await expect.poll(async () => (await ervMessages(request, both.safeId)).length).toBe(1);

  // No reminder after an answer, or for an invitation sent on the deadline day itself.
  expect(await mailsWithSubject(request, answered, REMINDER_SUBJECT)).toEqual([]);
  expect(await mailsWithSubject(request, invitedToday, REMINDER_SUBJECT)).toEqual([]);

  // Running the job again sends nothing twice.
  const again = runDailyJob();
  expect(again.status, again.output).toBe(0);
  expect(await mailsWithSubject(request, byEmail, REMINDER_SUBJECT)).toHaveLength(1);
  expect(await ervMessages(request, bySafeId)).toHaveLength(1);
});

test("the day after the deadline the judge is told once, while a listed guest has not answered and unless the Terminanfrage is over or the judge switched it off", async ({
  users,
  db,
  request,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const open = await seedAppointment(db, judge.id, { responseDeadline: yesterday() });
  await seedGuest(db, open.id, { name: "Guest A", email: newEmail("guest.a") });
  // Every listed guest answered: nobody is left to wait for. The Terminanfrage was never marked
  // finished, as if the judge had removed the last guest who had not answered.
  const allAnswered = await seedAppointment(db, judge.id, { responseDeadline: yesterday() });
  const answered = await seedGuest(db, allAnswered.id, {
    name: "Guest B",
    email: newEmail("guest.b"),
  });
  await db
    .insertInto("participant_response")
    .values({ participant_id: answered.id, slot_id: allAnswered.slotId, status: "no" })
    .execute();
  const confirmed = await seedAppointment(db, judge.id, {
    status: "confirmed",
    responseDeadline: yesterday(),
  });
  const notYet = await seedAppointment(db, judge.id, { responseDeadline: today() });

  const run = runDailyJob();
  expect(run.status, run.output).toBe(0);

  const mail = await readMail(request, judge.email, noticeSubject(open.aktenzeichen));
  expect(mail.text).toContain(`${BASE_PATH}/overview/${open.id}/select`);
  expect(mail.text).toContain("Es ist unwahrscheinlich, dass Verfahrensbeteiligte");
  expect(Object.keys(mail.attachments)).not.toContain("terminanfrage.ics");
  expect(
    await mailsWithSubject(request, judge.email, noticeSubject(confirmed.aktenzeichen)),
  ).toEqual([]);
  expect(
    await mailsWithSubject(request, judge.email, noticeSubject(allAnswered.aktenzeichen)),
  ).toEqual([]);
  expect(await mailsWithSubject(request, judge.email, noticeSubject(notYet.aktenzeichen))).toEqual(
    [],
  );

  const again = runDailyJob();
  expect(again.status, again.output).toBe(0);
  expect(
    await mailsWithSubject(request, judge.email, noticeSubject(open.aktenzeichen)),
  ).toHaveLength(1);

  // With the setting off, the notice is handled without a mail.
  const quiet = await users.create({ roles: ["richter"] });
  await db
    .insertInto("richter")
    .values({ user_id: quiet.id, notify_on_deadline_reached: false })
    .onConflict((oc) => oc.column("user_id").doUpdateSet({ notify_on_deadline_reached: false }))
    .execute();
  const off = await seedAppointment(db, quiet.id, { responseDeadline: yesterday() });
  await seedGuest(db, off.id, { name: "Guest C", email: newEmail("guest.c") });
  const third = runDailyJob();
  expect(third.status, third.output).toBe(0);
  const handled = await db
    .selectFrom("appointment")
    .select("deadline_notified_at")
    .where("id", "=", off.id)
    .executeTakeFirstOrThrow();
  expect(handled.deadline_notified_at).not.toBeNull();
  expect(await mailsWithSubject(request, quiet.email, noticeSubject(off.aktenzeichen))).toEqual([]);
});

const deliveryNoticeSubject = (aktenzeichen: string) =>
  `Eine Nachricht an Verfahrensbeteiligte wurde nicht zugestellt. ${aktenzeichen}.`;

test("the judge is told once about a reminder that did not reach a guest, but not about a closed Terminanfrage", async ({
  users,
  db,
  request,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  // The deadline was yesterday: the guest was reminded through the ERV, which refused it.
  const open = await seedAppointment(db, judge.id, { responseDeadline: yesterday() });
  const guest = await seedGuest(db, open.id, { name: "Guest A", safeId: newSafeId() });
  await db
    .insertInto("participant_reminder")
    .values({
      participant_id: guest.id,
      channel: "erv",
      status: "failed",
      failure: "https://schemas.service.justiz.de/basisdienst/erv/problems/receiver-unknown",
      created_at: new Date(Date.now() - DAY_MS),
    })
    .execute();
  // A Termin was chosen: nobody waits for the guest whose invitation failed.
  const confirmed = await seedAppointment(db, judge.id, {
    status: "confirmed",
    responseDeadline: yesterday(),
  });
  const closedGuest = await seedGuest(db, confirmed.id, { name: "Guest B" });
  const failed = await db
    .insertInto("participant_invitation")
    .values({
      participant_id: closedGuest.id,
      channel: "email",
      status: "failed",
      failure: "bounced",
    })
    .returning("id")
    .executeTakeFirstOrThrow();

  const run = runDailyJob();
  expect(run.status, run.output).toBe(0);

  const mail = await readMail(request, judge.email, deliveryNoticeSubject(open.aktenzeichen));
  expect(mail.text).toContain("- Guest A: Erinnerung über das ERV");
  expect(mail.text).toContain(`${BASE_PATH}/overview/${open.id}`);
  expect(
    await mailsWithSubject(request, judge.email, deliveryNoticeSubject(confirmed.aktenzeichen)),
  ).toEqual([]);
  const handled = await db
    .selectFrom("participant_invitation")
    .select("judge_notified_at")
    .where("id", "=", failed.id)
    .executeTakeFirstOrThrow();
  expect(handled.judge_notified_at).not.toBeNull();

  const again = runDailyJob();
  expect(again.status, again.output).toBe(0);
  expect(
    await mailsWithSubject(request, judge.email, deliveryNoticeSubject(open.aktenzeichen)),
  ).toHaveLength(1);
});
