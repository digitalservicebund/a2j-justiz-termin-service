import { invitationState, type InvitationStatus } from "./invitation.ts";

// Which failed invitations and reminders the judge is told about. The judge sees a failure on the
// person page, but does not look there unless something makes them: an e-mail can bounce days
// later, and the ERV replies after the page was shown, or not at all. So the daily job tells the
// judge, once, about every failure nobody showed them yet, as long as it still matters.

// An invitation or a reminder the app sent to a guest.
export type SentMessage = {
  kind: "invitation" | "reminder";
  id: string;
  channel: string;
  status: InvitationStatus;
  at: Temporal.Instant;
  // Whether its failure was handled before: the judge was told, or saw it while sending.
  handled: boolean;
};

export type GuestMessages = {
  id: string;
  name: string | null;
  email: string | null;
  safeId: string | null;
  // Whether the guest gave an answer, whatever it was.
  answered: boolean;
  messages: readonly SentMessage[];
};

// A message the judge is told did not reach a guest.
export type UndeliveredMessage = {
  // The guest's id, and the guest named by name, else by the contact of the channel: address or
  // SAFE-ID.
  guestId: string;
  guest: string;
  kind: SentMessage["kind"];
  channel: "email" | "erv";
};

export type MessageRef = Pick<SentMessage, "kind" | "id">;

// What to tell the judge about the failures of one Terminanfrage at `now`, and which failures that
// handles. A failure is new when it was not handled before and it failed: it was refused, it
// bounced, or the ERV did not reply in time (see invitationState).
//
// The judge is told when the newest message on a channel to a guest is a new failure. Every other
// new failure is handled without a word:
// - The Terminanfrage is no longer open: a Termin was chosen, nobody is waiting for the guest.
// - The guest answered: the message did its job, or did not need to.
// - A newer message on the same channel went out or is on its way, for example because the judge
//   sent the invitation again.
export function deliveryFailures(
  guests: readonly GuestMessages[],
  open: boolean,
  now: Temporal.Instant,
): { tell: Array<UndeliveredMessage & { message: MessageRef }>; handled: MessageRef[] } {
  const tell: Array<UndeliveredMessage & { message: MessageRef }> = [];
  const handled: MessageRef[] = [];
  for (const guest of guests) {
    const isNew = (message: SentMessage) =>
      !message.handled && invitationState(message, now) === "failed";
    handled.push(...guest.messages.filter(isNew).map(ref));
    if (!open || guest.answered) continue;
    for (const channel of ["email", "erv"] as const) {
      const newest = newestOf(guest.messages.filter((message) => message.channel === channel));
      if (newest && isNew(newest)) {
        tell.push({
          guestId: guest.id,
          guest: nameOf(guest, channel),
          kind: newest.kind,
          channel,
          message: ref(newest),
        });
      }
    }
  }
  return { tell, handled };
}

const ref = ({ kind, id }: SentMessage): MessageRef => ({ kind, id });

const newestOf = (messages: readonly SentMessage[]) =>
  messages.reduce<SentMessage | undefined>(
    (newest, message) =>
      !newest || Temporal.Instant.compare(message.at, newest.at) > 0 ? message : newest,
    undefined,
  );

// The contact of the channel says which address or SAFE-ID to check. The other one only stands in
// for data that cannot occur: a message on a channel the guest has no contact for.
const nameOf = ({ name, email, safeId }: GuestMessages, channel: "email" | "erv") =>
  name ?? (channel === "email" ? (email ?? safeId) : (safeId ?? email)) ?? "";
