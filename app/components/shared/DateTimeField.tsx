import { Fragment, useState, useSyncExternalStore } from "react";

import type { DateParts, TimeParts } from "~/core/domain/time/native-input";
import { toNativeDate, toNativeTime } from "~/core/domain/time/native-input";
import { usePilotFeature } from "~/lib/web/pilot-features";

import {
  formatFieldName,
  type DateFieldNames,
  type FieldFormat,
  type TimeFieldNames,
} from "./date-time-field";
import { KernCluster } from "./kern/KernCluster";
import { KernFormInput } from "./kern/KernFormInput";
import { classNames, clusterClassName } from "./kern/layout";

import "./DateTimeField.css";

type FieldProps = {
  // The visible label of the native input, and the hidden legend of the separate parts.
  label: string;
  invalid?: boolean;
  // Ids of the error messages that belong to the field, shown elsewhere on the page.
  describedBy?: string;
};

type Part = { name: string; label: string; value: string; width: 2 | 4 };

const colonLayout = clusterClassName({ wrap: false, align: "center" });

function useFormat(): FieldFormat {
  return usePilotFeature("native-date-time") ? "native" : "split";
}

function FormatMarker({ name, format }: Readonly<{ name: string; format: FieldFormat }>) {
  return <input type="hidden" name={formatFieldName(name)} value={format} />;
}

const MINUTE_STEP = 5;

// "14:52" becomes "14:50"; anything else stays.
export function roundDownToMinuteStep(time: string): string {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return time;
  const minute = Math.floor(Number(match[2]) / MINUTE_STEP) * MINUTE_STEP;
  return `${match[1]}:${String(minute).padStart(2, "0")}`;
}

function toMinuteStep(event: { currentTarget: HTMLInputElement }) {
  const input = event.currentTarget;
  if (input.value === input.defaultValue) return;
  input.value = roundDownToMinuteStep(input.value);
}

// Safari: it alone has touchpad gesture events and knows the system font keyword. The test
// environment claims the keyword too, but has no gesture events.
const subscribeNever = () => () => {};
const isSafari = () =>
  typeof window !== "undefined" &&
  "GestureEvent" in window &&
  typeof CSS !== "undefined" &&
  CSS.supports("font", "-apple-system-body");
function useSafari() {
  return useSyncExternalStore(subscribeNever, isSafari, () => false);
}

// The masks of Safari's fields: what is not typed yet shows as a line per digit.
const MASKS = {
  time: { mask: "--:--", separator: ":", sizes: [2, 2], firstDigitMax: [2, 5] },
  date: { mask: "--.--.----", separator: ".", sizes: [2, 2, 4], firstDigitMax: [3, 1, 9] },
} as const;
type MaskKind = keyof typeof MASKS;

// What is typed into Safari's field, in the shape of its mask: digits only, the separators added
// as each part is complete. A first digit that cannot start a two-digit part gets a 0 in front:
// "9" becomes "09:" as an hour, "4" becomes "04." as a day. A separator typed after one digit
// completes the part the same way. While deleting, no separator stands at the end, so the cursor
// stays right after the last digit.
export function formatTyped(raw: string, kind: MaskKind, deleting = false): string {
  const { separator, sizes, firstDigitMax } = MASKS[kind];
  const last = sizes.length - 1;
  const parts = [""];
  let part = 0;
  for (const char of raw) {
    if (char === separator) {
      if (parts[part]!.length > 0 && part < last) {
        parts[part] = parts[part]!.padStart(sizes[part]!, "0");
        part += 1;
        parts[part] = "";
      }
      continue;
    }
    if (!/\d/.test(char)) continue;
    if (parts[part]!.length === sizes[part]) {
      if (part === last) break;
      part += 1;
      parts[part] = "";
    }
    if (parts[part] === "" && sizes[part] === 2 && Number(char) > firstDigitMax[part]!) {
      parts[part] = `0${char}`;
    } else {
      parts[part] += char;
    }
  }
  const shown = parts.join(separator);
  // While deleting, a separator with nothing after it goes too, so the cursor stands right after
  // the part before it; the mask still shows the separator.
  if (deleting) return shown.endsWith(separator) ? shown.slice(0, -1) : shown;
  const complete = parts[part]!.length === sizes[part] && part < last;
  return complete ? `${shown}${separator}` : shown;
}

