import { NumberStepper } from "~/components/shared/NumberStepper";
import {
  MAX_RESPONSE_WORKING_DAYS,
  MIN_RESPONSE_WORKING_DAYS,
} from "~/core/domain/response-deadline";

// The number of working days until the Rückmeldedatum, which the settings and the setup share.

// The field of the number.
export const RESPONSE_FIELD = "werktage";

// "Gewünschte Rückmeldung in Arbeitstagen (Montag bis Freitag)" with a minus and a plus button.
export function ResponseWorkingDaysStepper({
  value,
  error,
}: Readonly<{ value: string; error?: string }>) {
  return (
    <NumberStepper
      id={RESPONSE_FIELD}
      name={RESPONSE_FIELD}
      label="Gewünschte Rückmeldung in Arbeitstagen (Montag bis Freitag)"
      defaultValue={value}
      // Remounts when a rejected submit brings back what was typed.
      key={value}
      min={MIN_RESPONSE_WORKING_DAYS}
      max={MAX_RESPONSE_WORKING_DAYS}
      decreaseLabel="Einen Werktag weniger"
      increaseLabel="Einen Werktag mehr"
      error={error}
    />
  );
}
