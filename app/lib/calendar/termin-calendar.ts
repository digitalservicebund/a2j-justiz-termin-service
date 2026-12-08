import type { AnsweredSlot, Slot } from "../../core/domain/availability.ts";
import { formatSynchronizedAt, formatTime } from "../../core/domain/time/format.ts";
import type { TimeRange } from "../../core/domain/time/time-range.ts";
import { PRODUCT_NAME } from "../web/page-meta.ts";

type TerminEvents = {
  aktenzeichen: string;
  // The name of the court, as the place of the events. Older Terminanfragen have none.
  court?: string | null;
  slots: CalendarSlot[];
  // Where the judge opens the Termin to make changes or confirm a slot.
  terminUrl: string;
  // Raised with every re-issue, so clients replace an earlier version of the events.
  sequence: number;
  // Who the events come from: the address the mail is sent from. Outlook only shows the organizer
  // and accepts later updates from an organizer it can identify by e-mail address. Feeds leave it
  // out.
  organizerEmail?: string;
  now?: Date;
  // Adds the time the calendar was last synchronized to the descriptions. Only feeds have one.
  synchronizedAt?: Date;
};

type TerminCalendar = TerminEvents & { organizerEmail: string };

export type CalendarSlot = Slot & {
  // A slot someone cannot attend. Its event is cancelled.
  cancelled?: boolean;
  // The slot the Termin was confirmed for: its event is confirmed and covers the chosen window.
  confirmed?: boolean;
  // Who said they are available. Left out while nobody has answered yet.
  availableNames?: string[];
  // The remaining windows within the event, when the answers left more than one.
  windows?: TimeRange[];
};

const toUtcStamp = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");

// RFC 5545 section 3.3.11: escape backslash, semicolon and comma, and write line breaks as \n.
const escapeText = (value: string) =>
  value.replace(/[;,]/g, (character) => `\\${character}`).replace(/\r?\n/g, "\\n");

// RFC 5545 section 3.1: lines are at most 75 octets, continued on the next line after a space.
// Splitting by code point keeps multi-byte characters in one piece.
function fold(line: string): string[] {
  const lines: string[] = [];
  let current = "";
  let size = 0;
  for (const character of line) {
    const width = Buffer.byteLength(character);
    // A continuation line starts with the space, which counts towards its 75 octets.
    if (size + width > 75) {
      lines.push(current);
      current = " ";
      size = 1;
    }
    current += character;
    size += width;
  }
  lines.push(current);
  return lines;
}

// A slot without a remaining window is off the table for everyone: one participant cannot attend
// it, or the participants have no time in common that is long enough.
export const isCancelled = ({ remaining }: Pick<AnsweredSlot, "remaining">) =>
  remaining.length === 0;

export const availableNames = ({ responses }: Pick<AnsweredSlot, "responses">) =>
  responses.filter(({ available }) => available).map(({ name }) => name);

// The event of a slot in the judge's calendar. It keeps the id of the slot and shrinks to what is
// left of it: from the start of the first remaining window to the end of the last one. A cancelled
// slot keeps its proposed times.
export function toCalendarSlot(slot: AnsweredSlot): CalendarSlot {
  const first = slot.remaining.at(0);
  const last = slot.remaining.at(-1);
  if (!first || !last) return { id: slot.id, start: slot.start, end: slot.end, cancelled: true };
  return {
    id: slot.id,
    start: first.start,
    end: last.end,
    availableNames: availableNames(slot),
    ...(slot.remaining.length > 1 ? { windows: slot.remaining } : {}),
  };
}

export const TERMIN_CALENDAR_CONTENT_TYPE = "text/calendar; charset=utf-8; method=PUBLISH";

// One tentative event per proposed time slot, so the judge's calendar shows them as busy until a
// slot is confirmed. Times are UTC, which spares the calendar a time zone definition.
function describe(
  { cancelled, confirmed, availableNames, windows }: CalendarSlot,
  { aktenzeichen, court, terminUrl, synchronizedAt }: TerminEvents,
) {
  const link = `Termin öffnen, ändern oder bestätigen: ${terminUrl}`;
  const courtLine = court ? [`Gericht: ${court}`] : [];
  const synchronized = synchronizedAt
    ? ["", `Zuletzt synchronisiert: ${formatSynchronizedAt(synchronizedAt)}`]
    : [];
  if (cancelled) {
    return [
      `Abgesagt: In diesem Zeitraum sind nicht alle Verfahrensbeteiligten für die Verhandlung ${aktenzeichen} verfügbar.`,
      ...courtLine,
      "",
      link,
      ...synchronized,
    ].join("\n");
  }
  if (confirmed) {
    return [
      `Bestätigter Termin für die Verhandlung ${aktenzeichen}.`,
      ...courtLine,
      "",
      link,
      ...synchronized,
    ].join("\n");
  }
  return [
    `Vorläufiger Zeitraum für die Verhandlung ${aktenzeichen}.`,
    ...courtLine,
    ...(availableNames
      ? [`Verfügbar: ${availableNames.length > 0 ? availableNames.join(", ") : "–"}`]
      : []),
    ...(windows
      ? [
          `Mögliche Zeiträume: ${windows.map(({ start, end }) => `${formatTime(start)} bis ${formatTime(end)}`).join(", ")}`,
        ]
      : []),
    "Wir warten auf die Rückmeldungen der Verfahrensbeteiligten.",
    "",
    link,
    ...synchronized,
  ].join("\n");
}

