import { data, Form, Link, useActionData, useLoaderData, useNavigation } from "react-router";

import { requireAdmin } from "~/adapters/session/session";
import {
  AllowedDomainError,
  deleteAllowedDomain,
  listAllowedDomains,
} from "~/adapters/users/allowed-domains.server";
import { AppShell } from "~/components/shared/AppShell";
import { DefaultPage } from "~/components/shared/DefaultPage";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBadge } from "~/components/shared/kern/KernBadge";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernButton } from "~/components/shared/kern/KernButton";
import { KernCluster } from "~/components/shared/kern/KernCluster";
import { KernHeading } from "~/components/shared/kern/KernHeading";
import { KernIcon } from "~/components/shared/kern/KernIcon";
import { KernLabel } from "~/components/shared/kern/KernLabel";
import { KernLinkButton } from "~/components/shared/kern/KernLinkButton";
import { KernStack } from "~/components/shared/kern/KernStack";
import {
  KernCell,
  KernColumn,
  KernRow,
  KernTable,
  KernTableBody,
  KernTableHead,
} from "~/components/shared/kern/KernTable";
import { AllowedDomainSchema } from "~/core/domain/allowed-domain";
import { courtName } from "~/core/domain/court/court";
import { getDb } from "~/database/database";
import { ADMIN_DOMAINS_PATH, adminDomainPath, ADMIN_USERS_PATH, NEW_ITEM } from "~/lib/web/paths";

import { SAVED } from "./saved";

import "./users.css";

export async function loader({ request }: { request: Request }) {
  const user = await requireAdmin(request);
  const domains = await listAllowedDomains(getDb());
  return {
    user,
    saved: new URL(request.url).searchParams.has(SAVED),
    domains: domains.map(({ domain, courtCode }) => ({
      domain,
      court: courtName(courtCode) ?? null,
    })),
  };
}

// The list only removes domains; adding one and changing its court have pages of their own.
export async function action({ request }: { request: Request }) {
  const actor = await requireAdmin(request);
  const form = await request.formData();
  const domain = AllowedDomainSchema.safeParse(form.get("domain"));
  if (form.get("intent") !== "delete" || !domain.success) {
    return data({ error: "Bitte geben Sie eine gültige Domain ein, z. B. example.com." }, 400);
  }
  try {
    await deleteAllowedDomain(getDb(), actor.id, domain.data);
    return data({ success: "Die Liste der freigegebenen Domains wurde aktualisiert." });
  } catch (error) {
    if (error instanceof AllowedDomainError) {
      return data({ error: error.message }, 400);
    }
    throw error;
  }
}

export default function AdminDomainsRoute() {
  const { user, domains, saved } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== "idle";
  return (
    <AppShell breadcrumbs={[{ label: "Freigegebene Domains" }]} user={user}>
      <DefaultPage>
        <KernStack gap="md" align="start">
          <KernHeading size="large" level={1} className="kern-m-none">
            Freigegebene Domains
          </KernHeading>
          <KernBody className="kern-m-none">
            Wer sich mit einer E‑Mail-Adresse dieser Domains anmeldet, erhält automatisch ein Konto
            mit der Rolle Richter und dem Gericht der Domain. Über eine Domain ohne Gericht kann
            sich niemand neu anmelden. Ein anderes Gericht gilt nur für neue Konten; das Gericht
            bestehender Personen ändern Sie in der{" "}
            <Link className="kern-link" to={ADMIN_USERS_PATH}>
              Benutzerverwaltung
            </Link>
            . Subdomains müssen einzeln freigegeben werden. Das Entfernen einer Domain löscht keine
            bestehenden Konten.
          </KernBody>
          {result && "error" in result && (
            <KernAlert type="error" title="Änderung nicht möglich" message={result.error} />
          )}
          {((result && "success" in result) || (saved && !result)) && (
            <KernAlert type="success" title="Gespeichert" />
          )}
          <KernLinkButton to={`${ADMIN_DOMAINS_PATH}/${NEW_ITEM}`}>
            <KernIcon name="add" />
            <KernLabel>Domain hinzufügen</KernLabel>
          </KernLinkButton>
          <KernTable caption="Freigegebene Domains" hideCaption className="admin-table kern-w-full">
            <KernTableHead>
              <KernRow>
                <KernColumn>Domain</KernColumn>
                <KernColumn>Gericht</KernColumn>
                <KernColumn variant="action">Aktionen</KernColumn>
              </KernRow>
            </KernTableHead>
            <KernTableBody>
              {domains.length === 0 ? (
                <KernRow>
                  <KernCell colSpan={3}>Sie haben keine Domains hinzugefügt.</KernCell>
                </KernRow>
              ) : (
                domains.map(({ domain, court }) => (
                  <KernRow key={domain}>
                    <KernCell>{domain}</KernCell>
                    <KernCell>
                      {court ?? <KernBadge type="warning">Gericht fehlt</KernBadge>}
                    </KernCell>
                    <KernCell variant="action">
                      <Form method="post">
                        <input type="hidden" name="domain" value={domain} />
                        <KernCluster wrap={false} gap="sm" justify="end">
                          <KernLinkButton
                            style="tertiary"
                            to={adminDomainPath(domain)}
                            aria-label={`Gericht von ${domain} ändern`}
                          >
                            <KernIcon name="edit" />
                          </KernLinkButton>
                          <KernButton
                            type="submit"
                            name="intent"
                            value="delete"
                            style="tertiary"
                            disabled={pending}
                            aria-label={`${domain} entfernen`}
                          >
                            <KernIcon name="delete" />
                          </KernButton>
                        </KernCluster>
                      </Form>
                    </KernCell>
                  </KernRow>
                ))
              )}
            </KernTableBody>
          </KernTable>
        </KernStack>
      </DefaultPage>
    </AppShell>
  );
}
