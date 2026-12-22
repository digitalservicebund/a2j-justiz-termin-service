import { randomUUID } from "node:crypto";

import { data, redirect } from "react-router";

import {
  findInvitee,
  type Invitee,
  listGuests,
  listInvitees,
  recordInvitation,
  settleErvInvitation,
} from "~/adapters/appointments/invitations.server";
import { requireRole } from "~/adapters/session/session";
import { courtName } from "~/core/domain/court/court";
import { invitationState } from "~/core/domain/invitation";
import { givenName } from "~/core/domain/participant";
import { formatInstant } from "~/core/domain/time/format";
import { getDb } from "~/database/database";
import { appointmentIdOf } from "~/lib/auth/appointment-guard.server";
import { sendInvitationEmail } from "~/lib/email/send-invitation-email";
import { sendErvInvitation } from "~/lib/erv/send-erv-invitation";
import { log } from "~/lib/infra/logging";
import { ervInvitationPdfPath } from "~/lib/web/paths";
import { badRequest, notFound } from "~/lib/web/responses";

import type { GuestRow } from "./guests";
import { invitationLabel, parseResendIntent, type SendChannel } from "./invitation";

// The guests of the user's own Terminanfrage as the guest list shows them.
// An ERV invitation shows whether it went out as of `now`. With `canResend`, the newest invitation
// of each channel that did not go out offers to send it again.
export async function loadGuestRows(
  userId: string,
  appointmentId: string,
  now: Temporal.Instant,
  { canResend = false }: { canResend?: boolean } = {},
): Promise<GuestRow[]> {
  const guests = await listGuests(getDb(), userId, appointmentId);
  return guests.map(({ invitations, ...guest }) => {
    // Newest first, so the first of a channel is the one that counts.
    const seen = new Set<string>();
    let failed = false;
    const rows = invitations.map(({ channel, at, status }) => {
      const state = invitationState({ status, at }, now);
      const newest = !seen.has(channel);
      seen.add(channel);
      if (newest && state === "failed") failed = true;
      const resend =
        canResend && newest && state === "failed" && channel !== "manual" ? channel : undefined;
      return {
        label: invitationLabel(channel, state),
        state,
        at: formatInstant(at),
        ...(resend && { resend }),
      };
    });
    return {
      ...guest,
      ervPdf: guest.safeId ? ervInvitationPdfPath(appointmentId, guest.id) : null,
      failed,
      invitations: rows,
    };
  });
}

type Sent = "sent" | "failed" | "gone";

// Sends one invitation and records how it went. An e-mail is recorded once it went out or failed.
// An ERV invitation is recorded as pending and handed to the Basisdienst: ERV Versand, whose reply
// settles it later (see erv-replies.ts); if it cannot be handed over, it is recorded as failed.
// "gone" means the guest cannot be invited any more, for example because the survey closed.
async function send(
  userId: string,
  appointmentId: string,
  invitee: Invitee,
  channel: SendChannel,
): Promise<Sent> {
  const db = getDb();
  const ids = { appointmentId, participantId: invitee.id, channel };
  const court = courtName(invitee.courtCode) ?? null;

  if (channel === "email") {
    if (!invitee.email) return "gone";
    const messageId = randomUUID();
    const sent = await sendInvitationEmail({
      to: invitee.email,
      messageId,
      token: invitee.token,
      actorId: userId,
      appointmentId,
      participantId: invitee.id,
      aktenzeichen: invitee.aktenzeichen,
      court,
      responseDeadline: invitee.responseDeadline,
      slots: invitee.slots,
    });
    if (!sent) log.warn(ids, "Invitation not sent");
    if (
      !(await recordInvitation(db, userId, appointmentId, invitee.id, { channel, sent, messageId }))
    ) {
      return "gone";
    }
    return sent ? "sent" : "failed";
  }

  if (!invitee.safeId) return "gone";
  // Recorded before it is handed over, so a fast reply finds it.
  const correlationId = randomUUID();
  if (
    !(await recordInvitation(db, userId, appointmentId, invitee.id, { channel, correlationId }))
  ) {
    return "gone";
  }
  // Rejects nothing: a malformed SAFE-ID or an unreachable Basisdienst return false and are logged.
  const handedOver = await sendErvInvitation({
    appointmentId,
    participantId: invitee.id,
    safeId: invitee.safeId,
    name: givenName(invitee),
    aktenzeichen: invitee.aktenzeichen,
    courtCode: invitee.courtCode,
    responseDeadline: invitee.responseDeadline,
    slots: invitee.slots,
    token: invitee.token,
    correlationId,
    now: Temporal.Now.instant(),
  });
  if (handedOver) return "sent";
  // The page says so at once (see inviteAllGuests and resendInvitation).
  await settleErvInvitation(
    db,
    correlationId,
    { status: "failed", failure: "not handed over" },
    { shown: true },
  );
  return "failed";
}

// E-mail reaches a guest with an address, the ERV one with a SAFE-ID.
const channelsOf = (invitee: Invitee): SendChannel[] => [
  ...(invitee.email ? (["email"] as const) : []),
  ...(invitee.safeId ? (["erv"] as const) : []),
];

// Invites every guest of the user's own open Terminanfrage the moment it is published: by e-mail
// to every address and through the ERV to every SAFE-ID. A guest with neither gets nothing; the
// judge passes on the link. An invitation that fails is recorded and logged, so the judge can send
// it again from the detail page. Never throws: the Terminanfrage is published either way.
export async function inviteAllGuests(userId: string, appointmentId: string): Promise<void> {
  try {
    const invitees = await listInvitees(getDb(), userId, appointmentId);
    const results = await Promise.allSettled(
      invitees.flatMap((invitee) =>
        channelsOf(invitee).map((channel) => send(userId, appointmentId, invitee, channel)),
      ),
    );
    for (const result of results) {
      if (result.status === "rejected") {
        log.error({ err: result.reason, appointmentId }, "Invitation not recorded");
      }
    }
  } catch (error) {
    log.error({ err: error, appointmentId }, "Guests not invited");
  }
}

type ResendArgs = { request: Request; params: { appointmentId?: string } };

// The action of the pages that list invitations: sends an invitation of an open Terminanfrage
// again, by e-mail or through the ERV. Afterwards the page shows again where `back` says, at the
// guest.
export async function resendInvitation(
  { request, params }: ResendArgs,
  back: (id: string, participantId: string) => string,
) {
  const user = await requireRole(request, "richter");
  const id = appointmentIdOf(params);
  const resend = parseResendIntent((await request.formData()).get("intent"));
  if (!resend) throw badRequest();

  const invitee = await findInvitee(getDb(), user.id, id, resend.participantId);
  if (!invitee) throw notFound();
  if (resend.channel === "email" ? !invitee.email : !invitee.safeId) throw badRequest();

  const sent = await send(user.id, id, invitee, resend.channel);
  if (sent === "gone") throw notFound();
  if (sent === "failed") return data({ notSent: invitee.name }, { status: 502 });
  return redirect(back(id, invitee.id));
}
