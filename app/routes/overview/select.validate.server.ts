import { isLongEnough, windowKey, type SlotWindow } from "~/core/domain/availability";
import { formatTime } from "~/core/domain/time/format";
import type { TimeRange } from "~/core/domain/time/time-range";
import { berlinInstant, checkBerlinTime, inBerlin } from "~/core/domain/time/time-zone";
import { formatMinutes } from "~/routes/draft/schema";

import { messages, type SelectErrors, type SelectValues } from "./select.schema";

const parts = (value: string, pattern: RegExp, max: number) =>
  pattern.test(value) && Number(value) <= max ? Number(value) : null;

type Selection = { success: true; window: TimeRange } | { success: false; errors: SelectErrors };

// The judge picks one of the remaining windows and the time the appointment starts. The confirmed
// window then runs until the remaining window ends, so everyone who answered is available for all
// of it. It has to be long enough for the appointment.
export function validateSelection(
  values: SelectValues,
  remaining: SlotWindow[],
  minDurationMinutes: number | null = null,
): Selection {
  const chosen = remaining.find((window) => windowKey(window) === values.slot);
  if (!chosen) return { success: false, errors: { slot: messages.slot } };

  const hour = parts(values.hour.trim(), /^\d{1,2}$/, 23);
  const minute = parts(values.minute.trim(), /^\d{1,2}$/, 59);
  if (hour === null || minute === null)
    return { success: false, errors: { start: messages.start } };

  // The start is on the day the window starts, which is the day it ends on as well.
  const dateTime = inBerlin(chosen.start).toPlainDate().toPlainDateTime({ hour, minute });
  if (checkBerlinTime(dateTime) !== "ok") {
    return { success: false, errors: { start: messages.notExactlyOnce } };
  }
  const start = berlinInstant(dateTime);
  const { compare } = Temporal.Instant;
  if (compare(start, chosen.start) < 0 || compare(start, chosen.end) >= 0) {
    return {
      success: false,
      errors: { start: messages.outside(formatTime(chosen.start), formatTime(chosen.end)) },
    };
  }
  const window = { start, end: chosen.end };
  if (minDurationMinutes !== null && !isLongEnough(window, minDurationMinutes)) {
    const latest = chosen.end.subtract({ minutes: minDurationMinutes });
    return {
      success: false,
      errors: { start: messages.tooShort(formatTime(latest), formatMinutes(minDurationMinutes)) },
    };
  }
  return { success: true, window };
}
