import { data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireAdmin } from "~/adapters/session/session";
import {
  AllowedDomainError,
  getAllowedDomain,
  setAllowedDomainCourt,
} from "~/adapters/users/allowed-domains.server";
import { AppShell } from "~/components/shared/AppShell";
import { CourtSelect } from "~/components/shared/CourtSelect";
import { FlowPage } from "~/components/shared/FlowPage";
import { FieldColumn, FormActions, FormStack } from "~/components/shared/FormLayout";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import { AllowedDomainSchema } from "~/core/domain/allowed-domain";
import { courtGroups } from "~/core/domain/court/court";
import { getDb } from "~/database/database";
import { parseCourtField } from "~/lib/web/court-field";
import { COURT_FIELD } from "~/lib/web/court-form";
import { ADMIN_DOMAINS_PATH } from "~/lib/web/paths";
import { notFound } from "~/lib/web/responses";

import { SAVED } from "./saved";

type Params = { params: { domain?: string } };

async function load(request: Request, { params }: Params) {
  const user = await requireAdmin(request);
  const domain = AllowedDomainSchema.safeParse(params.domain);
  const row = domain.success ? await getAllowedDomain(getDb(), domain.data) : undefined;
  if (!row) throw notFound();
  return { user, row };
}

export async function loader({ request, params }: { request: Request } & Params) {
  const { user, row } = await load(request, { params });
  return { user, domain: row.domain, courtCode: row.courtCode, groups: courtGroups };
}

type ActionResult = { courtCode: string; error?: string; formError?: string };

// Changes the court that new users of the domain get. Users who signed up already keep theirs.
// The court is required, so a court once assigned cannot be cleared.
export async function action({ request, params }: { request: Request } & Params) {
  const { user, row } = await load(request, { params });
  const courtCode = String((await request.formData()).get(COURT_FIELD) ?? "");
  const court = parseCourtField(courtCode, { required: true });
  if (court.problem !== undefined || court.code === null) {
    return data({ courtCode, error: court.problem } satisfies ActionResult, { status: 400 });
  }
  try {
    await setAllowedDomainCourt(getDb(), user.id, { domain: row.domain, courtCode: court.code });
  } catch (error) {
    if (error instanceof AllowedDomainError) {
      return data({ courtCode, formError: error.message } satisfies ActionResult, { status: 400 });
    }
    throw error;
  }
  return redirect(`${ADMIN_DOMAINS_PATH}?${SAVED}`);
}

export default function EditDomain() {
  const { user, domain, courtCode, groups } = useLoaderData<typeof loader>();
  const result: ActionResult | undefined = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  return (
    <AppShell
      user={user}
      breadcrumbs={[
        { label: "Freigegebene Domains", href: ADMIN_DOMAINS_PATH },
        { label: "Gericht der Domain" },
      ]}
    >
      <FlowPage width="content" spacing="form">
        <FormStack method="post" noValidate>
          <KernStack gap="xs">
            <KernBody className="kern-m-none" size="small" bold>
              {domain}
            </KernBody>
            <KernHeading size="large" level={1} className="kern-m-none">
              Welches Gericht gilt für die Domain?
            </KernHeading>
          </KernStack>
          {result?.formError && (
            <KernAlert type="error" title="Änderung nicht möglich" message={result.formError} />
          )}
          {!courtCode && (
            <KernAlert
              type="warning"
              title="Gericht fehlt"
              message="Solange die Domain kein Gericht hat, kann sich niemand über sie neu anmelden."
            />
          )}
          <FieldColumn size="medium">
            <CourtSelect
              id="court"
              name={COURT_FIELD}
              label="Gericht"
              hint="Gilt nur für Personen, die sich künftig über die Domain neu anmelden. Bestehende Konten behalten ihr Gericht."
              groups={groups}
              // What the admin just submitted wins over the saved court.
              defaultValue={(result?.courtCode ?? courtCode) || null}
              // Once the domain has a court, it can be changed but not cleared.
              emptyLabel={courtCode ? undefined : "Bitte auswählen"}
              error={result?.error}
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
