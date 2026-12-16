import { CourtSelect } from "~/components/shared/CourtSelect";
import { FieldColumn } from "~/components/shared/FormLayout";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";
import type { CourtGroup } from "~/core/domain/court/court";
import type { CourtSearch } from "~/core/domain/court/court-search";
import { COURT_FIELD } from "~/lib/web/court-form";
import type { NewUserKind } from "~/lib/web/paths";

// The fields of the pages that add a judge or an administrator. The server reads them in
// user-form.server.ts.

export const userFormMessages = {
  name: "Geben Sie einen Namen mit höchstens 200 Zeichen an",
  emailRequired: "Geben Sie eine E‑Mail-Adresse an",
  emailInvalid: "Geben Sie eine gültige E‑Mail-Adresse an",
};

export const userFormHeadings: Record<NewUserKind, string> = {
  richter: "Geben Sie die Daten der Person an",
  admin: "Geben Sie die Daten der Administrationsperson an",
};

// What the form holds, as typed.
export type UserFormValues = { name: string; email: string; courtCode: string };

export type UserFormErrors = { name?: string; email?: string; court?: string };

export function UserFields({
  kind,
  values,
  errors,
  groups,
  search,
}: Readonly<{
  kind: NewUserKind;
  values: UserFormValues;
  errors?: UserFormErrors;
  groups: readonly CourtGroup[];
  search?: CourtSearch;
}>) {
  // Remounts the fields when a rejected submit brings back what was typed.
  const key = JSON.stringify(values);
  return (
    <>
      <FieldColumn size="medium">
        <KernFormInput
          key={`name-${key}`}
          id="name"
          label={
            <>
              Name <span className="admin__optional">- Optional</span>
            </>
          }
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
          name="email"
          type="email"
          defaultValue={values.email}
          error={errors?.email}
          autoComplete="off"
        />
      </FieldColumn>
      {kind === "richter" && (
        <FieldColumn size="medium">
          <CourtSelect
            id="court"
            name={COURT_FIELD}
            label="Gericht"
            groups={groups}
            defaultValue={values.courtCode || null}
            search={search}
            error={errors?.court}
          />
        </FieldColumn>
      )}
    </>
  );
}
