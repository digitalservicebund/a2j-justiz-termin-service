import { searchCourts, type CourtSearch } from "../../core/domain/court/court-search.ts";
import { courtGroups, isPickableCourt } from "../../core/domain/court/court.ts";
import {
  COURT_SEARCH_FIELD,
  COURT_SEARCH_INTENT,
  COURT_SEARCHED_FIELD,
  courtMessages,
  INTENT_FIELD,
} from "./court-form.ts";

export type CourtField = { code: string | null; problem?: undefined } | { problem: string };

// Reads the court picked in a form. The empty option means no court, which is a problem only when
// one is required. Only courts of the dropdown are accepted.
export function parseCourtField(
  value: FormDataEntryValue | null,
  { required }: { required: boolean },
): CourtField {
  const code = typeof value === "string" ? value.trim() : "";
  if (code === "") return required ? { problem: courtMessages.required } : { code: null };
  if (!isPickableCourt(code)) return { problem: courtMessages.invalid };
  return { code };
}

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

// Whether a submitted form asks for a court search, and its result. The "Suchen" button asks for
// one. So does saving with a query that has not been searched yet: pressing Enter in the search
// field saves, as Enter does in every other field, but means to search. Saving after the results
// came back checks the form, so a missing court is reported.
export function readCourtSearch(formData: FormData): CourtSearch | null {
  const query = text(formData, COURT_SEARCH_FIELD).trim();
  const searched = text(formData, COURT_SEARCHED_FIELD).trim();
  const asked = text(formData, INTENT_FIELD) === COURT_SEARCH_INTENT;
  const pending = query !== "" && query !== searched;
  return asked || pending ? searchCourts(courtGroups, text(formData, COURT_SEARCH_FIELD)) : null;
}
