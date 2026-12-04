import { Link, useLoaderData } from "react-router";

import { requireAdmin } from "~/adapters/session/session";
import { listUsers } from "~/adapters/users/users.server";
import { AppShell } from "~/components/shared/AppShell";
import { DefaultPage } from "~/components/shared/DefaultPage";
import { KernAlert } from "~/components/shared/kern/KernAlert";
import { KernBadge } from "~/components/shared/kern/KernBadge";
import { KernBody } from "~/components/shared/kern/KernBody";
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
import { courtName } from "~/core/domain/court/court";
import { ADMIN_DOMAINS_PATH, adminUserPath, NEW_ITEM, ADMIN_USERS_PATH } from "~/lib/web/paths";

import { SAVED } from "./saved";
import { roleLabels } from "./user-form";

import "./users.css";

export async function loader({ request }: { request: Request }) {
  const user = await requireAdmin(request);
  const users = await listUsers();
  return {
    user,
    saved: new URL(request.url).searchParams.has(SAVED),
    users: users.map(({ courtCode, ...entry }) => ({
      ...entry,
      court: courtName(courtCode) ?? null,
    })),
  };
}

export default function AdminUsersRoute() {
  const { user, users, saved } = useLoaderData<typeof loader>();
  return (
    <AppShell breadcrumbs={[{ label: "Benutzerverwaltung" }]} user={user}>
      <DefaultPage>
        <KernStack gap="md" align="start">
          <KernHeading size="large" level={1} className="kern-m-none">
            Benutzerverwaltung
          </KernHeading>
          <KernBody className="kern-m-none">
            Hinterlegte E‑Mail-Adressen und Adressen{" "}
            <Link className="kern-link" to={ADMIN_DOMAINS_PATH}>
              freigegebener Domains
            </Link>{" "}
            können sich anmelden. Personen mit der Rolle Richter brauchen ein Gericht.
          </KernBody>
          {saved && <KernAlert type="success" title="Gespeichert" />}
          <KernLinkButton to={`${ADMIN_USERS_PATH}/${NEW_ITEM}`}>
            <KernIcon name="add" />
            <KernLabel>Person hinzufügen</KernLabel>
          </KernLinkButton>
          <KernTable caption="Benutzer" hideCaption className="admin-table kern-w-full">
            <KernTableHead>
              <KernRow>
                <KernColumn>E‑Mail-Adresse</KernColumn>
                <KernColumn>Name</KernColumn>
                <KernColumn>Rollen</KernColumn>
                <KernColumn>Gericht</KernColumn>
                <KernColumn variant="action">Aktionen</KernColumn>
              </KernRow>
            </KernTableHead>
            <KernTableBody>
              {users.map((entry) => (
                <KernRow key={entry.id}>
                  <KernCell>
                    {entry.email}
                    {entry.id === user.id && " (Sie)"}
                  </KernCell>
                  <KernCell>{entry.name}</KernCell>
                  <KernCell>{entry.roles.map((role) => roleLabels[role]).join(", ")}</KernCell>
                  <KernCell>
                    {entry.court ??
                      (entry.roles.includes("richter") ? (
                        <KernBadge type="warning">Gericht fehlt</KernBadge>
                      ) : (
                        "–"
                      ))}
                  </KernCell>
                  <KernCell variant="action">
                    <KernLinkButton
                      style="tertiary"
                      to={adminUserPath(entry.id)}
                      aria-label={`${entry.email} bearbeiten`}
                    >
                      <KernIcon name="edit" />
                    </KernLinkButton>
                  </KernCell>
                </KernRow>
              ))}
            </KernTableBody>
          </KernTable>
        </KernStack>
      </DefaultPage>
    </AppShell>
  );
}
