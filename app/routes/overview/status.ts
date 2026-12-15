import type { AppointmentSummary } from "~/adapters/appointments/appointments.server";
import type { A2JIconName } from "~/components/shared/a2j/A2JIcon";
import type { KernBadgeType } from "~/components/shared/kern/KernBadge";
import type { KernIconName } from "~/components/shared/kern/KernIcon";
import { formatInstant } from "~/core/domain/time/format";
import { isResponseDeadlineReached } from "~/core/domain/time/response-deadline";

// The icon at the start of a badge: one of KERN's, or one of A2J's own.
export type BadgeIcon = { set: "kern"; name: KernIconName } | { set: "a2j"; name: A2JIconName };

export type StatusBadge = { type: KernBadgeType; icon: BadgeIcon; text: string };

type StatusInput = Pick<AppointmentSummary, "status" | "confirmedSlot"> &
  Partial<Pick<AppointmentSummary, "responseDeadline" | "responses" | "allAnswered">>;

// What the overview shows for an appointment. Finer than the stored status: an open appointment
// may have all its answers or be past its Rückmeldedatum, a confirmed one may be over.
export type OverviewState =
  | "all-answered"
  | "deadline-reached"
  | "open"
  | "upcoming"
  | "draft"
  | "past";

// The order of "Sortieren: Status" and of the status filter, as in the design: what needs the judge
// first, then what waits for replies, then upcoming appointments, drafts, and those that are over.
export const overviewStateOrder: OverviewState[] = [
  "all-answered",
  "deadline-reached",
  "open",
  "upcoming",
  "draft",
  "past",
];

// The names of the states in the status filter. An open one's badge counts its answers instead.
export const overviewStateLabels: Record<OverviewState, string> = {
  "all-answered": "Alle haben ihre Verfügbarkeiten angegeben",
  "deadline-reached": "Rückmeldedatum erreicht",
  open: "Offen für Rückmeldungen",
  upcoming: "Bestätigter Termin",
  draft: "Entwurf",
  past: "Vergangener Termin",
};

export function overviewState(
  { status, confirmedSlot, responseDeadline = null, allAnswered = false }: StatusInput,
  now: Temporal.Instant = Temporal.Now.instant(),
): OverviewState {
  switch (status) {
    case "draft":
      return "draft";
    case "open":
      // Everyone answering says more than the deadline: the judge can choose now.
      if (allAnswered) return "all-answered";
      // Worked out from the date, so it shows from 00:00 on the day after the deadline.
      return responseDeadline !== null && isResponseDeadlineReached(responseDeadline, now)
        ? "deadline-reached"
        : "open";
    case "confirmed":
      // A confirmed appointment always has its slot; the fallback only guards against bad data.
      return confirmedSlot && Temporal.Instant.compare(confirmedSlot.end, now) < 0
        ? "past"
        : "upcoming";
  }
}

const responsesText = (count: number) =>
  `${count} ${count === 1 ? "Rückmeldung" : "Rückmeldungen"}`;

const kern = (name: KernIconName): BadgeIcon => ({ set: "kern", name });

export function describeStatus(
  appointment: StatusInput,
  now: Temporal.Instant = Temporal.Now.instant(),
): StatusBadge {
  const { confirmedSlot } = appointment;
  // "past" only comes with a slot; without one, "upcoming" falls back to a text without a date.
  const when = confirmedSlot ? formatInstant(confirmedSlot.start) : null;
  switch (overviewState(appointment, now)) {
    case "draft":
      return { type: "custom-grey", icon: kern("edit"), text: "Entwurf" };
    case "all-answered":
      return { type: "warning", icon: kern("warning"), text: overviewStateLabels["all-answered"] };
    case "deadline-reached":
      return { type: "warning", icon: kern("warning"), text: "Rückmeldedatum erreicht" };
    case "open":
      return { type: "info", icon: kern("info"), text: responsesText(appointment.responses ?? 0) };
    case "upcoming":
      return {
        type: "success",
        icon: kern("success"),
        text: when ?? overviewStateLabels.upcoming,
      };
    case "past":
      // Once it is over, the appointment is history and no longer worth a highlight.
      return {
        type: "custom-grey",
        icon: { set: "a2j", name: "history" },
        text: when ?? "",
      };
  }
}