// One event per proposed time slot. Open slots are tentative, so the judge's calendar shows them as
// busy until a slot is confirmed; slots someone cannot attend are cancelled and the confirmed slot
// is confirmed. Times are UTC, which spares the calendar a time zone definition.
export function createTerminEvents(events: TerminEvents): string[] {
  const {
    aktenzeichen,
    court,
    slots,
    terminUrl,
    sequence,
    organizerEmail,
    now = new Date(),
  } = events;
  const stamp = toUtcStamp(now);

  // The UID is the id of the time slot, not its time, so a moved slot updates its event. The prefix
  // shows in the calendar data what the id belongs to.
  return slots.flatMap((slot) => {
    const label = slot.cancelled ? "Abgesagt" : slot.confirmed ? "Bestätigt" : "Vorläufig";
    return [
      "BEGIN:VEVENT",
      `UID:timeslot-${slot.id}`,
      `SEQUENCE:${sequence}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${toUtcStamp(slot.start)}`,
      `DTEND:${toUtcStamp(slot.end)}`,
      `SUMMARY:${escapeText(`${label}: Verhandlung ${aktenzeichen}`)}`,
      `DESCRIPTION:${escapeText(describe(slot, events))}`,
      // Calendars show it as the place of the event.
      ...(court ? [`LOCATION:${escapeText(court)}`] : []),
      ...(organizerEmail ? [`ORGANIZER;CN="${PRODUCT_NAME}":mailto:${organizerEmail}`] : []),
      `URL:${terminUrl}`,
      `STATUS:${slot.cancelled ? "CANCELLED" : slot.confirmed ? "CONFIRMED" : "TENTATIVE"}`,
      // A cancelled slot no longer blocks the judge's calendar. Outlook shows availability from its
      // own property, not from TRANSP.
      `TRANSP:${slot.cancelled ? "TRANSPARENT" : "OPAQUE"}`,
      `X-MICROSOFT-CDO-BUSYSTATUS:${slot.cancelled ? "FREE" : slot.confirmed ? "BUSY" : "TENTATIVE"}`,
      "END:VEVENT",
    ];
  });
}

// Wraps events into a calendar file. `header` adds properties of the whole calendar.
export function wrapCalendar(events: string[], header: string[] = []): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Justiz Termin Service//Terminanfrage//DE",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...header,
    ...events,
    "END:VCALENDAR",
  ]
    .flatMap(fold)
    .concat("")
    .join("\r\n");
}

export function createTerminCalendar(calendar: TerminCalendar): string {
  return wrapCalendar(createTerminEvents(calendar));
}

type GuestEvent = TimeRange & {
  // Unique for the guest and the event, so that opening a second file replaces the first event.
  uid: string;
};

type GuestCalendar = {
  aktenzeichen: string;
  // The name of the court, as the place of the events. Older Terminanfragen have none.
  court?: string | null;
  // "blocker": the windows the guest said they are available in, until the court picks one.
  // "termin": the Termin the court picked.
  kind: "blocker" | "termin";
  events: GuestEvent[];
  now?: Date;
};

// What a guest's event says. Unlike the judge's events it has no link: the judge's page is not the
// guest's to open, and a survey link is personal.
function describeForGuest({ aktenzeichen, court, kind }: GuestCalendar) {
  const courtLine = court ? [`Gericht: ${court}`] : [];
  if (kind === "termin") {
    return [
      `Das Gericht hat diesen Termin für die Verhandlung ${aktenzeichen} ausgewählt.`,
      ...courtLine,
      "Halten Sie sich den Termin unverbindlich bis zur Ladung frei.",
    ].join("\n");
  }
  return [
    `Sie haben angegeben, in diesem Zeitraum für die Verhandlung ${aktenzeichen} verfügbar zu sein.`,
    ...courtLine,
    "Halten Sie sich den Zeitraum frei, bis das Gericht einen Termin ausgewählt hat.",
  ].join("\n");
}

// A calendar file for a guest: their availability windows as tentative blockers, or the Termin the
// court picked. It has no URL and no organizer, and never contains the judge's link or a survey
// link.
export function createGuestCalendar(calendar: GuestCalendar): string {
  const { aktenzeichen, court, kind, events, now = new Date() } = calendar;
  const stamp = toUtcStamp(now);
  const label = kind === "termin" ? "Termin" : "Terminblocker";
  const description = describeForGuest(calendar);
  return wrapCalendar(
    events.flatMap(({ uid, start, end }) => [
      "BEGIN:VEVENT",
      `UID:${uid}`,
      "SEQUENCE:0",
      `DTSTAMP:${stamp}`,
      `DTSTART:${toUtcStamp(start)}`,
      `DTEND:${toUtcStamp(end)}`,
      `SUMMARY:${escapeText(`${label}: Verhandlung ${aktenzeichen}`)}`,
      `DESCRIPTION:${escapeText(description)}`,
      ...(court ? [`LOCATION:${escapeText(court)}`] : []),
      `STATUS:${kind === "termin" ? "CONFIRMED" : "TENTATIVE"}`,
      "TRANSP:OPAQUE",
      `X-MICROSOFT-CDO-BUSYSTATUS:${kind === "termin" ? "BUSY" : "TENTATIVE"}`,
      "END:VEVENT",
    ]),
  );
}
