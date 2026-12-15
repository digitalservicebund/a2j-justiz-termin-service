// Every appointment happens in Germany, so all dates and times are read and shown in Berlin time,
// whatever the time zone of the server or the browser is.
export const TIME_ZONE = "Europe/Berlin";

// The instant as Berlin wall-clock time, for asking for its day, its time or noon on its day.
export const inBerlin = (instant: Temporal.Instant): Temporal.ZonedDateTime =>
  instant.toZonedDateTimeISO(TIME_ZONE);

// The Berlin calendar day an instant falls on. Shortly after midnight in Berlin the UTC day is
// still the day before, so this is the only way to ask "which day is this?".
export const berlinDay = (instant: Temporal.Instant): Temporal.PlainDate =>
  inBerlin(instant).toPlainDate();

// A Berlin wall-clock time that is fine, one that the switch to summer time skips (02:30 on the
// last Sunday of March), or one that the switch back to winter time repeats (02:30 on the last
// Sunday of October).
export type BerlinTimeKind = "ok" | "skipped" | "repeated";

// A skipped time has no instant that shows it, so the earlier of the candidates shows another
// time. A repeated time has two instants that show it.
export function checkBerlinTime(dateTime: Temporal.PlainDateTime): BerlinTimeKind {
  const earlier = dateTime.toZonedDateTime(TIME_ZONE, { disambiguation: "earlier" });
  if (!earlier.toPlainDateTime().equals(dateTime)) return "skipped";
  const later = dateTime.toZonedDateTime(TIME_ZONE, { disambiguation: "later" });
  return earlier.equals(later) ? "ok" : "repeated";
}

// The instant a Berlin wall-clock time names. Expects one that checkBerlinTime finds "ok", and
// throws a RangeError for one that is skipped or repeated instead of quietly picking an instant.
export const berlinInstant = (dateTime: Temporal.PlainDateTime): Temporal.Instant =>
  dateTime.toZonedDateTime(TIME_ZONE, { disambiguation: "reject" }).toInstant();
