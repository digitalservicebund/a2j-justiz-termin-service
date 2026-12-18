import { useMemo, type ReactNode } from "react";

import type { CourtGroup } from "~/core/domain/court/court";
import { TESTGERICHT } from "~/core/domain/court/testgericht";

import { AutoSuggestInput } from "./autoSuggest/AutoSuggestInput";

// The courts as suggestions: the name, with the Bundesland under it, submitting the code.
export function courtOptions(groups: readonly CourtGroup[]) {
  return groups.flatMap(({ label, courts }) =>
    courts.map(({ code, name }) => ({ value: code, label: name, subDescription: label })),
  );
}

// The field where an administrator picks a court. The loader passes the groups, so the code list
// stays on the server. It suggests courts by name, or by the key of the XJustiz list GDS.Gerichte,
// from the third character on, and submits the code. Testgericht is offered right away, as most
// accounts of the pilot get it. Without a placeholder, as the key is not widely known. The server
// renders the same field, so it does not change once the page hydrates; it needs JavaScript to be
// used, which the administration expects.
export function CourtSelect({
  groups,
  defaultValue,
  ...props
}: Readonly<{
  id: string;
  name: string;
  label: string;
  labelNote?: ReactNode;
  groups: readonly CourtGroup[];
  // The code of the court that is selected at first. Null selects none.
  defaultValue: string | null;
  error?: string;
  hint?: string;
}>) {
  const options = useMemo(() => courtOptions(groups), [groups]);
  const initialOptions = useMemo(
    () => options.filter(({ value }) => value === TESTGERICHT.code),
    [options],
  );
  return (
    <AutoSuggestInput
      {...props}
      options={options}
      initialOptions={initialOptions}
      defaultValue={defaultValue}
      noSuggestionMessage="Kein Gericht gefunden"
      // Starts over when a rejected submit brings back what was picked.
      key={defaultValue ?? ""}
    />
  );
}
