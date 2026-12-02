import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./domains";
import AdminDomains from "./domains";
import { admin, adminLayout } from "./users.kitchen-sink";

const domainsLayout = `${adminLayout}; Überschrift „Freigegebene Domains“ statt „Domains“ mit anderem Einleitungstext; Formular „Domain hinzufügen“ auf der Seite statt Button zu eigener Seite; je Domain ein Abschnitt mit Button „Domain entfernen“ statt Tabelle mit Spalten Domain/Name und Löschen-Symbol; ohne Sortieren`;

const domains = [{ domain: "example.com" }, { domain: "court-x.example.com" }];

export const adminDomainsEntry = kitchenSinkEntry<typeof route>({
  id: "freigegebene-domains",
  title: "Freigegebene Domains",
  path: "/admin/domains",
  figma: figma("2672-106834"),
  Component: AdminDomains,
  states: {
    leer: {
      title: "Keine Domains",
      figma: figma("2833-291977"),
      status: {
        kind: "differs",
        reason: `${domainsLayout}; kein Leertext („Sie haben keine Domains hinzugefügt.“)`,
      },
      loaderData: { user: admin, domains: [] },
    },
    liste: {
      title: "Mit Domains",
      status: { kind: "differs", reason: domainsLayout },
      loaderData: { user: admin, domains },
    },
    fehler: {
      title: "Ungültige Domain",
      figma: figma("2833-292843"),
      status: {
        kind: "differs",
        reason: `${domainsLayout}; Fehlermeldung als Alert über der Seite („Bitte geben Sie eine gültige Domain ein, z. B. example.com.“) statt am Feld; Feld ohne Hinweis „Beispiel: …“`,
      },
      loaderData: { user: admin, domains },
      actionData: { error: "Bitte geben Sie eine gültige Domain ein, z. B. example.com." },
    },
    gespeichert: {
      title: "Gespeichert",
      status: { kind: "needs-design" },
      loaderData: { user: admin, domains },
      actionData: { success: "Die Liste der freigegebenen Domains wurde aktualisiert." },
    },
  },
});
