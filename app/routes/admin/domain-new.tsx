import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireAdmin } from "~/adapters/session/session";
import { DuplicateDomainError, insertAllowedDomain } from "~/adapters/users/allowed-domains.server";
import { AppShell } from "~/components/shared/AppShell";
import { CourtSelect } from "~/components/shared/CourtSelect";
import { FlowPage } from "~/components/shared/FlowPage";
import { FieldColumn, FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernFormInput } from "~/components/shared/kern/KernFormInput";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { AllowedDomainSchema } from "~/core/domain/allowed-domain";
import { courtGroups } from "~/core/domain/court/court";
import type { CourtSearch } from "~/core/domain/court/court-search";
import { getDb } from "~/database/database";
import { parseCourtField, readCourtSearch } from "~/lib/web/court-field";
import { COURT_FIELD } from "~/lib/web/court-form";
import { ADMIN_PATH } from "~/lib/web/paths";

import "./admin.css";

const domainMessages = {
  required: "Geben Sie eine Domain an",
  invalid: "Geben Sie eine gültige Domain an",
};

export async function loader({ request }: { request: Request }) {
  const user = await requireAdmin(request);
  return { user, groups: courtGroups };
}

type ActionResult = {
  domain: string;
  courtCode: string;
  errors: { domain?: string; court?: string };
  search?: CourtSearch;
};

export async function action({ request }: { request: Request }) {
  const actor = await requireAdmin(request);
  const formData = await request.formData();
  const domain = String(formData.get("domain") ?? "");
  const courtCode = String(formData.get(COURT_FIELD) ?? "");
  // Without JavaScript the court is searched on the server first; the form comes back as typed.
  const search = readCourtSearch(formData);
  if (search) {
    const searched: ActionResult = { domain, courtCode, errors: {}, search };
    return searched;
  }
  const parsedDomain = AllowedDomainSchema.safeParse(domain);
  const court = parseCourtField(courtCode, { required: true });
  const rejected = (result: Omit<ActionResult, "domain" | "courtCode">) =>
    data({ domain, courtCode, ...result } satisfies ActionResult, { status: 400 });
  if (!parsedDomain.success || court.problem !== undefined || court.code === null) {
    return rejected({
      errors: {
        domain: parsedDomain.success
          ? undefined
          : domain.trim() === ""
            ? domainMessages.required
            : domainMessages.invalid,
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
    if (error instanceof DuplicateDomainError) {
      return rejected({ errors: { domain: error.message } });
    }
    throw error;
  }
  return redirect(ADMIN_PATH);
}

export default function NewDomain() {
  const { user, groups } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  return (
    <AppShell
      user={user}
      breadcrumbs={[{ label: "Administration", href: ADMIN_PATH }, { label: "Domain hinzufügen" }]}
    >
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          <KernHeading size="large" level={1}>
            Wie lautet die Domain?
          </KernHeading>
          <FieldColumn size="medium">
            <KernFormInput
              key={`domain-${result?.domain ?? ""}`}
              id="domain"
              label="Domain"
              hint="Beispiel: digitalservice.bund.de"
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
              groups={groups}
              defaultValue={result?.courtCode || null}
              search={result?.search}
              error={result?.errors.court}
            />
          </FieldColumn>
          <FormActions>
            <KernLinkButton style="secondary" to={ADMIN_PATH}>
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
