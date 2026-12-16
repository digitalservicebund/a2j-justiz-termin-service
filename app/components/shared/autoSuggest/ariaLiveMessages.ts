import type {
  AriaGuidanceProps,
  AriaOnChangeProps,
  AriaOnFilterProps,
  AriaOnFocusProps,
  GroupBase,
  OptionsOrGroups,
} from "react-select";

// What react-select announces to screen readers, in German. `label` names the field when the input
// gets focus.
export const ariaLiveMessages = (label: string) => ({
  guidance: ({ isSearchable, tabSelectsValue, context, isInitialFocus }: AriaGuidanceProps) => {
    switch (context) {
      case "menu":
        return `Wählen Sie mit den Pfeiltasten nach oben und unten einen Eintrag aus, übernehmen Sie ihn mit der Eingabetaste und schließen Sie die Liste mit Escape${
          tabSelectsValue
            ? ". Mit der Tabulatortaste übernehmen Sie den Eintrag und verlassen die Liste"
            : ""
        }.`;
      case "input":
        if (!isInitialFocus) return "";
        return `${label} ist ausgewählt.${
          isSearchable ? " Geben Sie mindestens 3 Zeichen ein, um Vorschläge zu erhalten." : ""
        } Mit der Pfeiltaste nach unten öffnen Sie die Liste.`;
      case "value":
        return "Mit den Pfeiltasten nach links und rechts wechseln Sie zwischen den ausgewählten Einträgen.";
      default:
        return "";
    }
  },

  onChange: <Option, IsMulti extends boolean>({
    action,
    label: optionLabel = "",
    labels,
  }: AriaOnChangeProps<Option, IsMulti>) => {
    switch (action) {
      case "deselect-option":
      case "pop-value":
      case "remove-value":
        return `${optionLabel} ist nicht mehr ausgewählt.`;
      case "clear":
        return "Die Auswahl wurde gelöscht.";
      case "initial-input-focus":
        return `${labels.join(", ")} ist ausgewählt.`;
      case "select-option":
        return `${optionLabel} ist ausgewählt.`;
      default:
        return "";
    }
  },

  onFocus: <Option, Group extends GroupBase<Option>>({
    context,
    focused,
    options,
    label: optionLabel = "",
    selectValue,
    isDisabled,
    isSelected,
    isAppleDevice,
  }: AriaOnFocusProps<Option, Group>) => {
    const position = (array: OptionsOrGroups<Option, Group>, item: Option) =>
      array?.length ? `${array.indexOf(item) + 1} von ${array.length}` : "";

    if (context === "value" && selectValue) {
      return `Ausgewählter Eintrag ${optionLabel}, ${position(selectValue, focused)}.`;
    }
    // Other screen readers read the focused entry themselves.
    if (context === "menu" && isAppleDevice) {
      const status = `${isSelected ? ", ausgewählt" : ""}${isDisabled ? ", nicht auswählbar" : ""}`;
      return `${optionLabel}${status}, ${position(options, focused)}.`;
    }
    return "";
  },

  onFilter: ({ inputValue, resultsMessage }: AriaOnFilterProps) =>
    `${resultsMessage}${inputValue ? ` für „${inputValue}“` : ""}.`,
});

export const screenReaderStatus = ({ count }: { count: number }) =>
  count === 1 ? "1 Vorschlag verfügbar" : `${count} Vorschläge verfügbar`;
