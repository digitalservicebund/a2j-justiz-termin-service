// A calendar day from the numbers of a form, or null when one is missing or the day does not exist,
// such as the 31st of February. A calendar day has no time zone.
export function calendarDateFrom({
  year,
  month,
  day,
}: {
  year: number | null;
  month: number | null;
  day: number | null;
}): Temporal.PlainDate | null {
  if (year === null || month === null || day === null) return null;
  try {
    return Temporal.PlainDate.from({ year, month, day }, { overflow: "reject" });
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}
