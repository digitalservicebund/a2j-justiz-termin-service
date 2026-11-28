import {
  parseNativeDate,
  parseNativeTime,
  type DateParts,
  type TimeParts,
} from "~/core/domain/time/native-input";

// How DateField and TimeField submit a value, and how actions read it back.
//
// A field submits either its separate parts (day, month, year or hour, minute) or a single native
// input, depending on the pilot feature "native-date-time". Next to it, a hidden input
// `<name>.format` says which. The readers below parse what that marker names and always return
// the parts, so the validation behind them does not change. Without a marker they read the parts,
// which also covers a form rendered before the field was shared.

export type FieldFormat = "native" | "split";

export const formatFieldName = (name: string) => `${name}.format`;

// `name` is the native input; the others are the separate parts.
export type TimeFieldNames = { name: string; hour: string; minute: string };
export type DateFieldNames = { name: string; day: string; month: string; year: string };

type Source = FormData | URLSearchParams;

const read = (source: Source, key: string) => {
  const value = source.get(key);
  return typeof value === "string" ? value : "";
};

const isNative = (source: Source, name: string) =>
  read(source, formatFieldName(name)) === ("native" satisfies FieldFormat);

export function readTimeField(source: Source, names: TimeFieldNames): TimeParts {
  if (isNative(source, names.name)) return parseNativeTime(read(source, names.name));
  return { hour: read(source, names.hour), minute: read(source, names.minute) };
}

export function readDateField(source: Source, names: DateFieldNames): DateParts {
  if (isNative(source, names.name)) return parseNativeDate(read(source, names.name));
  return {
    day: read(source, names.day),
    month: read(source, names.month),
    year: read(source, names.year),
  };
}
