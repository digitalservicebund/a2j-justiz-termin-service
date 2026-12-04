import { courtMessages } from "~/lib/web/court-form";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";

import type * as route from "./domain-edit";
import EditDomain from "./domain-edit";
import { admin, courtGroups } from "./users.kitchen-sink";

const page = { user: admin, domain: "court-x.example.com", groups: courtGroups };

export const editDomainEntry = kitchenSinkEntry<typeof route>({
  id: "domain-gericht",
  title: "Freigegebene Domains: Gericht der Domain",
  path: "/admin/domains/:domain",
  Component: EditDomain,
  states: {
    "mit-gericht": {
      title: "Mit Gericht",
      status: { kind: "needs-design" },
      loaderData: { ...page, courtCode: "X1001" },
    },
    "gericht-fehlt": {
      title: "Gericht fehlt",
      status: { kind: "needs-design" },
      loaderData: { ...page, courtCode: null },
    },
    fehler: {
      title: "Fehler: Kein Gericht ausgewählt",
      status: { kind: "needs-design" },
      loaderData: { ...page, courtCode: null },
      actionData: { courtCode: "", error: courtMessages.required },
    },
  },
});
