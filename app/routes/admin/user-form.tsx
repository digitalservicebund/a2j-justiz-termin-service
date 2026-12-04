import { CourtSelect } from "~/components/shared/CourtSelect";
import { FieldColumn } from "~/components/shared/FormLayout";
import { KernFieldset } from "~/components/shared/kern/KernFieldset";
import { KernFormCheck } from "~/components/shared/kern/KernFormCheck";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";
import type { CourtGroup } from "~/core/domain/court/court";
import type { UserRole } from "~/core/domain/user";
import { COURT_FIELD } from "~/lib/web/court-form";

// The fields of the pages that add and edit a user. The server reads them in user-form.server.ts.

export const roleLabels: Record<UserRole, string> = {
  admin: "Administratorrechte",
  richter: "Richter",
  klaeger: "Kläger",
  beklagter: "Beklagter",
};

const ROLES = Object.keys(roleLabels) as UserRole[];

export const userFormMessages = {
  name: "Geben Sie einen Namen mit höchstens 200 Zeichen an.",
  email: "Geben Sie eine gültige E‑Mail-Adresse an, zum Beispiel person@example.com.",
  roles: "Wählen Sie mindestens eine Rolle aus.",
};

// What the form holds, as typed.
export type UserFormValues = {
  name: string;
  email: string;
  roles: string[];
  courtCode: string;
};

export type UserFormErrors = {
  name?: string;
  email?: string;
  roles?: string;
  court?: string;
};

export function UserFields({
  values,
  errors,
  groups,
  withEmail,
  ownAccount = false,
  courtAssigned = false,
  courtHint,
}: Readonly<{
  values: UserFormValues;
  errors?: UserFormErrors;
  groups: readonly CourtGroup[];
  withEmail: boolean;
  // An administrator cannot take away their own administrator rights.
  ownAccount?: boolean;
  // The user has a court already. It can be changed but not cleared, so the dropdown has no
  // empty option.
  courtAssigned?: boolean;
  courtHint?: string;
}>) {
  // Remounts the fields when a rejected submit brings back what was typed.
  const key = JSON.stringify(values);
  return (
    <>
      <FieldColumn size="medium">
        <KernFormInput
          key={`name-${key}`}
          id="name"
          label="Name"
          name="name"
          defaultValue={values.name}
          error={errors?.name}
          maxLength={200}
          autoComplete="off"
        />
      </FieldColumn>
      {withEmail && (
        <FieldColumn size="medium">
          <KernFormInput
            key={`email-${key}`}
            id="email"
            label="E‑Mail-Adresse"
            name="email"
            type="email"
            defaultValue={values.email}
            error={errors?.email}
            autoComplete="off"
          />
        </FieldColumn>
      )}
      <KernFieldset id="roles" legend="Rollen" error={errors?.roles} key={`roles-${key}`}>
        {ROLES.map((role) => (
          <KernFormCheck
            key={role}
            id={`role-${role}`}
            type="checkbox"
            label={roleLabels[role]}
            name="roles"
            value={role}
            defaultChecked={values.roles.includes(role)}
            disabled={ownAccount && role === "admin"}
          />
        ))}
        {ownAccount && <input type="hidden" name="roles" value="admin" />}
      </KernFieldset>
      <FieldColumn size="medium">
        <CourtSelect
          id="court"
          name={COURT_FIELD}
          label="Gericht"
          hint={courtHint ?? "Pflichtfeld für die Rolle Richter."}
          groups={groups}
          defaultValue={values.courtCode || null}
          emptyLabel={courtAssigned ? undefined : "Bitte auswählen"}
          error={errors?.court}
        />
      </FieldColumn>
    </>
  );
}
