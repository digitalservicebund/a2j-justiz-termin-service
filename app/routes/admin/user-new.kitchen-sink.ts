import { searchCourts } from "~/core/domain/court/court-search";
import { courtMessages } from "~/lib/web/court-form";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma } from "~/routes/kitchen-sink/fixtures";

import { admin, courtGroups } from "./admin.kitchen-sink";
import { userFormMessages } from "./user-form";
import type * as route from "./user-new";
import NewUser from "./user-new";

const judgePage = { user: admin, kind: "richter" as const, groups: courtGroups };
const adminPage = { user: admin, kind: "admin" as const, groups: [] };

const typed = { name: "Judge E", email: "judge.e@court-x.example.com", courtCode: "" };

export const newUserEntry = kitchenSinkEntry<typeof route>({
  id: "person-hinzufuegen",
  title: "Administration: Person hinzufügen",
  path: "/admin/users/neu/:kind",
  figma: figma("2672-106835"),
  Component: NewUser,
  states: {
    richter: {
      title: "Richter:in, leer",
      status: { kind: "designed" },
      loaderData: judgePage,
    },
    admin: {
      title: "Admin, leer",
      status: { kind: "designed" },
      loaderData: adminPage,
    },
    // With JavaScript the court field is a searchable list (React Aria ComboBox): open it and type a
    // court name or code to see the filtered list.
    "gericht-suchen": {
      title: "Gericht suchen (Liste mit Suche, mit JavaScript)",
      status: { kind: "needs-design" },
      loaderData: judgePage,
      actionData: { values: { ...typed, courtCode: "X1002" }, errors: {} },
    },
    // Without JavaScript the server answers the search. The kitchen sink runs JavaScript, so these
    // states show the list to search; open them with JavaScript turned off to see the results.
    suchergebnisse: {
      title: "Gericht suchen ohne JavaScript: Suchergebnisse",
      status: { kind: "needs-design", reason: "Kein Design für die Suche ohne JavaScript" },
      loaderData: judgePage,
      actionData: { values: typed, errors: {}, search: searchCourts(courtGroups, "Court") },
    },
    "keine-treffer": {
      title: "Gericht suchen ohne JavaScript: kein Treffer",
      status: { kind: "needs-design", reason: "Kein Design für die Suche ohne JavaScript" },
      loaderData: judgePage,
      actionData: { values: typed, errors: {}, search: searchCourts(courtGroups, "Nirgendwo") },
    },
    fehler: {
      title: "Richter:in: E‑Mail-Adresse und Gericht fehlen",
      figma: figma("2833-292844"),
      status: { kind: "designed" },
      loaderData: judgePage,
      actionData: {
        values: { name: "", email: "", courtCode: "" },
        errors: { email: userFormMessages.emailRequired, court: courtMessages.required },
      },
    },
    ungueltig: {
      title: "Admin: E‑Mail-Adresse ungültig",
      figma: figma("2833-292844"),
      status: { kind: "designed" },
      loaderData: adminPage,
      actionData: {
        values: { name: "", email: "admin.c", courtCode: "" },
        errors: { email: userFormMessages.emailInvalid },
      },
    },
    "schon-vorhanden": {
      title: "E‑Mail-Adresse schon vorhanden",
      figma: figma("2833-292844"),
      status: { kind: "designed" },
      loaderData: judgePage,
      actionData: {
        values: { ...typed, courtCode: "X1001" },
        errors: { email: "Eine Person mit dieser E‑Mail-Adresse existiert bereits" },
      },
    },
    "name-zu-lang": {
      title: "Name zu lang",
      status: { kind: "needs-design", reason: "Das Design zeigt keinen Fehler am Feld „Name“" },
      loaderData: judgePage,
      actionData: {
        values: { ...typed, name: "J".repeat(201), courtCode: "X1001" },
        errors: { name: userFormMessages.name },
      },
    },
  },
});
