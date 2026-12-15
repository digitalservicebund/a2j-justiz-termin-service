// Every appointment happens in Germany, so all dates and times are read and shown in Berlin time,
// whatever the time zone of the server or the browser is.
export const TIME_ZONE = "Europe/Berlin";

// The Berlin calendar day an instant falls on. Shortly after midnight in Berlin the UTC day is
// still the day before, so this is the only way to ask "which day is this?".
export const berlinDay = (instant: Date): Temporal.PlainDate =>
  Temporal.Instant.fromEpochMilliseconds(instant.getTime())
    .toZonedDateTimeISO(TIME_ZONE)
    .toPlainDate();
