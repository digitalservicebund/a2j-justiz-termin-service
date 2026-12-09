import type { BreadcrumbItem } from "~/components/shared/Breadcrumb";
import type { TimeOfDayPreference, WindowFilters } from "~/core/domain/window-review.server";
import { appointmentPath, OVERVIEW_PATH, selectPath } from "~/lib/web/paths";

// The filters of "Zeitfenster überprüfen" live in the address only, so they work without
// JavaScript and are gone once the judge leaves the pages. Every page of the choice carries them
// on: the overview, the filter page, the Startzeit and the review.
//
// Encoding, all parameters optional, a missing one means its default:
// - `pflicht`: the ids of the required participants, repeated. Missing means everyone. The filter
//   form always sends one empty `pflicht` next to the ticked boxes, so "nobody ticked" arrives as
//   `pflicht=` and stays apart from "nothing chosen yet". Ids that are not a person of the
//   Terminanfrage are dropped.
// - `zeit`: `vormittags` or `nachmittags`. Anything else is "Keine Präferenz".
// - `wochentag`: `alle` for every weekday. Anything else is "Sitzungstage".
// - `stunden` and `minuten`: the Mindestdauer as entered. Both empty means none. A value that is
//   not a duration goes back to the filter page with an error.

export const reviewParams = {
  required: "pflicht",
  timeOfDay: "zeit",
  weekday: "wochentag",
  hours: "stunden",
  minutes: "minuten",
} as const;

export const timeOfDayValues = {
  any: "keine",
  morning: "vormittags",
  afternoon: "nachmittags",
} as const satisfies Record<TimeOfDayPreference, string>;

export const weekdayValues = { sitzungstage: "sitzungstage", all: "alle" } as const;

export const timeOfDayLabels: Record<TimeOfDayPreference, string> = {
  any: "Keine Präferenz",
  morning: "Vormittags",
  afternoon: "Nachmittags",
};

export const reviewMessages = {
  duration:
    "Geben Sie die Mindestdauer in ganzen Stunden und Minuten an, zum Beispiel 1 und 30. Die Minuten liegen zwischen 0 und 59.",
};

export type Duration = { hours: string; minutes: string };

// What the address says, before it meets the people of the Terminanfrage.
export type ReviewQuery = {
  // Null: everyone, the default.
  required: string[] | null;
  timeOfDay: TimeOfDayPreference;
  sitzungstageOnly: boolean;
  duration: Duration;
};

export const defaultQuery: ReviewQuery = {
  required: null,
  timeOfDay: "any",
  sitzungstageOnly: true,
  duration: { hours: "", minutes: "" },
};

type Source = URLSearchParams | FormData;

const text = (source: Source, key: string) => {
  const value = source.get(key);
  return typeof value === "string" ? value.trim() : "";
};

function readTimeOfDay(value: string): TimeOfDayPreference {
  if (value === timeOfDayValues.morning) return "morning";
  if (value === timeOfDayValues.afternoon) return "afternoon";
  return "any";
}

export function readReviewQuery(source: Source): ReviewQuery {
  const required = source.getAll(reviewParams.required);
  return {
    required:
      required.length === 0
        ? null
        : [
            ...new Set(
              required.filter(
                (value): value is string => typeof value === "string" && value !== "",
              ),
            ),
          ],
    timeOfDay: readTimeOfDay(text(source, reviewParams.timeOfDay)),
    sitzungstageOnly: text(source, reviewParams.weekday) !== weekdayValues.all,
    duration: {
      hours: text(source, reviewParams.hours),
      minutes: text(source, reviewParams.minutes),
    },
  };
}

