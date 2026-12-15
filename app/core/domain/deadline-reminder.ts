import type { InvitationStatus } from "./invitation.ts";
import { berlinDay } from "./time/time-zone.ts";

// What the daily job does around the Rückmeldedatum of an open Terminanfrage:
//
// - On the deadline day it reminds every guest who has not answered yet, on each channel their
//   invitation reached them. Only on that day: from the next day on, "noch heute" is not true any
//   more, so a reminder the job missed is not sent late.
// - From the day after, it tells the judge that the deadline was reached, if their setting asks for
//   it and a guest they listed has still not answered. A notice the job missed is sent late.

// The channels the app reminds a guest on. A guest invited outside the app is not reminded.
export type ReminderChannel = "email" | "erv";

export type GuestToRemind = {
  email: string | null;
  safeId: string | null;
  // Whether the guest gave an answer, whatever it was.
  answered: boolean;
  invitations: ReadonlyArray<{ channel: string; status: InvitationStatus; at: Temporal.Instant }>;
};

// Whether the reminders of a Terminanfrage with this deadline are due at `now`: on the deadline day
// itself, in Berlin.
export const isReminderDay = (deadline: Temporal.PlainDate, now: Temporal.Instant): boolean =>
  berlinDay(now).equals(deadline);

// The channels to remind a guest on: each channel on which an invitation reached them before the
// deadline day, for a guest who has not answered. An e-mail counts once it went out, an ERV message
// once the Basisdienst confirmed it. A guest invited only on the deadline day itself is not
// reminded: the reminder would come hours after the invitation.
export function reminderChannels(
  guest: GuestToRemind,
  deadline: Temporal.PlainDate,
): ReminderChannel[] {
  if (guest.answered) return [];
  const reachedBefore = (channel: ReminderChannel) =>
    guest.invitations.some(
      (invitation) =>
        invitation.channel === channel &&
        invitation.status === "sent" &&
        Temporal.PlainDate.compare(berlinDay(invitation.at), deadline) < 0,
    );
  return [
    ...(guest.email && reachedBefore("email") ? (["email"] as const) : []),
    ...(guest.safeId && reachedBefore("erv") ? (["erv"] as const) : []),
  ];
}

// Whether the judge gets the e-mail that the deadline was reached: if their setting asks for it,
// and while at least one guest the judge listed has not answered. Without any (everyone answered,
// or the Terminanfrage only has the universal link) there is nobody left to wait for.
export const judgeGetsDeadlineNotice = ({
  notifyOnDeadlineReached,
  waitingFor,
}: {
  notifyOnDeadlineReached: boolean;
  waitingFor: number;
}): boolean => notifyOnDeadlineReached && waitingFor > 0;
