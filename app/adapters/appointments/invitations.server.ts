import { sql, type Kysely } from "kysely";

import type { Slot } from "../../core/domain/availability.ts";
import type { ErvSettlement, InvitationStatus } from "../../core/domain/invitation.ts";
import { dayFromSql, instantFromSql } from "../../core/domain/time/sql.ts";
import { rowToRange } from "../../core/domain/time/time-range.ts";
import type { Database, InvitationChannel } from "../../database/types.ts";
import { logAudit } from "../../lib/infra/logging.ts";
import { participantName } from "./participants.server.ts";

// An invitation a guest got: how, when, and whether it went out.
export type Invitation = {
  channel: InvitationChannel;
  at: Temporal.Instant;
  status: InvitationStatus;
};

// A person the judge listed for the Terminanfrage. Only they have a personal link to invite them
// with; guests who answered through the universal link came by themselves.
export type Guest = {
  id: string;
  email: string | null;
  safeId: string | null;
  name: string | null;
  // Every invitation, newest first. Empty for a guest who was not invited yet.
  invitations: Invitation[];
};

// Everything an invitation needs about the guest and the Terminanfrage.
export type Invitee = {
  id: string;
  name: string;
  email: string | null;
  safeId: string | null;
  token: string;
  aktenzeichen: string;
  // The code of the court in GDS.Gerichte. Older Terminanfragen have none.
  courtCode: string | null;
  // The Rückmeldedatum, a Berlin day. Older Terminanfragen have none.
  responseDeadline: Temporal.PlainDate | null;
  slots: Slot[];
};

// The people of the user's own appointment that the judge listed, in the order they were added,
// with their invitations. Empty for an appointment that is not the user's.
export async function listGuests(
  db: Kysely<Database>,
  userId: string,
  appointmentId: string,
): Promise<Guest[]> {
  const guests = await db
    .selectFrom("participant")
    .innerJoin("appointment", "appointment.id", "participant.appointment_id")
    .select([
      "participant.id",
      "participant.email",
      "participant.safe_id as safeId",
      "participant.name",
    ])
    .where("appointment.id", "=", appointmentId)
    .where("appointment.user_id", "=", userId)
    .where("participant.type", "=", "individual")
    .where("participant.token", "is not", null)
    .orderBy("participant.created_at")
    .orderBy("participant.id")
    .execute();
  if (guests.length === 0) return [];

  const invitations = await db
    .selectFrom("participant_invitation")
    .select(["participant_id", "channel", "created_at", "status"])
    .where(
      "participant_id",
      "in",
      guests.map(({ id }) => id),
    )
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .execute();

  return guests.map((guest) => ({
    ...guest,
    invitations: invitations
      .filter(({ participant_id }) => participant_id === guest.id)
      .map(({ channel, created_at, status }) => ({
        channel,
        at: instantFromSql(created_at),
        status,
      })),
  }));
}

// The guests of the user's own open appointment, who can be invited, in the order they were added.
// Empty for an appointment that is not open or not the user's.
export function listInvitees(
  db: Kysely<Database>,
  userId: string,
  appointmentId: string,
): Promise<Invitee[]> {
  return invitees(db, userId, appointmentId);
}

// A guest of the user's own open appointment, who can be invited. Returns undefined otherwise.
export async function findInvitee(
  db: Kysely<Database>,
  userId: string,
  appointmentId: string,
  participantId: string,
): Promise<Invitee | undefined> {
  const [invitee] = await invitees(db, userId, appointmentId, participantId);
  return invitee;
}

