import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireAdmin } from "~/adapters/session/session";
import { AllowedDomainError, insertAllowedDomain } from "~/adapters/users/allowed-domains.server";
import { AppShell } from "~/components/shared/AppShell";
import { CourtSelect } from "~/components/shared/CourtSelect";
import { FlowPage } from "~/components/shared/FlowPage";
import { FieldColumn, FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { AllowedDomainSchema } from "~/core/domain/allowed-domain";
import { courtGroups } from "~/core/domain/court/court";
import { getDb } from "~/database/database";
import { parseCourtField } from "~/lib/web/court-field";
import { COURT_FIELD } from "~/lib/web/court-form";
import { ADMIN_DOMAINS_PATH } from "~/lib/web/paths";

import { SAVED } from "./saved";

const domainMessages = {
  invalid: "Geben Sie eine gültige Domain ein, zum Beispiel example.com.",
};

export async function loader({ request }: { request: Request }) {
  const user = await requireAdmin(request);
  return { user, groups: courtGroups };
}

type ActionResult = {
  domain: string;
  courtCode: string;
  errors: { domain?: string; court?: string };
  // A problem that belongs to no field, such as a domain that is already there.
  error?: string;
};

export async function action({ request }: { request: Request }) {
  const actor = await requireAdmin(request);
  const formData = await request.formData();
  const domain = String(formData.get("domain") ?? "");
  const courtCode = String(formData.get(COURT_FIELD) ?? "");
  const parsedDomain = AllowedDomainSchema.safeParse(domain);
  const court = parseCourtField(courtCode, { required: true });
  const rejected = (result: Omit<ActionResult, "domain" | "courtCode">) =>
    data({ domain, courtCode, ...result } satisfies ActionResult, { status: 400 });
  if (!parsedDomain.success || court.problem !== undefined || court.code === null) {
    return rejected({
      errors: {
        domain: parsedDomain.success ? undefined : domainMessages.invalid,
        court: court.problem,
      },
    });
  }
  try {
    await insertAllowedDomain(getDb(), actor.id, {
      domain: parsedDomain.data,
      courtCode: court.code,
    });
  } catch (error) {
    if (error instanceof AllowedDomainError) return rejected({ errors: {}, error: error.message });
    throw error;
  }
  return redirect(`${ADMIN_DOMAINS_PATH}?${SAVED}`);
}

export default function NewDomain() {
  const { user, groups } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  return (
    <AppShell
      user={user}
      breadcrumbs={[
        { label: "Freigegebene Domains", href: ADMIN_DOMAINS_PATH },
        { label: "Domain hinzufügen" },
      ]}
    >
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          <KernHeading size="large" level={1}>
            Wie lautet die Domain?
          </KernHeading>
          {result?.error && (
            <KernAlert type="error" title="Domain nicht hinzugefügt" message={result.error} />
          )}
          <FieldColumn size="medium">
            <KernFormInput
              key={`domain-${result?.domain ?? ""}`}
              id="domain"
              label="Domain"
              hint="Beispiel: court-x.example.com"
              name="domain"
              defaultValue={result?.domain ?? ""}
              error={result?.errors.domain}
              autoComplete="off"
            />
          </FieldColumn>
          <FieldColumn size="medium">
            <CourtSelect
              id="court"
              name={COURT_FIELD}
              label="Gericht"
              hint="Personen, die sich über diese Domain neu anmelden, erhalten dieses Gericht."
              groups={groups}
              defaultValue={result?.courtCode || null}
              emptyLabel="Bitte auswählen"
              error={result?.errors.court}
            />
          </FieldColumn>
          <FormActions>
            <KernLinkButton style="secondary" to={ADMIN_DOMAINS_PATH}>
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
