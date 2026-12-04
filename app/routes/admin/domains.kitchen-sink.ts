import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./domains";
import AdminDomains from "./domains";
import { admin, adminLayout } from "./users.kitchen-sink";

const domainsLayout = `${adminLayout}; Überschrift „Freigegebene Domains“ statt „Domains“ mit anderem Einleitungstext; Spalte „Gericht“ statt „Name“ (Markierung „Gericht fehlt“ für Domains ohne Gericht); zusätzliches Bearbeiten-Symbol, um das Gericht zu ändern; ohne Sortieren`;

const domains = [
  { domain: "example.com", court: "Court X" },
  { domain: "court-x.example.com", court: "Court Y" },
];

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
      status: { kind: "differs", reason: domainsLayout },
      loaderData: { user: admin, saved: false, domains: [] },
    },
    liste: {
      title: "Mit Domains",
      status: { kind: "differs", reason: domainsLayout },
      loaderData: { user: admin, saved: false, domains },
    },
    "gericht-fehlt": {
      title: "Domain ohne Gericht",
      status: { kind: "needs-design" },
      loaderData: {
        user: admin,
        saved: false,
        domains: [...domains, { domain: "court-z.example.com", court: null }],
      },
    },
    fehler: {
      title: "Domain nicht entfernt",
      status: { kind: "needs-design" },
      loaderData: { user: admin, saved: false, domains },
      actionData: { error: "Domain nicht gefunden." },
    },
    gespeichert: {
      title: "Gespeichert",
      status: { kind: "needs-design" },
      loaderData: { user: admin, saved: true, domains },
    },
  },
});
