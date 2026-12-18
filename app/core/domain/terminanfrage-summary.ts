import type { AbsenceDays } from "./absence.ts";
import type { AnsweredSlot } from "./availability.ts";
import { invitationState, type InvitationStatus } from "./invitation.ts";
import { formatTime } from "./time/format.ts";
import type { TimeRange } from "./time/time-range.ts";

// The Zusammenfassung of a Terminanfrage: an Aktenvermerk the judge files with the case. It says
// how the Termin was found: who was asked and how, whether the messages arrived, what everyone
// answered, and what was decided. It is worked out from what the app stores, at the moment it is
// downloaded; the app keeps no separate history.

// The ERV problem types the Basisdienst: ERV Versand names (see erv-versand-messages.ts), and the
// failures the app records itself. Anything else is an ERV problem without a known name.
const RECEIVER_UNKNOWN =
  "https://schemas.service.justiz.de/basisdienst/erv/problems/receiver-unknown";
const PAYLOAD_INVALID =
  "https://schemas.service.justiz.de/basisdienst/erv/problems/payload-invalid";

// How a message went: mailed by the app, sent through the ERV, or recorded by the judge as sent
// outside the app. The same values as the invitation's channel in the database.
export type MessageChannel = "email" | "erv" | "manual";

// An invitation or a reminder the app sent, or an invitation the judge recorded as sent outside it.
export type SummaryMessage = {
  kind: "invitation" | "reminder";
  channel: MessageChannel;
  at: Temporal.Instant;
  status: InvitationStatus;
  // Why it was not delivered, as stored: "bounced", "not sent" or an ERV problem type.
  failure: string | null;
};

export type SummaryGuest = {
  id: string;
  // What the judge entered, or what a guest of the general link typed. Each guest has one of them.
  name: string | null;
  email: string | null;
  safeId: string | null;
  // Answered through the general link instead of being listed by the judge.
  viaGeneralLink: boolean;
  // When the guest answered. A guest answers once.
  answeredAt: Temporal.Instant | null;
  // Oldest first.
  messages: SummaryMessage[];
  // The Abwesenheiten the guest shares now, by start.
  absences: AbsenceDays[];
};

export type TerminanfrageSummary = {
  aktenzeichen: string;
  // The court's name. Older Terminanfragen have none.
  court: string | null;
  judge: string;
  createdAt: Temporal.Instant;
  status: "open" | "confirmed";
  // A Berlin day. Older Terminanfragen have none.
  responseDeadline: Temporal.PlainDate | null;
  minDurationMinutes: number | null;
  // The chosen window, once the Termin is confirmed.
  confirmed: TimeRange | null;
  // By start, with every answer.
  slots: AnsweredSlot[];
  // The guests the judge listed in the order they were added, then those of the general link.
  guests: SummaryGuest[];
};

// The name a guest is listed under: the name, else the e-mail address, else the SAFE-ID.
export const guestLabel = ({ name, email, safeId }: SummaryGuest): string =>
  name ?? email ?? safeId ?? "";

export const CHANNEL_LABEL: Record<MessageChannel, string> = {
  email: "per E-Mail",
  erv: "über das ERV",
  manual: "außerhalb der Anwendung",
};

const KIND_LABEL: Record<SummaryMessage["kind"], string> = {
  invitation: "Einladung",
  reminder: "Erinnerung",
};

// Why a message did not arrive, in words.
export function failureText(failure: string | null): string {
  if (failure === null) return "keine Antwort des ERV";
  if (failure === "bounced") return "als unzustellbar zurückgekommen";
  if (failure === "not sent") return "konnte nicht versendet werden";
  if (failure.startsWith(RECEIVER_UNKNOWN)) return "SAFE-ID im ERV unbekannt";
  if (failure.startsWith(PAYLOAD_INVALID)) return "vom ERV als ungültig abgelehnt";
  return "vom ERV abgelehnt";
}

// What became of a message as of `now`. An ERV message without a reply in time counts as not
// delivered, as everywhere in the app (see invitationState).
export function messageResult(message: SummaryMessage, now: Temporal.Instant): string {
  if (message.channel === "manual") return "von der Richterin oder dem Richter vermerkt";
  switch (invitationState(message, now)) {
    case "sent":
      return "versendet";
    case "pending":
      return "Antwort des ERV ausstehend";
    case "failed":
      return `nicht zugestellt: ${failureText(message.failure)}`;
  }
}

// "Einladung über das ERV"
export const messageTitle = ({ kind, channel }: SummaryMessage) =>
  `${KIND_LABEL[kind]} ${CHANNEL_LABEL[channel]}`;

const windowText = ({ start, end }: TimeRange) => `${formatTime(start)} bis ${formatTime(end)} Uhr`;

// What the guest answered for the slot: "Ja", "Ja, nur 09:00 bis 11:00 Uhr", "Nein". A guest who
// answered has no answer for a slot that was already ruled out then, and one who did not answer
// has none at all.
export function answerText(slot: AnsweredSlot, guest: SummaryGuest): string {
  const response = slot.responses.find(({ participantId }) => participantId === guest.id);
  if (!response)
    return guest.answeredAt ? "keine Angabe (beim Antworten ausgeschlossen)" : "keine Rückmeldung";
  if (!response.available) return "Nein";
  const whole = response.windows.some(
    ({ start, end }) =>
      Temporal.Instant.compare(start, slot.start) <= 0 &&
      Temporal.Instant.compare(end, slot.end) >= 0,
  );
  return whole ? "Ja" : `Ja, nur ${response.windows.map(windowText).join(" und ")}`;
}

// The confirmed window, if it lies in the slot.
export function confirmedIn(slot: TimeRange, confirmed: TimeRange | null): TimeRange | null {
  if (!confirmed) return null;
  const inside =
    Temporal.Instant.compare(confirmed.start, slot.start) >= 0 &&
    Temporal.Instant.compare(confirmed.end, slot.end) <= 0;
  return inside ? confirmed : null;
}

// Whether every guest the judge listed answered. Guests of the general link are not waited for.
export const allListedAnswered = (guests: readonly SummaryGuest[]) =>
  guests.some((guest) => !guest.viaGeneralLink) &&
  guests.every((guest) => guest.viaGeneralLink || guest.answeredAt !== null);
