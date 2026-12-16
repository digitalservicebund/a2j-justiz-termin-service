import { sql, type Kysely } from "kysely";

import type { GuestMessages, MessageRef, SentMessage } from "../../core/domain/delivery-failure.ts";
import { instantFromSql, instantToSql } from "../../core/domain/time/sql.ts";
import type { AppointmentStatus, Database } from "../../database/types.ts";

// What the daily job reads and claims to tell judges about invitations and reminders that failed
// (see delivery-failure.ts). judge_notified_at marks a failure as handled. The job claims the
// failures of a Terminanfrage before it mails the judge, so several runs at once tell about each
// failure at most once; if the mail does not go out, it gives the claim back for the next run.

const TABLE = { invitation: "participant_invitation", reminder: "participant_reminder" } as const;

// The Terminanfragen with a failure that was not handled yet: a message that failed, or an ERV
// message still pending that was handed over before `pendingBefore` (see invitationState).
export async function listUnhandledFailures(
  db: Kysely<Database>,
  pendingBefore: Temporal.Instant,
): Promise<string[]> {
  const cutoff = instantToSql(pendingBefore);
  const rows = await db
    .selectFrom("participant")
    .select("participant.appointment_id")
    .where((eb) =>
      eb.or(
        Object.values(TABLE).map((table) =>
          eb.exists(
            eb
              .selectFrom(table)
              .select(sql`1`.as("one"))
              .whereRef(`${table}.participant_id`, "=", "participant.id")
              .where(`${table}.judge_notified_at`, "is", null)
              .where((inner) =>
                inner.or([
                  inner(`${table}.status`, "=", "failed"),
                  inner.and([
                    inner(`${table}.status`, "=", "pending"),
                    inner(`${table}.created_at`, "<", cutoff),
                  ]),
                ]),
              ),
          ),
        ),
      ),
    )
    .distinct()
    .orderBy("participant.appointment_id")
    .execute();
  return rows.map(({ appointment_id }) => appointment_id);
}

// A Terminanfrage with the guests the judge listed and every message the app sent them.
export type FailureReport = {
  id: string;
  status: AppointmentStatus;
  aktenzeichen: string;
  // The code of the court in GDS.Gerichte. Older Terminanfragen have none.
  courtCode: string | null;
  judgeEmail: string;
  guests: GuestMessages[];
};

// Reads a Terminanfrage for deliveryFailures(). Undefined when it is gone.
export async function readFailureReport(
  db: Kysely<Database>,
  appointmentId: string,
): Promise<FailureReport | undefined> {
  const appointment = await db
    .selectFrom("appointment")
    .innerJoin("user", "user.id", "appointment.user_id")
    .select([
      "appointment.id",
      "appointment.status",
      "appointment.aktenzeichen",
      "appointment.court_code as courtCode",
      "user.email as judgeEmail",
    ])
    .where("appointment.id", "=", appointmentId)
    .executeTakeFirst();
  if (!appointment) return undefined;

  const guests = await db
    .selectFrom("participant")
    .select((eb) => [
      "participant.id",
      "participant.name",
      "participant.email",
      "participant.safe_id as safeId",
      eb
        .exists(
          eb
            .selectFrom("participant_response")
            .select(sql`1`.as("one"))
            .whereRef("participant_response.participant_id", "=", "participant.id"),
        )
        .as("answered"),
    ])
    .where("participant.appointment_id", "=", appointmentId)
    .where("participant.type", "=", "individual")
    .orderBy("participant.created_at")
    .orderBy("participant.id")
    .execute();
  if (guests.length === 0) return { ...appointment, guests: [] };

  const ids = guests.map(({ id }) => id);
  const columns = [
    "id",
    "participant_id",
    "channel",
    "status",
    "created_at",
    "judge_notified_at",
  ] as const;
  const [invitations, reminders] = await Promise.all([
    db
      .selectFrom("participant_invitation")
      .select(columns)
      .where("participant_id", "in", ids)
      .execute(),
    db
      .selectFrom("participant_reminder")
      .select(columns)
      .where("participant_id", "in", ids)
      .execute(),
  ]);
  const messages = [
    ...invitations.map((row) => toMessage("invitation", row)),
    ...reminders.map((row) => toMessage("reminder", row)),
  ];

  return {
    ...appointment,
    guests: guests.map(({ id, answered, ...guest }) => ({
      id,
      ...guest,
      answered: Boolean(answered),
      messages: messages
        .filter(({ participantId }) => participantId === id)
        .map(({ message }) => message),
    })),
  };
}

function toMessage(
  kind: SentMessage["kind"],
  row: {
    id: string;
    participant_id: string;
    channel: string;
    status: SentMessage["status"];
    created_at: Date;
    judge_notified_at: Date | string | null;
  },
): { participantId: string; message: SentMessage } {
  return {
    participantId: row.participant_id,
    message: {
      kind,
      id: row.id,
      channel: row.channel,
      status: row.status,
      at: instantFromSql(row.created_at),
      handled: row.judge_notified_at !== null,
    },
  };
}

// Marks the failures as handled, unless another run did. Returns the ones this call marked.
export async function claimFailures(
  db: Kysely<Database>,
  messages: readonly MessageRef[],
): Promise<MessageRef[]> {
  const claimed: MessageRef[] = [];
  for (const kind of ["invitation", "reminder"] as const) {
    const ids = idsOf(messages, kind);
    if (ids.length === 0) continue;
    const rows = await db
      .updateTable(TABLE[kind])
      .set({ judge_notified_at: sql`NOW()` })
      .where("id", "in", ids)
      .where("judge_notified_at", "is", null)
      .returning("id")
      .execute();
    claimed.push(...rows.map(({ id }) => ({ kind, id })));
  }
  return claimed;
}

// Gives claimed failures back, when the judge's mail did not go out, so the next run tries again.
export async function releaseFailures(
  db: Kysely<Database>,
  messages: readonly MessageRef[],
): Promise<void> {
  for (const kind of ["invitation", "reminder"] as const) {
    const ids = idsOf(messages, kind);
    if (ids.length === 0) continue;
    await db
      .updateTable(TABLE[kind])
      .set({ judge_notified_at: null })
      .where("id", "in", ids)
      .execute();
  }
}

const idsOf = (messages: readonly MessageRef[], kind: MessageRef["kind"]) =>
  messages.filter((message) => message.kind === kind).map(({ id }) => id);
