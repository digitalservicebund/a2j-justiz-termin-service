import { courtMessages } from "~/lib/web/court-form";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./domain-new";
import NewDomain from "./domain-new";
import { admin, courtGroups } from "./users.kitchen-sink";

const page = { user: admin, groups: courtGroups };

const reason =
  "Feld „Gericht“ ergänzt (Pflicht); Hinweis am Feld „Domain“ mit Beispiel court-x.example.com statt digitalservice.bund.de";

export const newDomainEntry = kitchenSinkEntry<typeof route>({
  id: "domain-hinzufuegen",
  title: "Freigegebene Domains: Domain hinzufügen",
  path: "/admin/domains/neu",
  figma: figma("2672-106836"),
  Component: NewDomain,
  states: {
    leer: {
      title: "Leer",
      status: { kind: "differs", reason },
      loaderData: page,
    },
    fehler: {
      title: "Fehler: Domain ungültig, Gericht fehlt",
      figma: figma("2833-292843"),
      status: { kind: "differs", reason: `${reason}; Fehlermeldung am Gericht zusätzlich` },
      loaderData: page,
      actionData: {
        domain: "person@example.com",
        courtCode: "",
        errors: {
          domain: "Geben Sie eine gültige Domain ein, zum Beispiel example.com.",
          court: courtMessages.required,
        },
      },
    },
    "schon-vorhanden": {
      title: "Domain schon freigegeben",
      status: { kind: "needs-design" },
      loaderData: page,
      actionData: {
        domain: "example.com",
        courtCode: "X1001",
        errors: {},
        error: "Diese Domain ist bereits freigegeben.",
      },
    },
  },
});