async function invitees(
  db: Kysely<Database>,
  userId: string,
  appointmentId: string,
  participantId?: string,
): Promise<Invitee[]> {
  let query = db
    .selectFrom("participant")
    .innerJoin("appointment", "appointment.id", "participant.appointment_id")
    .select([
      "participant.id",
      participantName,
      "participant.email",
      "participant.safe_id as safeId",
      "participant.token",
      "appointment.aktenzeichen",
      "appointment.court_code as courtCode",
      "appointment.response_deadline as responseDeadline",
    ])
    .where("appointment.id", "=", appointmentId)
    .where("appointment.user_id", "=", userId)
    .where("appointment.status", "=", "open")
    .where("participant.type", "=", "individual")
    .orderBy("participant.created_at")
    .orderBy("participant.id");
  if (participantId !== undefined) query = query.where("participant.id", "=", participantId);
  const rows = await query.execute();
  if (rows.length === 0) return [];

  const slots = await db
    .selectFrom("time_slot")
    .select(["id", "start_time", "end_time"])
    .where("appointment_id", "=", appointmentId)
    .orderBy("start_time")
    .execute();
  const ranges = slots.map((slot) => ({ id: slot.id, ...rowToRange(slot) }));

  // Only guests with a personal link can be invited.
  return rows.flatMap(({ token, responseDeadline, ...row }) =>
    token ? [{ ...row, token, responseDeadline: dayFromSql(responseDeadline), slots: ranges }] : [],
  );
}

// Records an invitation to a guest of the user's own open appointment. An ERV invitation is
// pending until the reply with its correlation ID settles it (see settleErvInvitation); an e-mail
// is recorded once it went out or failed, with the id of its Message-ID, which a later bounce
// quotes (see markEmailBounced). An e-mail that failed is shown to the judge who sent it, so the
// daily job does not tell them again (see delivery-failure.ts). Returns false when there is no
// such guest.
export async function recordInvitation(
  db: Kysely<Database>,
  userId: string,
  appointmentId: string,
  participantId: string,
  invitation:
    | { channel: "email"; sent: boolean; messageId: string }
    | { channel: "erv"; correlationId: string },
): Promise<boolean> {
  const { channel } = invitation;
  const correlationId =
    invitation.channel === "erv" ? invitation.correlationId : invitation.messageId;
  const status: InvitationStatus =
    invitation.channel === "erv" ? "pending" : sentOrFailed(invitation.sent);
  // Why it failed. An ERV invitation gets its reason when it is settled.
  const failure = status === "failed" ? "not sent" : null;
  const recorded = await db
    .insertInto("participant_invitation")
    .columns([
      "participant_id",
      "channel",
      "status",
      "correlation_id",
      "failure",
      "judge_notified_at",
    ])
    .expression((eb) =>
      eb
        .selectFrom("participant")
        .innerJoin("appointment", "appointment.id", "participant.appointment_id")
        .select([
          "participant.id",
          eb.val(channel).as("channel"),
          eb.val(status).as("status"),
          eb.val(correlationId).as("correlation_id"),
          eb.val(failure).as("failure"),
          (status === "failed" ? sql<Date | null>`NOW()` : sql<Date | null>`NULL`).as(
            "judge_notified_at",
          ),
        ])
        .where("participant.id", "=", participantId)
        .where("appointment.id", "=", appointmentId)
        .where("appointment.user_id", "=", userId)
        .where("appointment.status", "=", "open")
        .where("participant.type", "=", "individual"),
    )
    .returning("id")
    .executeTakeFirst();
  if (recorded) {
    logAudit("participant.invited", {
      actorId: userId,
      appointmentId,
      participantId,
      channel,
      status,
    });
  }
  return Boolean(recorded);
}

const sentOrFailed = (sent: boolean): InvitationStatus => (sent ? "sent" : "failed");

// Settles the pending ERV invitation with this correlation ID with the reply of the Basisdienst.
// `shown` says that the judge who sent it sees the outcome right away, as when it could not be
// handed over, so the daily job does not tell them about a failure again. Returns false when there
// is none, for example because it was settled before.
export async function settleErvInvitation(
  db: Kysely<Database>,
  correlationId: string,
  settlement: ErvSettlement,
  { shown = false }: { shown?: boolean } = {},
): Promise<boolean> {
  const settled = await db
    .updateTable("participant_invitation")
    .set({
      status: settlement.status,
      failure: settlement.status === "failed" ? settlement.failure : null,
      ...(shown ? { judge_notified_at: sql<Date>`NOW()` } : {}),
    })
    .where("correlation_id", "=", correlationId)
    .where("channel", "=", "erv")
    .where("status", "=", "pending")
    .returning("id")
    .executeTakeFirst();
  return Boolean(settled);
}
