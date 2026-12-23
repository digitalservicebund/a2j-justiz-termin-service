import { CacheProvider } from "@emotion/react";
import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import Select, { components, type ClearIndicatorProps, type InputProps } from "react-select";

import { ErrorMessage } from "~/components/shared/ErrorMessage";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { classNames } from "~/components/shared/kern/layout";

import { ariaLiveMessages, screenReaderStatus } from "./ariaLiveMessages";
import { AutoSuggestFormatOptionLabel } from "./AutoSuggestFormatOptionLabel";
import { customStyles } from "./customStyles";
import type { AutoSuggestOption } from "./types";
import { useLiveMessage } from "./useLiveMessage";
import { useStyleCache } from "./useStyleCache";

import "./AutoSuggest.css";

const MINIMUM_SEARCH_SUGGESTION_CHARACTERS = 3;
const noOptions: readonly AutoSuggestOption[] = [];

export type AutoSuggestInputProps = {
  // The id of the text input, which the label points to.
  id: string;
  // The name the value of the chosen option is submitted under.
  name: string;
  label: string;
  // Shown after the label, such as "- Optional". Screen readers get it with the label.
  labelNote?: ReactNode;
  options: readonly AutoSuggestOption[];
  // Offered as soon as the field is active, before the minimum number of characters is typed.
  initialOptions?: readonly AutoSuggestOption[];
  defaultValue: string | null;
  error?: string;
  hint?: string;
  placeholder?: string;
  noSuggestionMessage: string;
  minSuggestCharacters?: number;
};

// The options whose label contains the text, or whose value starts with it, ignoring case.
export function filterOptions(
  options: readonly AutoSuggestOption[],
  text: string,
): AutoSuggestOption[] {
  const needle = text.trim().toLocaleLowerCase("de");
  return options.filter(
    ({ label, value }) =>
      label.toLocaleLowerCase("de").includes(needle) ||
      value.toLocaleLowerCase("de").startsWith(needle),
  );
}

function ClearInput(props: ClearIndicatorProps<AutoSuggestOption, false>) {
  return (
    <button
      aria-label="Eingabe löschen"
      // Not "submit", which Enter anywhere in the form would press, nor "reset", which would clear
      // the other fields as well.
      type="button"
      className="auto-suggest__clear"
      onClick={() => props.clearValue()}
      onTouchStart={() => props.clearValue()}
    >
      <KernIcon name="close" />
    </button>
  );
}

// The field to type in. Enter does not submit the form while the list is closed, so a half-typed
// search cannot send the form with the previous choice.
function CustomInput(props: InputProps<AutoSuggestOption, false>) {
  const describedBy = (props.selectProps as { "aria-describedby"?: string })["aria-describedby"];
  return (
    <components.Input
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Enter" && !props.selectProps.menuIsOpen) event.preventDefault();
      }}
      {...props}
      aria-describedby={describedBy}
      autoComplete="off"
      // react-select would write its layout into a style attribute, which the CSP blocks in the
      // server's HTML (ADR 17). AutoSuggest.css has the same rules.
      style={undefined}
      inputClassName={classNames(
        "auto-suggest__field",
        props.isHidden && "auto-suggest__field--hidden",
      )}
    />
  );
}

const selectComponents = {
  ClearIndicator: ClearInput,
  DropdownIndicator: () => null,
  IndicatorSeparator: () => null,
  Input: CustomInput,
};

// A text field that suggests options as one types, from the third character on, and submits the
// value of the chosen one. Initial options show as soon as the field is active. Adapted from
// a2j-rechtsantragstelle, see README.md. The server renders it as well, but it needs JavaScript to
// be used.
export function AutoSuggestInput({
  id,
  name,
  label,
  labelNote,
  options: allOptions,
  initialOptions = noOptions,
  defaultValue,
  error,
  hint,
  placeholder,
  noSuggestionMessage,
  minSuggestCharacters = MINIMUM_SEARCH_SUGGESTION_CHARACTERS,
}: Readonly<AutoSuggestInputProps>) {
  const [value, setValue] = useState<AutoSuggestOption | null>(
    () => allOptions.find((option) => option.value === defaultValue) ?? null,
  );
  const [options, setOptions] = useState<AutoSuggestOption[]>([...initialOptions]);
  const { liveMessage, liveMessageKey, announceLiveMessage } = useLiveMessage();
  const messages = useMemo(() => ariaLiveMessages(label), [label]);
  const styleCache = useStyleCache();
  const hasError = Boolean(error);
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;

  return (
    <div
      className={classNames("kern-form-input auto-suggest", hasError && "kern-form-input--error")}
    >
      <KernLabel htmlFor={id}>
        {label}
        {labelNote && <> {labelNote}</>}
      </KernLabel>
      {hint && (
        <p className="kern-hint" id={hintId}>
          {hint}
        </p>
      )}
      <CacheProvider value={styleCache}>
        <Select<AutoSuggestOption, false>
          aria-describedby={
            [hint && hintId, hasError && errorId].filter(Boolean).join(" ") || undefined
          }
          aria-invalid={hasError}
          ariaLiveMessages={messages}
          screenReaderStatus={screenReaderStatus}
          className="auto-suggest__select"
          classNames={{
            control: () =>
              classNames(
                "kern-form-input__input auto-suggest__control",
                hasError && "kern-form-input__input--error",
              ),
            placeholder: () => "auto-suggest__overlay",
            singleValue: () => "auto-suggest__overlay",
            input: () => "auto-suggest__input",
          }}
          components={selectComponents}
          // The options are filtered on input already.
          filterOption={() => true}
          formatOptionLabel={AutoSuggestFormatOptionLabel}
          inputId={id}
          instanceId={id}
          isClearable
          isSearchable
          menuShouldScrollIntoView
          openMenuOnFocus={initialOptions.length > 0}
          // The server has no document; the menu only opens in the browser.
          menuPortalTarget={typeof document === "undefined" ? undefined : document.body}
          name={name}
          noOptionsMessage={({ inputValue }) =>
            inputValue.trim().length >= minSuggestCharacters ? noSuggestionMessage : null
          }
          onChange={setValue}
          onInputChange={(text, { action }) => {
            if (action !== "input-change") return;
            // Too short for suggestions: the initial ones, as long as they match.
            if (text.trim().length < minSuggestCharacters) {
              setOptions(filterOptions(initialOptions, text));
              return;
            }
            const found = filterOptions(allOptions, text);
            setOptions(found);
            if (found.length === 0) announceLiveMessage(noSuggestionMessage);
          }}
          options={options}
          placeholder={placeholder ?? ""}
          styles={customStyles(hasError)}
          value={value}
        />
      </CacheProvider>
      <div key={liveMessageKey} aria-live="polite" className="kern-sr-only">
        {liveMessage}
      </div>
      {error && <ErrorMessage id={errorId}>{error}</ErrorMessage>}
    </div>
  );
}
