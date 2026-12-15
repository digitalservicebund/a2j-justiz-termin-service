import { overviewStateOrder, type OverviewState } from "./status";

export type SortKey = "status" | "aktenzeichen";
export type StatusFilter = OverviewState | "none";
export type OverviewQuery = { sort: SortKey; filter: StatusFilter };

export const sortLabels: Record<SortKey, string> = {
  status: "Status",
  aktenzeichen: "Aktenzeichen",
};

// Unknown or missing values fall back to the defaults, so a hand-edited URL never breaks the page.
export function parseOverviewQuery(params: URLSearchParams): OverviewQuery {
  const sort = params.get("sort");
  const filter = params.get("filter");
  return {
    sort: sort === "aktenzeichen" ? "aktenzeichen" : "status",
    filter: overviewStateOrder.find((state) => state === filter) ?? "none",
  };
}

// Filters, then sorts. The sort is stable, so entries keep their incoming order (newest first)
// within the same state.
export function applyOverviewQuery<T extends { aktenzeichen: string; state: OverviewState }>(
  entries: T[],
  { sort, filter }: OverviewQuery,
): T[] {
  const filtered = filter === "none" ? entries : entries.filter(({ state }) => state === filter);
  if (sort === "aktenzeichen") {
    return [...filtered].sort((a, b) =>
      a.aktenzeichen.localeCompare(b.aktenzeichen, "de", { numeric: true }),
    );
  }
  return [...filtered].sort(
    (a, b) => overviewStateOrder.indexOf(a.state) - overviewStateOrder.indexOf(b.state),
  );
}
