import type { StylesConfig } from "react-select";

import type { AutoSuggestOption } from "./types";

const optionBackground = (isFocused: boolean, isSelected: boolean) => {
  if (isFocused) return "#EFF0F4";
  if (isSelected) return "#DFE1EA";
  return undefined;
};

// Only layout here: the control carries `kern-form-input__input`, so KERN draws it. React Select's
// own look is left out on purpose.
export const customStyles = (hasError: boolean): StylesConfig<AutoSuggestOption, false> => ({
  menuPortal: (base) => ({ ...base, zIndex: 999 }),
  control: (_base, { isFocused }) => ({
    minHeight: "48px",
    height: "100%",
    display: "flex",
    alignItems: "center",
    cursor: "text",
    borderRadius: isFocused ? 4 : 0,
    outline: isFocused
      ? `4px solid var(${hasError ? "--kern-color-feedback-danger-contextual" : "--kern-color-form-input-border"})`
      : "none",
    outlineOffset: isFocused ? "-4px" : "0",
  }),
  option: (base, { isFocused, isSelected }) => ({
    ...base,
    backgroundColor: optionBackground(isFocused, isSelected),
    borderLeft: isFocused ? "4px solid #1A3DA5" : "",
    color: "inherit",
  }),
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
    border: "none",
    boxShadow: "none",
    outline: "none",
    height: "var(--kern-metric-dimension-x-large, 48px)",
    gridTemplateColumns: "auto",
    input: { gridColumn: "1/3 !important" },
  }),
});
