import { useState, type ReactNode } from "react";

import { useHydrated } from "~/lib/web/use-hydrated";

import { A2JIcon } from "./a2j/A2JIcon";
import { ErrorMessage } from "./ErrorMessage";
import { KernButton } from "./kern/KernButton";
import { KernIcon } from "./kern/KernIcon";
import { KernLabel } from "./kern/KernLabel";
import { classNames } from "./kern/layout";

import "./NumberStepper.css";

type NumberStepperProps = {
  id: string;
  name: string;
  label: ReactNode;
  // The value to start with, as the field shows it. Remount the stepper (key) to reset it.
  defaultValue: string;
  min: number;
  max: number;
  // The accessible names of the buttons, e.g. "Einen Werktag weniger".
  decreaseLabel: string;
  increaseLabel: string;
  // Shows the message below the field, linked to the input as `${id}-error`.
  error?: string;
};

// A whole number with a minus and a plus button next to it. Without JavaScript it is a plain number
// input; the buttons only appear once the page runs JavaScript, so none of them is dead. The server
// checks the number either way.
export function NumberStepper({
  id,
  name,
  label,
  defaultValue,
  min,
  max,
  decreaseLabel,
  increaseLabel,
  error,
}: Readonly<NumberStepperProps>) {
  const hydrated = useHydrated();
  const [value, setValue] = useState(defaultValue);
  const errorId = `${id}-error`;

  const current = Number.parseInt(value, 10);
  // Steps from what is typed; from nothing or something that is no number it starts at the bounds.
  const step = (by: -1 | 1) => {
    const from = Number.isNaN(current) ? (by > 0 ? min - 1 : max + 1) : current;
    setValue(String(Math.min(max, Math.max(min, from + by))));
  };

  const button = (by: -1 | 1) => (
    <KernButton
      type="button"
      style="secondary"
      className="number-stepper__button"
      aria-label={by < 0 ? decreaseLabel : increaseLabel}
      aria-controls={id}
      disabled={!Number.isNaN(current) && (by < 0 ? current <= min : current >= max)}
      onClick={() => step(by)}
    >
      {by < 0 ? <A2JIcon name="remove" /> : <KernIcon name="add" />}
    </KernButton>
  );

  return (
    <div
      className={classNames(
        "kern-form-input",
        "number-stepper",
        hydrated && "number-stepper--enhanced",
        error && "kern-form-input--error",
      )}
    >
      <KernLabel htmlFor={id}>{label}</KernLabel>
      <div className="number-stepper__controls">
        {hydrated && button(-1)}
        <input
          id={id}
          name={name}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          autoComplete="off"
          className={classNames(
            "kern-form-input__input",
            "number-stepper__input",
            error && "kern-form-input__input--error",
          )}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        {hydrated && button(1)}
      </div>
      {error && <ErrorMessage id={errorId}>{error}</ErrorMessage>}
    </div>
  );
}
