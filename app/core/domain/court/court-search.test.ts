import { describe, expect, it } from "vitest";

import { COURT_SEARCH_LIMIT, filterCourtGroups, searchCourts } from "./court-search.ts";
import { courtGroups } from "./court.ts";

const groups = [
  { label: "Land X", courts: [{ code: "X1", name: "Court X" }] },
  { label: "Land Y", courts: [{ code: "Y1", name: "Court Y" }] },
];

describe("filterCourtGroups", () => {
  it("keeps every group for an empty query", () => {
    expect(filterCourtGroups(groups, "  ")).toBe(groups);
  });

  it("matches the name anywhere and the code at its start, ignoring case", () => {
    expect(filterCourtGroups(groups, "court y")).toEqual([groups[1]]);
    expect(filterCourtGroups(groups, "x1")).toEqual([groups[0]]);
    expect(filterCourtGroups(groups, "1")).toEqual([]);
  });
});

describe("searchCourts", () => {
  it("asks for a query when there is none", () => {
    expect(searchCourts(groups, " ")).toEqual({
      query: " ",
      problem: "Geben Sie einen Namen oder Code ein",
    });
  });

  it("lists the matches with their Bundesland", () => {
    expect(searchCourts(groups, "court")).toEqual({
      query: "court",
      total: 2,
      courts: [
        { code: "X1", name: "Court X", group: "Land X" },
        { code: "Y1", name: "Court Y", group: "Land Y" },
      ],
    });
    expect(searchCourts(groups, "zzz")).toEqual({ query: "zzz", total: 0, courts: [] });
  });

  it("shows only the first matches of the real list and counts all", () => {
    const result = searchCourts(courtGroups, "Amtsgericht");
    if (result.problem !== undefined) throw new Error(result.problem);
    expect(result.courts).toHaveLength(COURT_SEARCH_LIMIT);
    expect(result.total).toBeGreaterThan(COURT_SEARCH_LIMIT);
    expect(searchCourts(courtGroups, "Biberach an der")).toMatchObject({
      total: 1,
      courts: [
        { code: "B2402", name: "Amtsgericht Biberach an der Riß", group: "Baden-Württemberg" },
      ],
    });
  });
});
