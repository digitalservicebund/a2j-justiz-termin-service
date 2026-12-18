import type { StylesConfig } from "react-select";

import type { AutoSuggestOption } from "./types";

// Only layout here: the control carries `kern-form-input__input`, so KERN draws it. React Select's
// own look is left out on purpose. Colours come from KERN tokens, so the field and its list follow
// the dark colour scheme too.
export const customStyles = (hasError: boolean): StylesConfig<AutoSuggestOption, false> => ({
  menuPortal: (base) => ({ ...base, zIndex: 999 }),
  control: (_base, { isFocused }) => ({
    display: "flex",
    alignItems: "center",
    cursor: "text",
    borderRadius: isFocused ? 4 : 0,
    outline: isFocused
      ? `4px solid var(${hasError ? "--kern-color-feedback-danger-contextual" : "--kern-color-form-input-border"})`
      : "none",
    outlineOffset: isFocused ? "-4px" : "0",
  }),
  menu: (base) => ({
    ...base,
    backgroundColor: "var(--kern-color-layout-background-default)",
    color: "var(--kern-color-layout-text-default)",
  }),
  option: (base, { isFocused, isSelected }) => ({
    ...base,
    backgroundColor:
      isFocused || isSelected ? "var(--kern-color-layout-background-hued)" : "transparent",
    borderLeft: isFocused ? "4px solid var(--kern-color-action-default)" : "",
    color: "inherit",
    cursor: "pointer",
  }),
  singleValue: (base) => ({ ...base, color: "inherit" }),
  clearIndicator: (base) => ({ ...base, padding: 0 }),
  valueContainer: (base) => ({
    ...base,
    padding: 0,
    height: "100%",
    display: "flex",
    alignItems: "center",
  }),
  input: (base) => ({
    ...base,
    margin: 0,
    padding: 0,
    color: "inherit",
    border: "none",
    boxShadow: "none",
    outline: "none",
    height: "var(--kern-metric-dimension-x-large, 48px)",
    gridTemplateColumns: "auto",
    input: { gridColumn: "1/3 !important" },
  }),
});
