import { courtMessages } from "~/lib/web/court-form";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma } from "~/routes/kitchen-sink/fixtures";

import { userFormMessages } from "./user-form";
import type * as route from "./user-new";
import NewUser from "./user-new";
import { admin, courtGroups } from "./users.kitchen-sink";

const page = { user: admin, groups: courtGroups };

const reason =
  "Feld „Gericht“ ergänzt (Pflicht für die Rolle Richter); zusätzliches Feld „Name“; Überschrift „Person hinzufügen“ statt „Welche E-Mail-Adresse und Rolle hat die Person?“; Rollen als Checkboxen (Administratorrechte, Richter, Kläger, Beklagter) statt Radiobuttons „Admin“ und „Gericht“";

const typed = {
  name: "Judge E",
  email: "judge.e@court-x.example.com",
  roles: ["richter"],
  courtCode: "",
};

export const newUserEntry = kitchenSinkEntry<typeof route>({
  id: "person-hinzufuegen",
  title: "Benutzerverwaltung: Person hinzufügen",
  path: "/admin/users/neu",
  figma: figma("2672-106835"),
  Component: NewUser,
  states: {
    leer: {
      title: "Leer",
      status: { kind: "differs", reason },
      loaderData: page,
    },
    // With JavaScript the court field is a searchable list (React Aria ComboBox); without it, a
    // native dropdown. Open the list and type a court name or code to see the filtered list.
    "gericht-suchen": {
      title: "Gericht suchen (Liste mit Suche, mit JavaScript)",
      status: { kind: "needs-design" },
      loaderData: page,
      actionData: {
        values: { ...typed, courtCode: "X1002" },
        errors: {},
      },
    },
    "gericht-der-domain": {
      title: "Gericht der Domain vorausgewählt",
      status: { kind: "needs-design" },
      loaderData: page,
      actionData: {
        values: { ...typed, courtCode: "X1001" },
        errors: {},
        prefilled: { domain: "court-x.example.com", court: "Court X" },
      },
    },
    fehler: {
      title: "Fehler an den Feldern",
      status: { kind: "needs-design" },
      loaderData: page,
      actionData: {
        values: { name: "", email: "judge.e", roles: ["richter"], courtCode: "" },
        errors: {
          name: userFormMessages.name,
          email: userFormMessages.email,
          court: courtMessages.required,
        },
      },
    },
    "schon-vorhanden": {
      title: "E‑Mail-Adresse schon vorhanden",
      status: { kind: "needs-design" },
      loaderData: page,
      actionData: {
        values: { ...typed, courtCode: "X1001" },
        errors: {},
        error: "Diese E‑Mail-Adresse ist bereits hinterlegt.",
      },
    },
  },
});