// Where a part of a masked value starts and ends, "09:30" part 1 is 4 to 5 in characters.
function partRange(parts: string[], index: number, separator: string) {
  const start = parts.slice(0, index).join(separator).length + (index > 0 ? separator.length : 0);
  return { start, end: start + (parts[index]?.length ?? 0) };
}

// Tab and Shift+Tab move between the parts of the field, as in the browsers' own date and time
// fields: from a typed hour to the minutes, back from the minutes to the hour. Leaving the first
// part empty, or tabbing on from the last, leaves the field as usual. Returns the new value, or
// null when the key should leave the field.
export function tabWithinMask(
  value: string,
  caret: number,
  kind: MaskKind,
  backwards: boolean,
): { value: string; start: number; end: number } | null {
  const { separator, sizes } = MASKS[kind];
  const last = sizes.length - 1;
  const parts = value.split(separator);
  const current = value.slice(0, caret).split(separator).length - 1;
  if (backwards) {
    if (current === 0) return null;
    return { value, ...partRange(parts, current - 1, separator) };
  }
  if (current >= last || (parts[current] ?? "") === "") return null;
  parts[current] = parts[current]!.padStart(sizes[current]!, "0");
  if (parts.length === current + 1) parts.push("");
  const next = parts.join(separator);
  return { value: next, ...partRange(parts, current + 1, separator) };
}

// What is not typed yet, drawn over the input as its mask: a line per digit, each taking exactly
// the place of the digit typed there.
function MaskOverlay({
  kind,
  typed,
  className,
}: {
  kind: MaskKind;
  typed: string;
  className?: string;
}) {
  const { mask, separator } = MASKS[kind];
  return (
    <span className={classNames("date-time-field__mask", className)} aria-hidden="true">
      <span className="date-time-field__mask-typed">{typed}</span>
      {[...mask.slice(typed.length)].map((char, index) =>
        char === separator ? (
          kind === "date" ? (
            // eslint-disable-next-line react/no-array-index-key -- fixed positions of a mask
            <span key={index} className="date-time-field__mask-separator">
              {char}
            </span>
          ) : (
            char
          )
        ) : (
          // eslint-disable-next-line react/no-array-index-key -- fixed positions of a mask
          <span key={index} className="date-time-field__mask-digit">
            {"\u2013"}
          </span>
        ),
      )}
    </span>
  );
}

// Whether a native input holds nothing yet: no value, and nothing partly typed.
function markBlank(event: { currentTarget: HTMLInputElement }) {
  const input = event.currentTarget;
  input.dataset.blank = String(input.value === "" && !input.validity.badInput);
}

// Backspace and Delete pass over a separator as if it were not there, as in the browsers' own
// fields: Backspace after "09:" deletes the 9, Delete before ":30" deletes the 3. The separator is
// then set again as typing would set it. Returns null when the key deletes as usual.
export function deleteOverSeparator(
  value: string,
  caret: number,
  kind: MaskKind,
  forward: boolean,
): { value: string; caret: number } | null {
  const { separator } = MASKS[kind];
  if (forward) {
    if (value[caret] !== separator || caret + 1 >= value.length) return null;
    const next = formatTyped(value.slice(0, caret + 1) + value.slice(caret + 2), kind, true);
    return { value: next, caret: caret + 1 };
  }
  if (caret < 2 || value[caret - 1] !== separator) return null;
  const next = formatTyped(value.slice(0, caret - 2) + value.slice(caret), kind, true);
  return { value: next, caret: Math.min(caret - 2, next.length) };
}

const pad = (number: number) => String(number).padStart(2, "0");

