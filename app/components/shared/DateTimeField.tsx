import { Fragment } from "react";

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
  // Keeps the separate parts whatever the pilot feature says, for pages of guests, who have no
  // settings.
  split?: boolean;
};

type Part = { name: string; label: string; value: string; width: 2 | 4 };

const colonLayout = clusterClassName({ wrap: false, align: "center" });

function useFormat(split: boolean): FieldFormat {
  const native = usePilotFeature("native-date-time");
  return native && !split ? "native" : "split";
}

function FormatMarker({ name, format }: Readonly<{ name: string; format: FieldFormat }>) {
  return <input type="hidden" name={formatFieldName(name)} value={format} />;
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
  Omit<FieldProps, "split"> & {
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
export function TimeField({
  names,
  value,
  split = false,
  grouped = true,
  ...field
}: Readonly<TimeFieldProps>) {
  if (useFormat(split) === "native") {
    return <NativeInput {...field} name={names.name} type="time" value={toNativeTime(value)} />;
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
export function DateField({ names, value, split = false, ...field }: Readonly<DateFieldProps>) {
  if (useFormat(split) === "native") {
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
