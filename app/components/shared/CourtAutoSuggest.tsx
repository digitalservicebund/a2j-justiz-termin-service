import { useMemo } from "react";

import type { CourtGroup } from "~/core/domain/court/court";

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
// XJustiz list GDS.Gerichte, from the third character on. Without a placeholder, as the key is
// not widely known.
export function CourtAutoSuggest({ groups, ...props }: Readonly<CourtAutoSuggestProps>) {
  const options = useMemo(() => courtOptions(groups), [groups]);
  return (
    <AutoSuggestInput {...props} options={options} noSuggestionMessage="Kein Gericht gefunden" />
  );
}
