import { courtMessages } from "~/lib/web/court-form";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./user-edit";
import EditUser from "./user-edit";
import { admin, courtGroups } from "./users.kitchen-sink";

const target = {
  id: judge.id,
  name: judge.name,
  email: judge.email,
  roles: judge.roles,
  courtCode: "X1001",
};

export const editUserEntry = kitchenSinkEntry<typeof route>({
  id: "person-bearbeiten",
  title: "Benutzerverwaltung: Person bearbeiten",
  path: "/admin/users/:userId",
  Component: EditUser,
  states: {
    richter: {
      title: "Richter mit Gericht",
      status: { kind: "needs-design" },
      loaderData: { user: admin, target, groups: courtGroups },
    },
    "gericht-fehlt": {
      title: "Fehler: Richter ohne Gericht",
      status: { kind: "needs-design" },
      loaderData: { user: admin, target: { ...target, courtCode: null }, groups: courtGroups },
      actionData: {
        values: { name: judge.name, email: "", roles: ["richter"], courtCode: "" },
        errors: { court: courtMessages.required },
      },
    },
    "eigenes-konto": {
      title: "Eigenes Konto",
      status: { kind: "needs-design" },
      loaderData: {
        user: admin,
        target: { ...admin, courtCode: null },
        groups: courtGroups,
      },
    },
  },
});
