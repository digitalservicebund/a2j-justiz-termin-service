import type { AuthUser } from "~/core/domain/user";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./users";
import AdminUsers from "./users";

export const admin: AuthUser = {
  id: "kitchen-sink-admin",
  name: "Admin A",
  email: "admin.a@example.com",
  roles: ["admin"],
};

// Fake courts, so the dropdowns of the administration show no real court names.
export const courtGroups = [
  {
    label: "Bundesland X",
    courts: [
      { code: "X1001", name: "Court X" },
      { code: "X1002", name: "Court Y" },
    ],
  },
  { label: "Bundesland Z", courts: [{ code: "Z1001", name: "Court Z" }] },
];

// Differences of the page from the design, which shows one page "Administration" for persons and
// domains, with a table and a separate page for adding a person.
export const adminLayout =
  "Eigene Seiten für Benutzer und Domains statt einer Seite „Administration“ mit den Abschnitten „Personen“ und „Domains“; ohne Seitenleiste";

const usersLayout = `${adminLayout}; Überschrift „Benutzerverwaltung“ statt „Personen“ mit anderem Einleitungstext; Tabelle mit den zusätzlichen Spalten „Rollen“ und „Gericht“ (Markierung „Gericht fehlt“ für Richter ohne Gericht); Bearbeiten-Symbol zu eigener Seite statt Löschen-Symbol, gelöscht wird auf der Seite der Person; ohne Sortieren und Filter`;

const team = [
  { id: admin.id, name: admin.name, email: admin.email, roles: admin.roles, court: null },
  {
    id: "user-b",
    name: "Admin B",
    email: "admin.b@example.com",
    roles: ["admin" as const, "richter" as const],
    court: "Court Y",
  },
  { id: judge.id, name: judge.name, email: judge.email, roles: judge.roles, court: "Court X" },
  {
    id: "user-c",
    name: "Judge C",
    email: "judge.c@example.com",
    roles: ["richter" as const],
    court: "Court Z",
  },
];

export const adminUsersEntry = kitchenSinkEntry<typeof route>({
  id: "benutzerverwaltung",
  title: "Benutzerverwaltung",
  path: "/admin/users",
  figma: figma("2672-106834"),
  Component: AdminUsers,
  states: {
    "nur-ich": {
      title: "Nur eigenes Konto",
      figma: figma("2833-291977"),
      status: {
        kind: "differs",
        reason: `${usersLayout}; im Design eine leere Tabelle („Keine Person mit dieser Rolle gefunden.“), die App zeigt immer das eigene Konto`,
      },
      loaderData: { user: admin, saved: false, users: [team[0]!] },
    },
    liste: {
      title: "Mehrere Benutzer",
      status: { kind: "differs", reason: usersLayout },
      loaderData: { user: admin, saved: false, users: team },
    },
    "gericht-fehlt": {
      title: "Richter ohne Gericht",
      status: { kind: "needs-design" },
      loaderData: {
        user: admin,
        saved: false,
        users: [
          ...team,
          {
            id: "user-d",
            name: "Judge D",
            email: "judge.d@example.com",
            roles: ["richter" as const],
            court: null,
          },
        ],
      },
    },
    gespeichert: {
      title: "Gespeichert",
      status: { kind: "needs-design" },
      loaderData: { user: admin, saved: true, users: team },
    },
  },
});
