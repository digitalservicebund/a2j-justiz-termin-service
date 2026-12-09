import { describe, expect, it } from "vitest";

import { DEFAULT_FILTERS } from "~/core/domain/window-review.server";

import {
  defaultQuery,
  filterBadges,
  parseDuration,
  readReviewQuery,
  reviewBreadcrumbs,
  reviewSearch,
  toFilters,
  unansweredNote,
  type ReviewQuery,
} from "./review.schema";

const read = (search: string) => readReviewQuery(new URLSearchParams(search));

describe("readReviewQuery", () => {
  it("reads the defaults from an empty search", () => {
    expect(read("")).toEqual(defaultQuery);
  });

  it("reads every filter", () => {
    expect(
      read("pflicht=p1&pflicht=p2&zeit=vormittags&wochentag=alle&stunden=1&minuten=30"),
    ).toEqual({
      required: ["p1", "p2"],
      timeOfDay: "morning",
      sitzungstageOnly: false,
      duration: { hours: "1", minutes: "30" },
    });
    expect(read("zeit=nachmittags").timeOfDay).toBe("afternoon");
  });

  it("tells nobody ticked apart from the default", () => {
    // The filter form always sends one empty `pflicht`.
    expect(read("pflicht=").required).toEqual([]);
    expect(read("pflicht=&pflicht=p1&pflicht=p1").required).toEqual(["p1"]);
    expect(read("zeit=keine").required).toBeNull();
  });

  it("falls back to the defaults for made-up values", () => {
    expect(read("zeit=abends&wochentag=sonntags")).toEqual(defaultQuery);
  });

  it("reads a submitted form as well", () => {
    const form = new FormData();
    form.append("pflicht", "");
    form.append("pflicht", "p2");
    form.set("zeit", "nachmittags");
    expect(readReviewQuery(form)).toMatchObject({ required: ["p2"], timeOfDay: "afternoon" });
  });
});

describe("reviewSearch", () => {
  it("leaves out the defaults", () => {
    expect(reviewSearch(defaultQuery)).toBe("");
  });

  it.each([
    "pflicht=",
    "pflicht=p1&pflicht=p2",
    "zeit=vormittags&wochentag=alle",
    "zeit=nachmittags&stunden=1&minuten=30",
    "stunden=x",
  ])("reads back to the same query: %s", (search) => {
    const query = read(search);
    expect(read(reviewSearch(query))).toEqual(query);
    expect(reviewSearch(query)).toBe(search);
  });
});

describe("parseDuration", () => {
  it.each([
    [{ hours: "", minutes: "" }, null],
    [{ hours: "0", minutes: "0" }, null],
    [{ hours: "1", minutes: "30" }, 90],
    [{ hours: "2", minutes: "" }, 120],
    [{ hours: "", minutes: "45" }, 45],
    [{ hours: "01", minutes: "05" }, 65],
  ])("reads %o as %s", (duration, minutes) => {
    expect(parseDuration(duration)).toBe(minutes);
  });

  it.each([
    { hours: "x", minutes: "" },
    { hours: "1", minutes: "60" },
    { hours: "-1", minutes: "0" },
    { hours: "100", minutes: "0" },
    { hours: "1.5", minutes: "" },
  ])("rejects %o", (duration) => {
    expect(parseDuration(duration)).toBeUndefined();
  });
});

describe("toFilters", () => {
  const people = ["p1", "p2", "p3"];

  it("requires everyone by default", () => {
    expect(toFilters(defaultQuery, people)).toEqual(DEFAULT_FILTERS);
  });

  it("drops ids that are no person of the Terminanfrage", () => {
    const query: ReviewQuery = { ...defaultQuery, required: ["p2", "someone-else"] };
    expect(toFilters(query, people)?.required).toEqual(new Set(["p2"]));
  });

  it("carries the time of day, the weekday and the Mindestdauer", () => {
    expect(toFilters(read("zeit=vormittags&wochentag=alle&stunden=1&minuten=30"), people)).toEqual({
      required: "all",
      timeOfDay: "morning",
      sitzungstageOnly: false,
      minDurationMinutes: 90,
    });
  });

  it("gives nothing for a Mindestdauer that is no duration", () => {
    expect(toFilters(read("minuten=75"), people)).toBeUndefined();
  });
});

describe("filterBadges", () => {
  it("says what every filter is set to", () => {
    expect(filterBadges(DEFAULT_FILTERS, { people: 5, hasSitzungstage: true })).toEqual([
      "Teilnahmepflicht: Alle (5)",
      "Zeitliche Präferenz: Keine",
      "Wochentag: Sitzungstage",
      "Mindestdauer: Keine",
    ]);
    expect(
      filterBadges(
        {
          required: new Set(["p1", "p2", "p3"]),
          timeOfDay: "afternoon",
          sitzungstageOnly: false,
          minDurationMinutes: 90,
        },
        { people: 5, hasSitzungstage: true },
      ),
    ).toEqual([
      "Teilnahmepflicht: 3 von 5",
      "Zeitliche Präferenz: Nachmittags",
      "Wochentag: Alle",
      "Mindestdauer: 1:30 Std.",
    ]);
  });

  it("counts everyone ticked as all, and leaves out the Wochentag without Sitzungstage", () => {
    expect(
      filterBadges(
        { ...DEFAULT_FILTERS, required: new Set(["p1", "p2"]), minDurationMinutes: 45 },
        { people: 2, hasSitzungstage: false },
      ),
    ).toEqual([
      "Teilnahmepflicht: Alle (2)",
      "Zeitliche Präferenz: Keine",
      "Mindestdauer: 0:45 Std.",
    ]);
  });
});

describe("unansweredNote", () => {
  it("says how many people have not answered", () => {
    expect(unansweredNote(1)).toBe("1 Person hat noch nicht geantwortet.");
    expect(unansweredNote(2)).toBe("2 Personen haben noch nicht geantwortet.");
  });
});

describe("reviewBreadcrumbs", () => {
  it("ends with the windows, linked with their filters on the pages after them", () => {
    expect(reviewBreadcrumbs("a1")).toEqual([
      { label: "Übersicht", href: "/overview" },
      { label: "Terminanfrage", href: "/overview/a1" },
      { label: "Zeitfenster überprüfen" },
    ]);
    expect(reviewBreadcrumbs("a1", "zeit=vormittags").at(-1)).toEqual({
      label: "Zeitfenster überprüfen",
      href: "/overview/a1/select?zeit=vormittags",
    });
    expect(reviewBreadcrumbs("a1", "").at(-1)).toEqual({
      label: "Zeitfenster überprüfen",
      href: "/overview/a1/select",
    });
  });
});
