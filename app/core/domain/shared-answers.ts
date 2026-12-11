import { contains, mergeRanges, type AnsweredSlot } from "./availability.ts";
import type { TimeRange } from "./time/time-range.ts";

// What the court sees of the answers of one Terminanfrage: per person what they shared, per
// Zeitfenster how each person answered, and where the Terminanfrage stands as a whole.

// How one person answered for one Zeitfenster:
// - "available": for the whole Zeitfenster.
// - "partial": only for parts of it; `windows` says when.
// - "unavailable": not at all.
// - "unanswered": no answer. The person has not answered yet, or the Zeitfenster was already ruled
//   out by others when they answered, so they were not asked about it.
export type SlotAnswerState = "available" | "partial" | "unavailable" | "unanswered";

export type SlotAnswerOfPerson = { state: SlotAnswerState; windows: TimeRange[] };

export function answerOf(slot: AnsweredSlot, participantId: string): SlotAnswerOfPerson {
  const response = slot.responses.find((answer) => answer.participantId === participantId);
  if (!response) return { state: "unanswered", windows: [] };
  const windows = mergeRanges(response.windows);
  if (windows.length === 0) return { state: "unavailable", windows };
  const whole = windows.some((window) => contains(window, slot));
  return { state: whole ? "available" : "partial", windows };
}

// The people who answered for at least one Zeitfenster.
export function answeredParticipants(slots: AnsweredSlot[]): Set<string> {
  return new Set(slots.flatMap(({ responses }) => responses.map((r) => r.participantId)));
}

// The people who are available in at least a part of one Zeitfenster.
function availableParticipants(slots: AnsweredSlot[]): Set<string> {
  return new Set(
    slots.flatMap(({ responses }) =>
      responses.filter((response) => response.available).map((r) => r.participantId),
    ),
  );
}

// What a person shared with the court, as the column "Geteilte Angaben" says it:
// - "noAnswer": they have not answered.
// - "nothing": they answered, but are available in no Zeitfenster and shared no Abwesenheiten.
// - "availability", "absences", "both": what they shared.
export type SharedInfo = "noAnswer" | "nothing" | "availability" | "absences" | "both";

export function sharedInfo({
  answered,
  available,
  absences,
}: Readonly<{ answered: boolean; available: boolean; absences: boolean }>): SharedInfo {
  if (!answered) return "noAnswer";
  if (available && absences) return "both";
  if (available) return "availability";
  if (absences) return "absences";
  return "nothing";
}

export const SHARED_INFO_LABEL: Record<SharedInfo, string> = {
  noAnswer: "Keine Rückmeldung",
  nothing: "Keine Angaben geteilt",
  availability: "Verfügbarkeiten",
  absences: "Abwesenheiten",
  both: "Verfügbarkeiten, Abwesenheiten",
};

// What every person of the Terminanfrage shared, by participant id. `absent` holds the people who
// shared Abwesenheiten.
export function sharedInfoByParticipant(
  slots: AnsweredSlot[],
  participantIds: string[],
  absent: ReadonlySet<string>,
): Map<string, SharedInfo> {
  const answered = answeredParticipants(slots);
  const available = availableParticipants(slots);
  return new Map(
    participantIds.map((id) => [
      id,
      sharedInfo({
        answered: answered.has(id),
        available: available.has(id),
        absences: absent.has(id),
      }),
    ]),
  );
}

// Where an open Terminanfrage stands, for the alert on top of its page:
// - "allShared": every person the judge listed has answered. Wins over the Rückmeldedatum, as
//   nobody is left to wait for.
// - "deadlineReached": the Rückmeldedatum is over.
// - "noAnswers": nobody has answered yet, not even behind the general link.
// - "waiting": some answered, others are still asked.
export type OpenProgress = "allShared" | "deadlineReached" | "noAnswers" | "waiting";

export function openProgress({
  slots,
  guestIds,
  deadlineReached,
}: Readonly<{
  slots: AnsweredSlot[];
  // The people the judge listed. People who answered behind the general link are not waited for.
  guestIds: string[];
  deadlineReached: boolean;
}>): OpenProgress {
  const answered = answeredParticipants(slots);
  if (guestIds.length > 0 && guestIds.every((id) => answered.has(id))) return "allShared";
  if (deadlineReached) return "deadlineReached";
  if (answered.size === 0) return "noAnswers";
  return "waiting";
}
