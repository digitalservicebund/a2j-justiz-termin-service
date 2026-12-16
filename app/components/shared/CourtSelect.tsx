import { lazy, Suspense } from "react";

import type { CourtGroup } from "~/core/domain/court/court";
import type { CourtSearch } from "~/core/domain/court/court-search";
import { useHydrated } from "~/lib/web/use-hydrated";

import { CourtSearchField } from "./CourtSearchField";

// React Aria is about 70 kB gzipped, so the browser only loads it once the page runs JavaScript,
// and keeps showing the search without JavaScript until it is there.
const CourtComboBox = lazy(async () => ({
  default: (await import("./CourtComboBox")).CourtComboBox,
}));

// The field where an administrator picks a court, grouped by Bundesland. The loader passes the
// groups, so the code list stays on the server. On the server and before hydration it is a search
// the server answers, which works without JavaScript; once JavaScript runs it becomes a list to
// search by court name or code as one types. Both submit the code under the same name.
export function CourtSelect({
  id,
  name,
  label,
  groups,
  defaultValue,
  search,
  error,
  hint,
}: Readonly<{
  id: string;
  name: string;
  label: string;
  groups: readonly CourtGroup[];
  // The code of the court that is selected at first. Null selects none.
  defaultValue: string | null;
  // The answer to a search without JavaScript, which the action returns.
  search?: CourtSearch;
  error?: string;
  hint?: string;
}>) {
  const hydrated = useHydrated();
  const withoutJavaScript = (
    <CourtSearchField
      id={id}
      name={name}
      label={label}
      groups={groups}
      defaultValue={defaultValue}
      search={search}
      error={error}
      hint={hint}
    />
  );
  if (!hydrated) return withoutJavaScript;
  return (
    <Suspense fallback={withoutJavaScript}>
      <CourtComboBox
        id={id}
        name={name}
        label={label}
        groups={groups}
        defaultValue={defaultValue}
        error={error}
        hint={hint}
        // Starts over when a rejected submit brings back what was picked.
        key={defaultValue ?? ""}
      />
    </Suspense>
  );
}