// Arrow up and down in Safari's time field, as in the browsers' own: the part with the cursor goes
// up or down, the hour by one, the minutes by the minute step, round from 23 to 00 and from 55 to
// 00 without touching the other part. An empty part starts at 00 going up and at the last value
// going down. The changed part is selected, so typing replaces it.
export function stepTime(
  value: string,
  caret: number,
  up: boolean,
): { value: string; start: number; end: number } {
  const [hourText = "", minuteText] = value.split(":");
  const inMinutes = minuteText !== undefined && caret > hourText.length;
  const step = (text: string, size: number, by: number) => {
    if (text === "") return up ? 0 : size - by;
    const current = Math.floor(Number(text) / by) * by;
    const exact = current === Number(text);
    const next = up ? current + by : exact ? current - by : current;
    return (next + size) % size;
  };
  if (inMinutes) {
    const minute = pad(step(minuteText, 60, MINUTE_STEP));
    return { value: `${hourText}:${minute}`, start: hourText.length + 1, end: hourText.length + 3 };
  }
  const hour = pad(step(hourText, 24, 1));
  return {
    value: minuteText === undefined ? hour : `${hour}:${minuteText}`,
    start: 0,
    end: 2,
  };
}

// "2026-12-24" as Safari's date field shows it, "24.12.2026"; anything else stays.
const toTypedDate = (value: string) => value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3.$2.$1");

// Safari's own time field fills every part not typed yet with a made-up time in grey, such as
// "30" for the minutes, and no page can hide it. There the time is a text field instead, which
// shows what is not typed yet as its mask, "--:--", as Chrome does: "09:--". Every letter of the
// mask is as wide as a digit, so nothing moves while typing; Tab moves between its parts and the
// arrow keys change them, as in the browsers' own fields. The time is sent as the native field sends it, "09:30", and
// rounded to the minute step on leaving, as that is.
function SafariMaskedInput({
  name,
  kind,
  value,
  label,
  invalid = false,
  describedBy,
}: Readonly<FieldProps & { name: string; kind: MaskKind; value: string }>) {
  const initial = kind === "date" ? toTypedDate(value) : value;
  const [typed, setTyped] = useState(initial);
  const { mask } = MASKS[kind];
  return (
    <>
      <FormatMarker name={name} format="native" />
      <KernFormInput
        id={name}
        name={name}
        type="text"
        inputMode="numeric"
        maxLength={mask.length}
        label={label}
        compactLabel
        invalid={invalid}
        aria-describedby={describedBy}
        className={`date-time-field__native date-time-field__typed date-time-field__typed--${kind}`}
        autoComplete="off"
        defaultValue={initial}
        onInput={(event) => {
          const input = event.currentTarget;
          const inputType = (event.nativeEvent as InputEvent).inputType ?? "";
          input.value = formatTyped(input.value, kind, inputType.startsWith("delete"));
          setTyped(input.value);
        }}
        onKeyDown={(event) => {
          const input = event.currentTarget;
          if (
            (event.key === "Backspace" || event.key === "Delete") &&
            input.selectionStart === input.selectionEnd
          ) {
            const deleted = deleteOverSeparator(
              input.value,
              input.selectionStart ?? input.value.length,
              kind,
              event.key === "Delete",
            );
            if (!deleted) return;
            event.preventDefault();
            input.value = deleted.value;
            input.setSelectionRange(deleted.caret, deleted.caret);
            setTyped(deleted.value);
            return;
          }
          if (kind === "time" && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
            event.preventDefault();
            const stepped = stepTime(
              input.value,
              input.selectionStart ?? input.value.length,
              event.key === "ArrowUp",
            );
            input.value = stepped.value;
            input.setSelectionRange(stepped.start, stepped.end);
            setTyped(stepped.value);
            return;
          }
          if (event.key !== "Tab") return;
          const moved = tabWithinMask(
            input.value,
            input.selectionStart ?? input.value.length,
            kind,
            event.shiftKey,
          );
          if (!moved) return;
          event.preventDefault();
          input.value = moved.value;
          input.setSelectionRange(moved.start, moved.end);
          setTyped(moved.value);
        }}
        onBlur={(event) => {
          if (kind !== "time") return;
          const input = event.currentTarget;
          input.value = input.value.replace(/^(\d):(\d{2})$/, "0$1:$2");
          toMinuteStep(event);
          setTyped(input.value);
        }}
        overlay={<MaskOverlay kind={kind} typed={typed} />}
        // Remounts when a rejected submit brings back what was entered.
        key={value}
      />
    </>
  );
}

