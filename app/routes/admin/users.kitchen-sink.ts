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

// Differences of the page from the design, which shows one page "Administration" for persons and
// domains, with a table and a separate page for adding a person.
export const adminLayout =
  "Eigene Seiten für Benutzer und Domains statt einer Seite „Administration“ mit den Abschnitten „Personen“ und „Domains“; ohne Seitenleiste";

const usersLayout = `${adminLayout}; Überschrift „Benutzerverwaltung“ statt „Personen“ mit anderem Einleitungstext; Formular „Benutzer hinzufügen“ (Name, E‑Mail-Adresse, Rollen als Checkboxen) auf der Seite statt Button „Person hinzufügen“ zu eigener Seite; je Benutzer ein Formular mit Name, Rollen, „Speichern“ und „Benutzer löschen“ statt Tabelle mit Löschen-Symbol; ohne Sortieren und Filter`;

const team = [
  { id: admin.id, name: admin.name, email: admin.email, roles: admin.roles },
  { id: "user-b", name: "Admin B", email: "admin.b@example.com", roles: ["admin" as const] },
  { id: judge.id, name: judge.name, email: judge.email, roles: judge.roles },
  { id: "user-c", name: "Judge C", email: "judge.c@example.com", roles: ["richter" as const] },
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
      loaderData: { user: admin, users: [team[0]!] },
    },
    liste: {
      title: "Mehrere Benutzer",
      status: { kind: "differs", reason: usersLayout },
      loaderData: { user: admin, users: team },
    },
    fehler: {
      title: "Änderung nicht möglich",
      figma: figma("2833-292844"),
      status: {
        kind: "differs",
        reason: `${usersLayout}; eine Fehlermeldung als Alert über der Seite („Bitte prüfen Sie Name, E‑Mail-Adresse und Rolle.“) statt Meldungen an den Feldern E‑Mail-Adresse und Rolle`,
      },
      loaderData: { user: admin, users: team },
      actionData: { error: "Bitte prüfen Sie Name, E‑Mail-Adresse und Rolle." },
    },
    gespeichert: {
      title: "Gespeichert",
      status: { kind: "needs-design" },
      loaderData: { user: admin, users: team },
      actionData: { success: "Die Benutzerliste wurde aktualisiert." },
    },
  },
});
