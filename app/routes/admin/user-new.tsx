import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireAdmin } from "~/adapters/session/session";
import { signupCourtOf } from "~/adapters/users/allowed-domains.server";
import { insertUser, UserManagementError } from "~/adapters/users/users.server";
import { AppShell } from "~/components/shared/AppShell";
import { FlowPage } from "~/components/shared/FlowPage";
import { FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { emailDomain } from "~/core/domain/allowed-domain";
import { courtGroups, courtName } from "~/core/domain/court/court";
import { getDb } from "~/database/database";
import { ADMIN_USERS_PATH } from "~/lib/web/paths";

import { SAVED } from "./saved";
import { UserFields, type UserFormErrors, type UserFormValues } from "./user-form";
import { parseUserForm } from "./user-form.server";

const newUserBreadcrumbs = [
  { label: "Benutzerverwaltung", href: ADMIN_USERS_PATH },
  { label: "Person hinzufügen" },
];

const emptyUser: UserFormValues = { name: "", email: "", roles: ["richter"], courtCode: "" };

export async function loader({ request }: { request: Request }) {
  const user = await requireAdmin(request);
  return { user, groups: courtGroups };
}

type ActionResult = {
  values: UserFormValues;
  errors: UserFormErrors;
  // A problem that belongs to no field, such as an address that is already there.
  error?: string;
  // The court of the address's domain was put into the empty court field, for the admin to check.
  prefilled?: { domain: string; court: string };
};

const rejected = (result: ActionResult) => data(result, { status: 400 });

export async function action({ request }: { request: Request }) {
  const actor = await requireAdmin(request);
  const parsed = parseUserForm(await request.formData(), { withEmail: true });
  const { values } = parsed;

  // A judge without a court picked gets the court of the domain proposed. The admin confirms it
  // with a second submit, so no court is ever saved that nobody saw.
  if (parsed.errors?.court && values.courtCode === "" && !parsed.errors.email) {
    const email = values.email.trim().toLowerCase();
    const domainCourt = await signupCourtOf(getDb(), email);
    if (domainCourt) {
      return rejected({
        values: { ...values, courtCode: domainCourt },
        errors: { ...parsed.errors, court: undefined },
        prefilled: { domain: emailDomain(email), court: courtName(domainCourt) ?? domainCourt },
      });
    }
  }
  if (parsed.errors) return rejected({ values, errors: parsed.errors });

  try {
    await insertUser(getDb(), actor.id, parsed.user);
  } catch (error) {
    if (error instanceof UserManagementError) {
      return rejected({ values, errors: {}, error: error.message });
    }
    throw error;
  }
  return redirect(`${ADMIN_USERS_PATH}?${SAVED}`);
}

export default function NewUser() {
  const { user, groups } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  const prefilled = result?.prefilled;

  return (
    <AppShell user={user} breadcrumbs={newUserBreadcrumbs}>
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          <KernHeading size="large" level={1}>
            Person hinzufügen
          </KernHeading>
          {result?.error && (
            <KernAlert type="error" title="Person nicht hinzugefügt" message={result.error} />
          )}
          {prefilled && (
            <KernAlert
              type="info"
              title="Gericht der Domain vorausgewählt"
              message={`Für ${prefilled.domain} ist das Gericht „${prefilled.court}“ hinterlegt. Prüfen Sie es und speichern Sie erneut.`}
            />
          )}
          <UserFields
            values={result?.values ?? emptyUser}
            errors={result?.errors}
            groups={groups}
            withEmail
            courtHint="Pflichtfeld für die Rolle Richter. Ohne Auswahl schlagen wir das Gericht der Domain der E‑Mail-Adresse vor, wenn eines hinterlegt ist."
          />
          <FormActions>
            <KernLinkButton style="secondary" to={ADMIN_USERS_PATH}>
              <KernLabel>Abbrechen</KernLabel>
            </KernLinkButton>
            <KernButton type="submit" disabled={pending}>
              Speichern
            </KernButton>
          </FormActions>
        </FormStack>
      </FlowPage>
    </AppShell>
  );
}
