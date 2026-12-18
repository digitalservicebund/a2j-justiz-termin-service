import { courtMessages } from "~/lib/web/court-form";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma } from "~/routes/kitchen-sink/fixtures";

import { admin, courtGroups } from "./admin.kitchen-sink";
import { userFormMessages } from "./user-form";
import type * as route from "./user-new";
import NewUser from "./user-new";

const judgePage = { user: admin, kind: "richter" as const, groups: courtGroups };
const adminPage = { user: admin, kind: "admin" as const, groups: courtGroups };

const typed = {
  name: "Judge E",
  email: "judge.e@court-x.example.com",
  courtCode: "",
  admin: false,
};

// The form of an administrator has a court field that Figma does not have yet: with a court the
// administrator is also a judge.
const adminCourt =
  "Feld „Gericht - Optional“ mit Hinweis, das die Person auch zur Richter:in macht";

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
      status: { kind: "differs", reason: adminCourt },
      loaderData: adminPage,
    },
    "admin-mit-gericht": {
      title: "Admin, der auch Richter:in ist",
      status: { kind: "needs-design" },
      loaderData: adminPage,
      actionData: {
        values: { name: "Admin D", email: "admin.d@example.com", courtCode: "F-TEST", admin: true },
        errors: {},
      },
    },
    // The court field suggests courts (AutoSuggestInput, from a2j-rechtsantragstelle). Type three
    // letters of a court name or a code to see them.
    "gericht-suchen": {
      title: "Gericht suchen (Vorschläge, mit JavaScript)",
      status: { kind: "needs-design" },
      loaderData: judgePage,
      actionData: { values: { ...typed, courtCode: "X1002" }, errors: {} },
    },
    fehler: {
      title: "Richter:in: E‑Mail-Adresse und Gericht fehlen",
      figma: figma("2833-292844"),
      status: { kind: "designed" },
      loaderData: judgePage,
      actionData: {
        values: { name: "", email: "", courtCode: "", admin: false },
        errors: { email: userFormMessages.emailRequired, court: courtMessages.required },
      },
    },
    ungueltig: {
      title: "Admin: E‑Mail-Adresse ungültig",
      figma: figma("2833-292844"),
      status: { kind: "differs", reason: adminCourt },
      loaderData: adminPage,
      actionData: {
        values: { name: "", email: "admin.c", courtCode: "", admin: true },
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
