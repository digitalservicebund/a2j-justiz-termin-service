import { searchCourts } from "~/core/domain/court/court-search";
import { courtMessages } from "~/lib/web/court-form";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma } from "~/routes/kitchen-sink/fixtures";

import { admin, courtGroups } from "./admin.kitchen-sink";
import type * as route from "./domain-new";
import NewDomain from "./domain-new";

const page = { user: admin, groups: courtGroups };

export const newDomainEntry = kitchenSinkEntry<typeof route>({
  id: "domain-hinzufuegen",
  title: "Administration: Domain hinzufügen",
  path: "/admin/domains/neu",
  figma: figma("2672-106836"),
  Component: NewDomain,
  states: {
    leer: {
      title: "Leer",
      status: { kind: "designed" },
      loaderData: page,
    },
    // Without JavaScript the server answers the search; open with JavaScript turned off to see it.
    suchergebnisse: {
      title: "Gericht suchen ohne JavaScript: Suchergebnisse",
      status: { kind: "needs-design", reason: "Kein Design für die Suche ohne JavaScript" },
      loaderData: page,
      actionData: {
        domain: "court-x.example.com",
        courtCode: "",
        errors: {},
        search: searchCourts(courtGroups, "Court"),
      },
    },
    fehler: {
      title: "Domain und Gericht fehlen",
      figma: figma("2833-292843"),
      status: { kind: "designed" },
      loaderData: page,
      actionData: {
        domain: "",
        courtCode: "",
        errors: { domain: "Geben Sie eine Domain an", court: courtMessages.required },
      },
    },
    ungueltig: {
      title: "Domain ungültig",
      figma: figma("2833-292843"),
      status: { kind: "designed" },
      loaderData: page,
      actionData: {
        domain: "person@example.com",
        courtCode: "X1001",
        errors: { domain: "Geben Sie eine gültige Domain an" },
      },
    },
    "schon-vorhanden": {
      title: "Domain schon vorhanden",
      figma: figma("2833-292843"),
      status: { kind: "designed" },
      loaderData: page,
      actionData: {
        domain: "example.com",
        courtCode: "X1001",
        errors: { domain: "Diese Domain existiert bereits" },
      },
    },
  },
});
