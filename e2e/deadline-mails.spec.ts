import { randomInt, randomUUID } from "node:crypto";

import type { Kysely } from "kysely";

import {
  claimDueDeadlineNotices,
  claimDueReminders,
} from "../app/adapters/appointments/deadline.server.ts";
import type { Database } from "../app/database/types.ts";
import { expect, test } from "./fixtures.ts";

// The claims of the mails about the Rückmeldedatum against the real database. The server's own
// sweep (lib/deadline/deadline-mails.ts) only looks at today and yesterday, so a day in 2098 is
// left to the test; it is random, so that runs in parallel do not claim each other's rows.
const randomDay = () =>
  `2098-${String(randomInt(1, 13)).padStart(2, "0")}-${String(randomInt(1, 29)).padStart(2, "0")}`;

async function seed(db: Kysely<Database>, userId: string, day: string) {
  const { id } = await db
    .insertInto("appointment")
    .values({
      user_id: userId,
      aktenzeichen: `574 C ${randomInt(1000)}/98`,
      status: "open",
      universal_token: randomUUID(),
      response_deadline: day,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const { id: slotId } = await db
    .insertInto("time_slot")
    .values({
      appointment_id: id,
      start_time: "2099-11-09T08:00:00Z",
      end_time: "2099-11-09T10:00:00Z",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  return { id, slotId };
}

async function addGuest(
  db: Kysely<Database>,
  appointmentId: string,
  values: { email?: string; safe_id?: string; name?: string; answeredSlot?: string },
) {
  const token = randomUUID();
  const { answeredSlot, ...person } = values;
  const { id } = await db
    .insertInto("participant")
    .values({ appointment_id: appointmentId, type: "individual", token, ...person })
    .returning("id")
    .executeTakeFirstOrThrow();
  if (answeredSlot) {
    await db
      .insertInto("participant_response")
      .values({ participant_id: id, slot_id: answeredSlot, status: "no" })
      .execute();
  }
  return { id, token };
}

test("on the deadline day, the guests with an address who have not answered are reminded once", async ({
  db,
  users,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const day = randomDay();
  const { id, slotId } = await seed(db, judge.id, day);
  const waiting = await addGuest(db, id, { email: "guest.a@example.com" });
  await addGuest(db, id, { email: "guest.b@example.com", answeredSlot: slotId });
  await addGuest(db, id, { safe_id: "DE.Example.00000000-0000-4000-8000-000000000003.0001" });

  const first = (await claimDueReminders(db, day)).filter((due) => due.appointmentId === id);
  expect(first).toEqual([
    expect.objectContaining({
      responseDeadline: day,
      guests: [{ participantId: waiting.id, email: "guest.a@example.com", token: waiting.token }],
    }),
  ]);

  const again = await claimDueReminders(db, day);
  expect(again.map((due) => due.appointmentId)).not.toContain(id);
  const row = await db
    .selectFrom("appointment")
    .select("reminder_sent_at")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  expect(row.reminder_sent_at).not.toBeNull();
});

test("no reminder goes out when everyone answered, or for a confirmed Terminanfrage", async ({
  db,
  users,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const day = randomDay();
  const answered = await seed(db, judge.id, day);
  await addGuest(db, answered.id, { email: "guest.a@example.com", answeredSlot: answered.slotId });
  const confirmed = await seed(db, judge.id, day);
  await addGuest(db, confirmed.id, { email: "guest.b@example.com" });
  await db
    .updateTable("appointment")
    .set({
      status: "confirmed",
      confirmed_slot_id: confirmed.slotId,
      confirmed_start_time: "2099-11-09T08:00:00Z",
      confirmed_end_time: "2099-11-09T10:00:00Z",
    })
    .where("id", "=", confirmed.id)
    .execute();

  const ids = (await claimDueReminders(db, day)).map((due) => due.appointmentId);
  expect(ids).not.toContain(answered.id);
  expect(ids).not.toContain(confirmed.id);
});

test("on the day after the deadline, the judge is told once, unless they turned it off", async ({
  db,
  users,
}) => {
  const judge = await users.create({ roles: ["richter"] });
  const other = await users.create({ roles: ["richter"] });
  await db
    .insertInto("richter")
    .values({ user_id: other.id, notify_on_deadline_reached: false })
    .onConflict((oc) => oc.column("user_id").doUpdateSet({ notify_on_deadline_reached: false }))
    .execute();
  const day = randomDay();
  const wanted = await seed(db, judge.id, day);
  await addGuest(db, wanted.id, { name: "Guest A" });
  const unwanted = await seed(db, other.id, day);
  await addGuest(db, unwanted.id, { name: "Guest B" });

  const first = (await claimDueDeadlineNotices(db, day)).filter(({ appointmentId }) =>
    [wanted.id, unwanted.id].includes(appointmentId),
  );
  expect(first).toEqual([
    expect.objectContaining({ appointmentId: wanted.id, judgeEmail: judge.email }),
  ]);

  const again = await claimDueDeadlineNotices(db, day);
  expect(again.map(({ appointmentId }) => appointmentId)).not.toContain(wanted.id);
});
