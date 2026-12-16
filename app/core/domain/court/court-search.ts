import type { CourtGroup } from "./court";

// Finding a court in the long list by what an administrator types. Only types come from court.ts,
// so the browser can use this without loading the code list.

// The courts whose name contains the query or whose code starts with it, still grouped by
// Bundesland. Groups without a match are left out.
export function filterCourtGroups(
  groups: readonly CourtGroup[],
  query: string,
): readonly CourtGroup[] {
  const needle = query.trim().toLocaleLowerCase("de");
  if (needle === "") return groups;
  return groups
    .map(({ label, courts }) => ({
      label,
      courts: courts.filter(
        ({ code, name }) =>
          name.toLocaleLowerCase("de").includes(needle) ||
          code.toLocaleLowerCase("de").startsWith(needle),
      ),
    }))
    .filter(({ courts }) => courts.length > 0);
}

// At most this many matches are shown; a longer list asks for a more precise query.
export const COURT_SEARCH_LIMIT = 20;

export type FoundCourt = { code: string; name: string; group: string };

export type CourtSearch =
  | { query: string; courts: FoundCourt[]; total: number; problem?: undefined }
  | { query: string; problem: string };

export const courtSearchMessages = {
  required: "Geben Sie einen Namen oder Code ein",
};

// The search of the court field without JavaScript: the first matches, in the order of the list,
// each with its Bundesland, and how many there are in all.
export function searchCourts(groups: readonly CourtGroup[], query: string): CourtSearch {
  if (query.trim() === "") return { query, problem: courtSearchMessages.required };
  const found = filterCourtGroups(groups, query).flatMap(({ label, courts }) =>
    courts.map(({ code, name }) => ({ code, name, group: label })),
  );
  return { query, courts: found.slice(0, COURT_SEARCH_LIMIT), total: found.length };
}
