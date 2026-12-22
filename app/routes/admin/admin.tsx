import { Form, redirect, useLoaderData, useSubmit } from "react-router";

import { requireAdmin } from "~/adapters/session/session";
import {
  AllowedDomainError,
  deleteAllowedDomain,
  listAllowedDomains,
} from "~/adapters/users/allowed-domains.server";
import { deleteUser, listUsers, UserManagementError } from "~/adapters/users/users.server";
import { AppShell } from "~/components/shared/AppShell";
import { ConfirmDeleteButton } from "~/components/shared/ConfirmDeleteButton";
import { EmptyState } from "~/components/shared/EmptyState";
import { KernBody } from "~/components/shared/kern/KernBody";
import { KernCluster } from "~/components/shared/kern/KernCluster";
import { KernFormSelect } from "~/components/shared/kern/KernFormSelect";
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
import { SidebarPage } from "~/components/shared/SidebarPage";
import { AllowedDomainSchema } from "~/core/domain/allowed-domain";
import { courtName, TESTGERICHT } from "~/core/domain/court/court";
import { getDb } from "~/database/database";
import { ADMIN_PATH, editUserPath, NEW_DOMAIN_PATH, newUserPath } from "~/lib/web/paths";
import { badRequest } from "~/lib/web/responses";

import {
  COURT_FILTER,
  courtFilterOptions,
  domainSortOptions,
  filterUsers,
  DOMAIN_SORT,
  parseListOptions,
  ROLE_FILTER,
  roleFilterOptions,
  rolesOf,
  roleLabels,
  roleText,
  sortDomains,
  sortUsers,
  USER_SORT,
  userSortOptions,
  type ListOptions,
} from "./admin-lists";
import { breakableAddress } from "./breakable-address";
import { domainDialogId, personDialogId } from "./dialog-ids";

import "./admin.css";

const INTENT = "intent";
const DELETE_USER = "delete-user";
const DELETE_DOMAIN = "delete-domain";

export async function loader({ request }: { request: Request }) {
  const user = await requireAdmin(request);
  const options = parseListOptions(new URL(request.url).searchParams);
  const [users, domains] = await Promise.all([listUsers(), listAllowedDomains(getDb())]);
  return {
    user,
    options,
    // Without anyone at all the page offers no filter, sorting or table, only the buttons to add.
    hasUsers: users.length > 0,
    // Sorted by the name of the court, as shown, so the filter needs the code first.
    users: sortUsers(
      filterUsers(
        users.map(({ roles, ...entry }) => ({ ...entry, roles: rolesOf(roles) })),
        options,
        TESTGERICHT.code,
      ).map(({ courtCode, ...entry }) => ({ ...entry, court: courtName(courtCode) ?? null })),
      options.userSort,
    ),
    domains: sortDomains(
      domains.map(({ domain, courtCode }) => ({ domain, court: courtName(courtCode) ?? null })),
      options.domainSort,
    ),
  };
}

// Deletes a user or a domain at once, as the trash icons say, and shows the page again with the
// same sorting and filter. Something already deleted by someone else is simply gone.
export async function action({ request }: { request: Request }) {
  const actor = await requireAdmin(request);
  const form = await request.formData();
  const intent = form.get(INTENT);
  try {
    if (intent === DELETE_USER) {
      const id = form.get("userId");
      if (typeof id !== "string" || id === "" || id === actor.id) throw badRequest();
      await deleteUser(getDb(), actor.id, id);
    } else if (intent === DELETE_DOMAIN) {
      const domain = AllowedDomainSchema.safeParse(form.get("domain"));
      if (!domain.success) throw badRequest();
      await deleteAllowedDomain(getDb(), actor.id, domain.data);
    } else {
      throw badRequest();
    }
  } catch (error) {
    if (!(error instanceof UserManagementError) && !(error instanceof AllowedDomainError)) {
      throw error;
    }
  }
  // The router adds the base path itself, so the redirect names the route's own path.
  return redirect(`${ADMIN_PATH}${new URL(request.url).search}`);
}

