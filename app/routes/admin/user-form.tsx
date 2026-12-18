import { CourtSelect } from "~/components/shared/CourtSelect";
import { FieldColumn } from "~/components/shared/FormLayout";
import { KernFormCheck } from "~/components/shared/kern/KernFormCheck";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";
import type { CourtGroup } from "~/core/domain/court/court";
import { COURT_FIELD } from "~/lib/web/court-form";
import type { NewUserKind } from "~/lib/web/paths";

// The fields of the pages that add a judge or an administrator, and of the page that edits a
// person. The server reads them in user-form.server.ts. The court makes a person a judge: a judge
// always has one, an administrator only when they are a judge too.

export const ADMIN_FIELD = "admin";

export const userFormMessages = {
  name: "Geben Sie einen Namen mit höchstens 200 Zeichen an",
  emailRequired: "Geben Sie eine E‑Mail-Adresse an",
  emailInvalid: "Geben Sie eine gültige E‑Mail-Adresse an",
  noRole: "Wählen Sie ein Gericht aus oder machen Sie die Person zum Admin",
  ownAdmin: "Sie können sich die Rolle Admin nicht selbst entziehen.",
};

export const userFormHeadings: Record<NewUserKind | "edit", string> = {
  richter: "Geben Sie die Daten der Person an",
  admin: "Geben Sie die Daten der Administrationsperson an",
  edit: "Person bearbeiten",
};

export const courtHints = {
  // Adding an administrator: the court is optional.
  admin: "Mit einem Gericht ist die Person auch Richter:in und kann Terminanfragen erstellen.",
  // Editing: without a court the person needs the role admin.
  edit: "Mit einem Gericht ist die Person Richter:in und kann Terminanfragen erstellen. Ohne Gericht braucht sie die Rolle Admin.",
};

// What the form holds, as typed.
export type UserFormValues = { name: string; email: string; courtCode: string; admin: boolean };

export type UserFormErrors = { name?: string; email?: string; court?: string; admin?: string };

// Which form it is: adding a judge, adding an administrator, or editing a person. Editing someone
// who is the signed-in administrator themselves keeps the role admin.
export type UserFormMode = { kind: NewUserKind } | { kind: "edit"; self: boolean };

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
  const editing = mode.kind === "edit";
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
        {/* The person signs in with their address, so the edit page shows it without changing it. */}
        <KernFormInput
          key={`email-${key}`}
          id="email"
          label="E‑Mail-Adresse"
          type="email"
          defaultValue={values.email}
          error={errors?.email}
          autoComplete="off"
          {...(editing ? { readOnly: true } : { name: "email" })}
        />
      </FieldColumn>
      {mode.kind === "edit" && (
        <FieldColumn size="medium">
          <KernFormCheck
            key={`admin-${key}`}
            id="admin"
            type="checkbox"
            name={ADMIN_FIELD}
            value="on"
            label="Admin"
            defaultChecked={values.admin}
            disabled={mode.self}
            aria-describedby={mode.self ? "admin-hint" : undefined}
          />
          {mode.self && (
            <p id="admin-hint" className="kern-hint">
              {userFormMessages.ownAdmin}
            </p>
          )}
        </FieldColumn>
      )}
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
          hint={mode.kind === "richter" ? undefined : courtHints[mode.kind]}
        />
      </FieldColumn>
    </>
  );
}
