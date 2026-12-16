import type { CourtGroup } from "~/core/domain/court/court";
import {
  COURT_SEARCH_LIMIT,
  type CourtSearch,
  type FoundCourt,
} from "~/core/domain/court/court-search";
import {
  COURT_SEARCH_FIELD,
  COURT_SEARCH_INTENT,
  COURT_SEARCHED_FIELD,
  INTENT_FIELD,
} from "~/lib/web/court-form";

import { KernButton } from "./kern/KernButton";
import { KernFieldset } from "./kern/KernFieldset";
import { KernFormCheck } from "./kern/KernFormCheck";
import { KernFormInput } from "./kern/KernFormInput";

import "./CourtSearchField.css";

export type CourtSearchFieldProps = {
  id: string;
  name: string;
  label: string;
  groups: readonly CourtGroup[];
  defaultValue: string | null;
  search?: CourtSearch;
  error?: string;
  hint?: string;
};

function findCourt(groups: readonly CourtGroup[], code: string | null): FoundCourt | null {
  if (code === null) return null;
  for (const { label, courts } of groups) {
    const court = courts.find((candidate) => candidate.code === code);
    if (court) return { ...court, group: label };
  }
  return null;
}

const countText = (count: number) => (count === 1 ? "1 Gericht" : `${count} Gerichte`);

function summaryOf(search: Extract<CourtSearch, { courts: FoundCourt[] }>) {
  if (search.total > COURT_SEARCH_LIMIT) {
    return `Die ersten ${COURT_SEARCH_LIMIT} von ${search.total} Gerichten. Geben Sie mehr ein, um die Suche einzugrenzen.`;
  }
  return `${countText(search.total)} gefunden.`;
}

// The court field without JavaScript: the administrator searches by name or code, the server
// answers with the matches as radio buttons, and the picked one is submitted under `name`. A court
// picked before stays on offer. The hidden button comes first, so Enter in any field of the form
// saves rather than searches; the server searches anyway when the query has not been searched.
export function CourtSearchField({
  id,
  name,
  label,
  groups,
  defaultValue,
  search,
  error,
  hint = "Suchen Sie nach dem Namen oder dem Code des Gerichts, zum Beispiel „Berlin“.",
}: Readonly<CourtSearchFieldProps>) {
  const found = search && search.problem === undefined ? search : undefined;
  const results = found?.courts ?? [];
  const selected = findCourt(groups, defaultValue);
  const options = [
    ...(selected && !results.some(({ code }) => code === selected.code) ? [selected] : []),
    ...results,
  ];
  const checked = defaultValue ?? (options.length === 1 ? options[0]!.code : null);

  return (
    <div className="court-search" key={JSON.stringify([search, defaultValue])}>
      <button type="submit" hidden tabIndex={-1}>
        Speichern
      </button>
      <KernFormInput
        id={id}
        label={label}
        hint={hint}
        name={COURT_SEARCH_FIELD}
        type="search"
        defaultValue={search?.query ?? ""}
        error={search?.problem ?? (options.length === 0 ? error : undefined)}
        autoComplete="off"
      />
      <input type="hidden" name={COURT_SEARCHED_FIELD} value={found?.query ?? ""} />
      <div>
        <KernButton type="submit" style="secondary" name={INTENT_FIELD} value={COURT_SEARCH_INTENT}>
          Suchen
        </KernButton>
      </div>
      {found && found.total === 0 && (
        <p className="kern-body" id={`${id}-summary`}>
          Kein Gericht gefunden. Prüfen Sie die Schreibweise oder suchen Sie nach dem Ort.
        </p>
      )}
      {options.length > 0 && (
        <KernFieldset
          id={`${id}-options`}
          legend={found ? `Suchergebnisse für „${found.query.trim()}“` : "Ausgewähltes Gericht"}
          error={error}
          bodyClassName="court-search__options"
        >
          {found && found.total > 0 && <p className="kern-hint">{summaryOf(found)}</p>}
          {options.map((court) => (
            <KernFormCheck
              key={court.code}
              id={`${id}-${court.code}`}
              type="radio"
              name={name}
              value={court.code}
              defaultChecked={court.code === checked}
              invalid={Boolean(error)}
              label={
                <>
                  {court.name}
                  <span className="court-search__group">{court.group}</span>
                </>
              }
            />
          ))}
        </KernFieldset>
      )}
    </div>
  );
}
