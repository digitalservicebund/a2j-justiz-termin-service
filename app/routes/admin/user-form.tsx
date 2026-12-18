import { CourtSelect } from "~/components/shared/CourtSelect";
import { FieldColumn } from "~/components/shared/FormLayout";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";
import type { CourtGroup } from "~/core/domain/court/court";
import { COURT_FIELD } from "~/lib/web/court-form";
import type { NewUserKind } from "~/lib/web/paths";

// The fields of the pages that add a judge or an administrator. The server reads them in
// user-form.server.ts. The court makes a person a judge: a judge always has one, an administrator
// only when they are a judge too.

export const userFormMessages = {
  name: "Geben Sie einen Namen mit höchstens 200 Zeichen an",
  emailRequired: "Geben Sie eine E‑Mail-Adresse an",
  emailInvalid: "Geben Sie eine gültige E‑Mail-Adresse an",
};

export const userFormHeadings: Record<NewUserKind, string> = {
  richter: "Geben Sie die Daten der Person an",
  admin: "Geben Sie die Daten der Administrationsperson an",
};

export const courtHints = {
  // Adding an administrator: the court is optional.
  admin: "Mit einem Gericht ist die Person auch Richter:in und kann Terminanfragen erstellen.",
};

// What the form holds, as typed.
export type UserFormValues = { name: string; email: string; courtCode: string; admin: boolean };

export type UserFormErrors = { name?: string; email?: string; court?: string };

// Which form it is: adding a judge or adding an administrator.
export type UserFormMode = { kind: NewUserKind };

const optional = <span className="admin__optional">- Optional</span>;

export function UserFields({
  mode,
  values,
  errors,
  groups,
}: Readonly<{
  mode: UserFormMode;
  values: UserFormValues;
  errors?: UserFormErrors;
  groups: readonly CourtGroup[];
}>) {
  // Remounts the fields when a rejected submit brings back what was typed.
  const key = JSON.stringify(values);
  return (
    <>
      <FieldColumn size="medium">
        <KernFormInput
          key={`name-${key}`}
          id="name"
          label={<>Name {optional}</>}
          name="name"
          defaultValue={values.name}
          error={errors?.name}
          maxLength={200}
          autoComplete="off"
        />
      </FieldColumn>
      <FieldColumn size="medium">
        <KernFormInput
          key={`email-${key}`}
          id="email"
          label="E‑Mail-Adresse"
          type="email"
          defaultValue={values.email}
          error={errors?.email}
          name="email"
          autoComplete="off"
        />
      </FieldColumn>
      <FieldColumn size="medium">
        <CourtSelect
          key={`court-${key}`}
          id="court"
          name={COURT_FIELD}
          label="Gericht"
          labelNote={mode.kind === "admin" ? optional : undefined}
          groups={groups}
          defaultValue={values.courtCode || null}
          error={errors?.court}
          hint={mode.kind === "admin" ? courtHints.admin : undefined}
        />
      </FieldColumn>
    </>
  );
}