// The search that stands for the query, leaving out the defaults. Reads back to the same query.
export function reviewSearch(query: ReviewQuery): string {
  const search = new URLSearchParams();
  if (query.required !== null) {
    if (query.required.length === 0) search.append(reviewParams.required, "");
    for (const id of query.required) search.append(reviewParams.required, id);
  }
  if (query.timeOfDay !== "any") {
    search.set(reviewParams.timeOfDay, timeOfDayValues[query.timeOfDay]);
  }
  if (!query.sitzungstageOnly) search.set(reviewParams.weekday, weekdayValues.all);
  if (query.duration.hours) search.set(reviewParams.hours, query.duration.hours);
  if (query.duration.minutes) search.set(reviewParams.minutes, query.duration.minutes);
  return search.toString();
}

const NUMBER = /^\d{1,2}$/;

// The Mindestdauer in minutes, null for none (both empty or zero), or undefined for something that
// is not a duration. An empty part counts as zero.
export function parseDuration({ hours, minutes }: Duration): number | null | undefined {
  if (!hours && !minutes) return null;
  if ((hours && !NUMBER.test(hours)) || (minutes && !NUMBER.test(minutes))) return undefined;
  const h = Number(hours || 0);
  const m = Number(minutes || 0);
  if (m > 59) return undefined;
  const total = h * 60 + m;
  return total > 0 ? total : null;
}

// The filters the query asks for, given the ids of everyone in the Terminanfrage. Undefined when
// the Mindestdauer is not a duration.
export function toFilters(
  query: ReviewQuery,
  people: readonly string[],
): WindowFilters | undefined {
  const minDurationMinutes = parseDuration(query.duration);
  if (minDurationMinutes === undefined) return undefined;
  const known = new Set(people);
  return {
    required:
      query.required === null
        ? "all"
        : new Set(query.required.filter((participantId) => known.has(participantId))),
    timeOfDay: query.timeOfDay,
    sitzungstageOnly: query.sitzungstageOnly,
    minDurationMinutes,
  };
}

// The overview of the windows with the filters of the search.
export const reviewPath = (appointmentId: string, search: string) =>
  search ? selectPath(appointmentId, search) : selectPath(appointmentId);

// The pages of the choice below the Terminanfrage. The overview of the windows is the last crumb,
// or links back with the filters on the pages after it.
export function reviewBreadcrumbs(
  appointmentId: string,
  overviewSearch?: string,
): BreadcrumbItem[] {
  return [
    { label: "Übersicht", href: OVERVIEW_PATH },
    { label: "Terminanfrage", href: appointmentPath(appointmentId) },
    overviewSearch === undefined
      ? { label: "Zeitfenster überprüfen" }
      : { label: "Zeitfenster überprüfen", href: reviewPath(appointmentId, overviewSearch) },
  ];
}

// "1:30 Std."
const formatDuration = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")} Std.`;

// The badges above the windows: one per filter, saying what it is set to. The Wochentag only shows
// when the judge has Sitzungstage.
export function filterBadges(
  filters: WindowFilters,
  { people, hasSitzungstage }: { people: number; hasSitzungstage: boolean },
): string[] {
  const required = filters.required === "all" ? people : filters.required.size;
  const timeOfDay = filters.timeOfDay === "any" ? "Keine" : timeOfDayLabels[filters.timeOfDay];
  const minDuration =
    filters.minDurationMinutes === null ? "Keine" : formatDuration(filters.minDurationMinutes);
  return [
    `Teilnahmepflicht: ${required === people ? `Alle (${people})` : `${required} von ${people}`}`,
    `Zeitliche Präferenz: ${timeOfDay}`,
    ...(hasSitzungstage
      ? [`Wochentag: ${filters.sitzungstageOnly ? "Sitzungstage" : "Alle"}`]
      : []),
    `Mindestdauer: ${minDuration}`,
  ];
}

// "1 Person hat noch nicht geantwortet." or "2 Personen haben noch nicht geantwortet."
export const unansweredNote = (count: number) =>
  count === 1
    ? "1 Person hat noch nicht geantwortet."
    : `${count} Personen haben noch nicht geantwortet.`;
