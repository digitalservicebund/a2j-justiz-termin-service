import { useNavigation } from "react-router";

import { FieldColumn, FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";

import { CODE_FIELD } from "./second-factor-fields";

// The field for a code from the authenticator app, with the button that sends it. Both pages of the
// second factor show it below their own text.
export function SecondFactorCodeForm({
  error,
  submitLabel,
}: Readonly<{ error?: string; submitLabel: string }>) {
  const pending = useNavigation().state !== "idle";
  return (
    <FormStack method="post" noValidate gap="lg">
      <FieldColumn size="small">
        <KernFormInput
          id="code"
          label="Code"
          hint="6 Ziffern, zum Beispiel 123456"
          name={CODE_FIELD}
          error={error}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={9}
          // The code is all the page asks for, and the page is opened only to enter it.
          // oxlint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
        />
      </FieldColumn>
      <FormActions>
        <KernButton type="submit" disabled={pending}>
          {submitLabel}
        </KernButton>
      </FormActions>
    </FormStack>
  );
}
