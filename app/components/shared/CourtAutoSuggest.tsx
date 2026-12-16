import { useMemo } from "react";

import type { CourtGroup } from "~/core/domain/court/court";
import { TESTGERICHT } from "~/core/domain/court/testgericht";

import { AutoSuggestInput } from "./autoSuggest/AutoSuggestInput";

export type CourtAutoSuggestProps = {
  id: string;
  name: string;
  label: string;
  groups: readonly CourtGroup[];
  defaultValue: string | null;
  error?: string;
  hint?: string;
};

// The courts as suggestions: the name, with the Bundesland under it, submitting the code.
export function courtOptions(groups: readonly CourtGroup[]) {
  return groups.flatMap(({ label, courts }) =>
    courts.map(({ code, name }) => ({ value: code, label: name, subDescription: label })),
  );
}

// The field CourtSelect shows once JavaScript runs: suggestions by court name, or by the key of the
// XJustiz list GDS.Gerichte, from the third character on. Testgericht is offered right away, as
// most accounts of the pilot get it. Without a placeholder, as the key is not widely known.
export function CourtAutoSuggest({ groups, ...props }: Readonly<CourtAutoSuggestProps>) {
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
      noSuggestionMessage="Kein Gericht gefunden"
    />
  );
}
