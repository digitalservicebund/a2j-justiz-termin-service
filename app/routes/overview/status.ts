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
  Partial<Pick<AppointmentSummary, "responseDeadline">>;

// What the overview shows for an appointment. Finer than the stored status: an open appointment
// may be past its Rückmeldedatum, a confirmed one may be over.
export type OverviewState =
  | "draft"
  | "open"
  | "deadline-reached"
  | "cancelled"
  | "upcoming"
  | "past";

// The order of "Sortieren: Status", as in the design: what needs the judge first (warnings), then
// what waits for replies, then upcoming appointments, drafts, and appointments that are over.
export const overviewStateOrder: OverviewState[] = [
  "cancelled",
  "deadline-reached",
  "open",
  "upcoming",
  "draft",
  "past",
];

export function overviewState(
  { status, confirmedSlot, responseDeadline = null }: StatusInput,
  now: Date = new Date(),
): OverviewState {
  switch (status) {
    case "draft":
    case "cancelled":
      return status;
    case "open":
      // Worked out from the date, so it shows from 00:00 on the day after the deadline.
      return responseDeadline !== null && isResponseDeadlineReached(responseDeadline, now)
        ? "deadline-reached"
        : "open";
    case "confirmed":
      // A confirmed appointment always has its slot; the fallback only guards against bad data.
      return confirmedSlot && confirmedSlot.end < now ? "past" : "upcoming";
  }
}

const kern = (name: KernIconName): BadgeIcon => ({ set: "kern", name });

export function describeStatus(appointment: StatusInput, now: Date = new Date()): StatusBadge {
  const { confirmedSlot } = appointment;
  // "past" only comes with a slot; without one, "upcoming" falls back to a text without a date.
  const when = confirmedSlot ? formatInstant(confirmedSlot.start) : null;
  switch (overviewState(appointment, now)) {
    case "draft":
      return { type: "custom-grey", icon: kern("edit"), text: "Entwurf" };
    case "open":
      return { type: "info", icon: kern("info"), text: "Offen für Rückmeldungen" };
    case "deadline-reached":
      return { type: "warning", icon: kern("warning"), text: "Rückmeldedatum erreicht" };
    case "cancelled":
      return { type: "warning", icon: kern("warning"), text: "Kein Zeitfenster passt" };
    case "upcoming":
      return {
        type: "success",
        icon: kern("success"),
        text: when ? `Termin ist ${when}` : "Termin ist bestätigt",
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