export default function AdminRoute() {
  const { user, options, hasUsers, users, domains } = useLoaderData<typeof loader>();
  return (
    <AppShell breadcrumbs={[{ label: "Administration" }]} user={user}>
      <SidebarPage current="admin" user={user} spacing="roomy">
        <h1 className="kern-sr-only">Administration</h1>
        <KernStack gap="xl" align="stretch" className="admin">
          <section aria-labelledby="personen" className="admin__section">
            <KernStack gap="md" align="stretch">
              <KernStack gap="xs" align="start">
                <KernHeading size="large" level={2} id="personen" className="kern-m-none">
                  Personen
                </KernHeading>
                <KernBody className="kern-m-none">Personen können beide Rollen haben.</KernBody>
              </KernStack>
              <KernCluster gap="md">
                <KernLinkButton to={newUserPath("richter")}>
                  <KernIcon name="add" />
                  <KernLabel>Richter:in hinzufügen</KernLabel>
                </KernLinkButton>
                <KernLinkButton style="secondary" to={newUserPath("admin")}>
                  <KernIcon name="add" />
                  <KernLabel>Admin hinzufügen</KernLabel>
                </KernLinkButton>
              </KernCluster>
              {/* Without anyone at all there is nothing to filter or sort: a grey block says so in
                  place of the table. When the filter matches no one, the filter stays so it can be
                  changed, and the block stands in for the table. */}
              {hasUsers ? (
                <>
                  <ListOptionsForm
                    label="Personen sortieren und filtern"
                    options={options}
                    keep={[DOMAIN_SORT]}
                  >
                    <KernFormSelect
                      id="personen-rolle"
                      label="Rolle"
                      name={ROLE_FILTER}
                      defaultValue={options.role}
                    >
                      {roleFilterOptions.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </KernFormSelect>
                    <KernFormSelect
                      id="personen-gericht"
                      label="Gericht"
                      name={COURT_FILTER}
                      defaultValue={options.court}
                    >
                      {courtFilterOptions.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </KernFormSelect>
                    <KernFormSelect
                      id="personen-sortieren"
                      label="Sortieren"
                      name={USER_SORT}
                      defaultValue={options.userSort}
                    >
                      {userSortOptions.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </KernFormSelect>
                  </ListOptionsForm>
                  {users.length === 0 ? (
                    <EmptyState>Keine Person für diese Auswahl gefunden.</EmptyState>
                  ) : (
                    <div className="admin-table-scroll">
                      <KernTable
                        caption="Personen"
                        hideCaption
                        striped
                        className="admin-table kern-w-full"
                      >
                        <KernTableHead>
                          <KernRow>
                            <KernColumn>Name</KernColumn>
                            <KernColumn>E‑Mail-Adresse</KernColumn>
                            <KernColumn>Rolle</KernColumn>
                            <KernColumn>Gericht</KernColumn>
                            <KernColumn variant="action">Aktionen</KernColumn>
                          </KernRow>
                        </KernTableHead>
                        <KernTableBody>
                          {users.map((entry) => (
                            <KernRow key={entry.id}>
                              <KernCell>
                                {entry.id === user.id
                                  ? [entry.name, "(Sie)"].filter(Boolean).join(" ")
                                  : entry.name || "–"}
                              </KernCell>
                              <KernCell>{breakableAddress(entry.email)}</KernCell>
                              <KernCell>{roleText(entry.roles)}</KernCell>
                              <KernCell>{entry.court ?? "–"}</KernCell>
                              <KernCell variant="action">
                                <KernLinkButton
                                  style="secondary"
                                  className="kern-btn--x-small"
                                  to={editUserPath(entry.id)}
                                  aria-label={`${entry.email} bearbeiten`}
                                >
                                  <KernIcon name="edit" />
                                </KernLinkButton>
                                {entry.id !== user.id && (
                                  <ConfirmDeleteButton
                                    id={personDialogId(entry.id)}
                                    label={`${entry.email} entfernen`}
                                    title="Person löschen?"
                                    message={`${entry.email} verliert den Zugang. Die Terminanfragen der Person werden ebenfalls gelöscht. Dies kann nicht rückgängig gemacht werden.`}
                                    fields={{ [INTENT]: DELETE_USER, userId: entry.id }}
                                  />
                                )}
                              </KernCell>
                            </KernRow>
                          ))}
                        </KernTableBody>
                      </KernTable>
                    </div>
                  )}
                </>
              ) : (
                <EmptyState>Sie haben keine Personen hinzugefügt.</EmptyState>
              )}
            </KernStack>
          </section>

          <section aria-labelledby="domains" className="admin__section">
            <KernStack gap="md" align="stretch">
              <KernStack gap="xs" align="start">
                <KernHeading size="large" level={2} id="domains" className="kern-m-none">
                  Domains
                </KernHeading>
                <KernBody className="kern-m-none">
                  Allen Domains wird automatisch die Rolle „Richter:in“ zugewiesen.
                </KernBody>
              </KernStack>
              <KernCluster gap="md">
                <KernLinkButton to={NEW_DOMAIN_PATH}>
                  <KernIcon name="add" />
                  <KernLabel>Domain hinzufügen</KernLabel>
                </KernLinkButton>
              </KernCluster>
              {/* Without domains there is nothing to sort: a grey block says so in place of the
                  table. */}
              {domains.length > 0 ? (
                <>
                  <ListOptionsForm
                    label="Domains sortieren"
                    options={options}
                    keep={[USER_SORT, ROLE_FILTER, COURT_FILTER]}
                  >
                    <KernFormSelect
                      id="domains-sortieren"
                      label="Sortieren"
                      name={DOMAIN_SORT}
                      defaultValue={options.domainSort}
                    >
                      {domainSortOptions.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </KernFormSelect>
                  </ListOptionsForm>
                  <div className="admin-table-scroll">
                    <KernTable
                      caption="Domains"
                      hideCaption
                      striped
                      className="admin-table kern-w-full"
                    >
                      <KernTableHead>
                        <KernRow>
                          <KernColumn>Domain</KernColumn>
                          <KernColumn>Rolle</KernColumn>
                          <KernColumn>Gericht</KernColumn>
                          <KernColumn variant="action">Aktionen</KernColumn>
                        </KernRow>
                      </KernTableHead>
                      <KernTableBody>
                        {domains.map(({ domain, court }) => (
                          <KernRow key={domain}>
                            <KernCell>{breakableAddress(domain)}</KernCell>
                            {/* Everyone who signs up through a domain becomes a judge. */}
                            <KernCell>{roleLabels.richter}</KernCell>
                            <KernCell>{court ?? "–"}</KernCell>
                            <KernCell variant="action">
                              <ConfirmDeleteButton
                                id={domainDialogId(domain)}
                                label={`${domain} entfernen`}
                                title="Domain löschen?"
                                message={`Personen mit einer E‑Mail-Adresse bei ${domain} können sich nicht mehr neu anmelden. Bestehende Zugänge bleiben erhalten.`}
                                fields={{ [INTENT]: DELETE_DOMAIN, domain }}
                              />
                            </KernCell>
                          </KernRow>
                        ))}
                      </KernTableBody>
                    </KernTable>
                  </div>
                </>
              ) : (
                <EmptyState>Sie haben keine Domains hinzugefügt.</EmptyState>
              )}
            </KernStack>
          </section>
        </KernStack>
      </SidebarPage>
    </AppShell>
  );
}

// The selects of one table, which apply as soon as one changes. A GET form, so the choice stays in
// the address; it carries the choice of the other table along. The administration expects
// JavaScript, so there is no button to apply them. The table updates in place and the focus stays
// on the select, so the change is no change of context. It is a search landmark, named by the
// label, so screen readers find the options of each table.
function ListOptionsForm({
  label,
  options,
  keep,
  children,
}: Readonly<{
  label: string;
  options: ListOptions;
  keep: ReadonlyArray<keyof typeof listParams>;
  children: React.ReactNode;
}>) {
  const submit = useSubmit();
  return (
    <search aria-label={label}>
      <Form
        method="get"
        className="admin__list-options"
        preventScrollReset
        onChange={(event) =>
          submit(event.currentTarget, { preventScrollReset: true, replace: true })
        }
      >
        {keep.map((param) => (
          <input key={param} type="hidden" name={param} value={listParams[param](options)} />
        ))}
        {children}
      </Form>
    </search>
  );
}

const listParams = {
  [USER_SORT]: (options: ListOptions) => options.userSort,
  [ROLE_FILTER]: (options: ListOptions) => options.role,
  [COURT_FILTER]: (options: ListOptions) => options.court,
  [DOMAIN_SORT]: (options: ListOptions) => options.domainSort,
};