function NativeInput({
  name,
  type,
  value,
  label,
  invalid = false,
  describedBy,
}: Readonly<FieldProps & { name: string; type: "date" | "time"; value: string }>) {
  return (
    <>
      <FormatMarker name={name} format="native" />
      <KernFormInput
        id={name}
        name={name}
        type={type}
        label={label}
        compactLabel
        invalid={invalid}
        aria-describedby={describedBy}
        className="date-time-field__native"
        autoComplete="off"
        defaultValue={value}
        // The minutes come in steps of five: the picker offers only those, and a time the judge
        // enters or picks in between, such as the current 14:52 a picker starts with, becomes the
        // step before it on leaving the field. A saved time stays as it is until it is changed.
        step={type === "time" ? MINUTE_STEP * 60 : undefined}
        onBlur={(event) => {
          if (type === "time") toMinuteStep(event);
          markBlank(event);
        }}
        // Safari fills an empty date with today's date in grey, which looks entered. While the
        // field is empty, DateTimeField.css hides it there and shows "--.--.----" in its place.
        data-blank={value === "" ? "true" : "false"}
        onInput={markBlank}
        onKeyUp={markBlank}
        overlay={
          type === "date" ? (
            <MaskOverlay kind="date" typed="" className="date-time-field__mask--blank" />
          ) : undefined
        }
        // Remounts when a rejected submit brings back what was entered.
        key={value}
      />
    </>
  );
}

function SplitInputs({
  name,
  parts,
  separator,
  label,
  invalid = false,
  describedBy,
  grouped,
}: Readonly<
  FieldProps & {
    name: string;
    parts: Part[];
    separator: "." | ":";
    grouped: boolean;
  }
>) {
  const inputs = parts.map((part, position) => (
    <Fragment key={part.name}>
      {position > 0 && (
        <span
          className={
            separator === ":"
              ? classNames("date-time-field__colon", colonLayout)
              : "date-time-field__dot"
          }
          aria-hidden="true"
        >
          {separator}
        </span>
      )}
      <KernFormInput
        id={part.name}
        name={part.name}
        label={part.label}
        compactLabel
        width={part.width}
        invalid={invalid}
        inputMode="numeric"
        autoComplete="off"
        maxLength={part.width}
        defaultValue={part.value}
        // Remounts when a rejected submit brings back what was typed.
        key={part.value}
      />
    </Fragment>
  ));
  return (
    <>
      <FormatMarker name={name} format="split" />
      {grouped ? (
        <KernCluster as="fieldset" wrap={false} gap="sm" align="end" aria-describedby={describedBy}>
          <legend className="kern-sr-only">{label}</legend>
          {inputs}
        </KernCluster>
      ) : (
        <KernCluster wrap={false} gap="sm" align="end">
          {inputs}
        </KernCluster>
      )}
    </>
  );
}

type TimeFieldProps = FieldProps & {
  names: TimeFieldNames;
  value: TimeParts;
  // False when the field already sits in a fieldset of its own, which then describes it.
  grouped?: boolean;
};

// A time of day: hour and minute, or a native time input with the pilot feature "native-date-time".
export function TimeField({ names, value, grouped = true, ...field }: Readonly<TimeFieldProps>) {
  const safari = useSafari();
  if (useFormat() === "native") {
    return safari ? (
      <SafariMaskedInput {...field} name={names.name} kind="time" value={toNativeTime(value)} />
    ) : (
      <NativeInput {...field} name={names.name} type="time" value={toNativeTime(value)} />
    );
  }
  return (
    <SplitInputs
      {...field}
      name={names.name}
      separator=":"
      grouped={grouped}
      parts={[
        { name: names.hour, label: "Stunde", value: value.hour, width: 2 },
        { name: names.minute, label: "Minute", value: value.minute, width: 2 },
      ]}
    />
  );
}

type DateFieldProps = FieldProps & { names: DateFieldNames; value: DateParts };

// A calendar date: day, month and year, or a native date input with the pilot feature
// "native-date-time".
export function DateField({ names, value, ...field }: Readonly<DateFieldProps>) {
  if (useFormat() === "native") {
    return <NativeInput {...field} name={names.name} type="date" value={toNativeDate(value)} />;
  }
  return (
    <SplitInputs
      {...field}
      name={names.name}
      separator="."
      grouped
      parts={[
        { name: names.day, label: "Tag", value: value.day, width: 2 },
        { name: names.month, label: "Monat", value: value.month, width: 2 },
        { name: names.year, label: "Jahr", value: value.year, width: 4 },
      ]}
    />
  );
}
