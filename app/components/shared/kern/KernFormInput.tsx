import type { InputHTMLAttributes, ReactNode } from "react";

import { ErrorMessage } from "~/components/shared/ErrorMessage";

import { KernLabel } from "./KernLabel";
import { classNames } from "./layout";

export type KernFormInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "size"> & {
  id: string;
  label: ReactNode;
  // Shows the message below the field, linked to the input as `${id}-error`.
  error?: string;
  // Explains the field between its label and the input, linked to the input as `${id}-hint`.
  hint?: ReactNode;
  // Marks the input as invalid when the message is shown elsewhere, for example by a fieldset.
  invalid?: boolean;
  // Fixed input width in characters.
  width?: 2 | 4;
  // A small, subtle label for inputs that belong to a group.
  compactLabel?: boolean;
  // Class for the field wrapper; `className` goes to the input.
  wrapperClassName?: string;
  // Drawn on top of the input, in the same place, such as what is left of an input mask.
  overlay?: ReactNode;
};

export function KernFormInput({
  id,
  label,
  error,
  hint,
  invalid = false,
  width,
  compactLabel = false,
  wrapperClassName,
  overlay,
  className,
  ...inputProps
}: Readonly<KernFormInputProps>) {
  const hasError = Boolean(error);
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [hint && hintId, hasError && errorId].filter(Boolean).join(" ") || undefined;
  const inputClasses = classNames(
    "kern-form-input__input",
    width && `kern-form-input__input--width-${width}`,
    (hasError || invalid) && "kern-form-input__input--error",
    className,
  );

  const wrapperClasses = classNames(
    "kern-form-input",
    hasError && "kern-form-input--error",
    wrapperClassName,
  );

  const input = (
    <input
      id={id}
      className={inputClasses}
      aria-invalid={hasError || invalid || undefined}
      aria-describedby={describedBy}
      {...inputProps}
    />
  );

  return (
    <div className={wrapperClasses}>
      <KernLabel htmlFor={id} size={compactLabel ? "small" : undefined} subtle={compactLabel}>
        {label}
      </KernLabel>
      {hint && (
        <p className="kern-hint" id={hintId}>
          {hint}
        </p>
      )}
      {overlay ? (
        <span className="kern-form-input__control">
          {input}
          {overlay}
        </span>
      ) : (
        input
      )}
      {error && <ErrorMessage id={errorId}>{error}</ErrorMessage>}
    </div>
  );
}
