import type { TimeWindowRow } from "~/components/shared/TimeWindowTable";
import type { AnsweredSlot, Slot } from "~/core/domain/availability";
import {
  answerOf,
  SHARED_INFO_LABEL,
  sharedInfoByParticipant,
  type SlotAnswerOfPerson,
} from "~/core/domain/shared-answers";
import { formatDayWithWeekday, formatTime } from "~/core/domain/time/format";
import type { TimeRange } from "~/core/domain/time/time-range";
import { personAnswersPath, slotAnswersPath } from "~/lib/web/paths";

import type { GuestRow } from "./guests";
import type { SendChannel } from "./invitation";

// The people of a published Terminanfrage and their answers, worded for the court's pages.

// A person as the court's tables show them: the guests the judge listed, then everyone who answered
// behind the general link, who only gave a name.
export type Person = {
  id: string;
  email: string | null;
  safeId: string | null;
  name: string | null;
  viaGeneralLink: boolean;
};

// "Verfügbar", "Verfügbar von 10:00 bis 12:00" for a narrowed answer, "Nicht verfügbar", or
// "Keine Rückmeldung" without an answer for the Zeitfenster.
export function answerLabel({ state, windows }: SlotAnswerOfPerson): string {
  switch (state) {
    case "available":
      return "Verfügbar";
    case "partial":
      return `Verfügbar ${windows
        .map((window) => `von ${formatTime(window.start)} bis ${formatTime(window.end)}`)
        .join(" und ")}`;
    case "unavailable":
      return "Nicht verfügbar";
    case "unanswered":
      return "Keine Rückmeldung";
  }
}

// The guests, then the people who answered behind the general link, in the order of their answers.
export function peopleOf(
  guests: Array<Pick<GuestRow, "id" | "email" | "safeId" | "name">>,
  slots: AnsweredSlot[],
): Person[] {
  const listed = new Set(guests.map(({ id }) => id));
  const viaLink = new Map<string, Person>();
  for (const { responses } of slots) {
    for (const { participantId, name } of responses) {
      if (listed.has(participantId) || viaLink.has(participantId)) continue;
      viaLink.set(participantId, {
        id: participantId,
        email: null,
        safeId: null,
        name,
        viaGeneralLink: true,
      });
    }
  }
  return [
    ...guests.map(({ id, email, safeId, name }) => ({
      id,
      email,
      safeId,
      name,
      viaGeneralLink: false,
    })),
    ...viaLink.values(),
  ];
}

// A row of the table "Verfahrensbeteiligte" on the page of the Terminanfrage.
export type PersonRow = Person & {
  // "Verfügbarkeiten, Abwesenheiten" and so on.
  shared: string;
  // The page with what the person shared.
  href: string;
  // How the invitation stands, where it needs the judge: none was sent, or the newest of a channel
  // did not go out. Null for everything else, and for people behind the general link.
  invitation: "none" | "failed" | null;
  // The channels whose failed invitation can be sent again.
  resend: SendChannel[];
};

export function personRows(
  appointmentId: string,
  guests: GuestRow[],
  slots: AnsweredSlot[],
  absent: ReadonlySet<string>,
): PersonRow[] {
  const people = peopleOf(guests, slots);
  const shared = sharedInfoByParticipant(
    slots,
    people.map(({ id }) => id),
    absent,
  );
  const byId = new Map(guests.map((guest) => [guest.id, guest]));
  return people.map((person) => {
    const guest = byId.get(person.id);
    return {
      ...person,
      shared: SHARED_INFO_LABEL[shared.get(person.id) ?? "noAnswer"],
      href: personAnswersPath(appointmentId, person.id),
      invitation: !guest
        ? null
        : guest.invitations.length === 0
          ? "none"
          : guest.failed
            ? "failed"
            : null,
      resend: guest?.invitations.flatMap(({ resend }) => (resend ? [resend] : [])) ?? [],
    };
  });
}

// "Donnerstag, 14. Januar 2027" and "10:00 bis 14:00", as the tables of Zeitfenster show them.
export function describeWindow(range: TimeRange): { date: string; time: string } {
  return {
    date: formatDayWithWeekday(range.start),
    time: `${formatTime(range.start)} bis ${formatTime(range.end)}`,
  };
}

// The Zeitfenster of the Terminanfrage by start, each linking to how everyone answered for it.
export function slotRows(appointmentId: string, slots: Slot[]): TimeWindowRow[] {
  return [...slots]
    .sort((a, b) => Temporal.Instant.compare(a.start, b.start))
    .map((slot) => ({
      key: slot.id,
      ...describeWindow(slot),
      href: slotAnswersPath(appointmentId, slot.id),
    }));
}

// What one person answered for each Zeitfenster, in the order of the slots.
export type SlotAnswerRow = { id: string; date: string; time: string; status: string };

export function slotAnswerRows(slots: AnsweredSlot[], participantId: string): SlotAnswerRow[] {
  return [...slots]
    .sort((a, b) => Temporal.Instant.compare(a.start, b.start))
    .map((slot) => ({
      id: slot.id,
      ...describeWindow(slot),
      status: answerLabel(answerOf(slot, participantId)),
    }));
}

// How everyone answered for one Zeitfenster.
export type PersonAnswerRow = Person & { status: string };

export function personAnswers(slot: AnsweredSlot, people: Person[]): PersonAnswerRow[] {
  return people.map((person) => ({ ...person, status: answerLabel(answerOf(slot, person.id)) }));
}
