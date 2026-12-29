import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma } from "~/routes/kitchen-sink/fixtures";

import { admin, courtGroups } from "./admin.kitchen-sink";
import type * as route from "./user-edit";
import EditUser from "./user-edit";
import { userFormMessages } from "./user-form";

const judgeValues = {
  name: "Judge E",
  email: "judge.e@court-x.example.com",
  courtCode: "X1001",
  admin: false,
};

const page = (
  values: typeof judgeValues,
  self = false,
  secondFactor: { enrolled: boolean } | null = null,
) => ({
  user: admin,
  values,
  self,
  groups: courtGroups,
  secondFactor,
});

// Figma has no page to edit a person: it is laid out like the pages that add one.
const noDesign = { kind: "needs-design" as const };

export const editUserEntry = kitchenSinkEntry<typeof route>({
  id: "person-bearbeiten",
  title: "Administration: Person bearbeiten",
  path: "/admin/users/:userId",
  figma: figma("2672-106835"),
  Component: EditUser,
  states: {
    richter: {
      title: "Richter:in",
      status: noDesign,
      loaderData: page(judgeValues),
    },
    "admin-und-richter": {
      title: "Admin, der auch Richter:in ist",
      status: noDesign,
      loaderData: page(
        { ...judgeValues, name: "Admin D", courtCode: "F-TEST", admin: true },
        false,
        { enrolled: true },
      ),
    },
    admin: {
      title: "Admin ohne Gericht, zweiter Faktor eingerichtet",
      status: noDesign,
      loaderData: page({ ...judgeValues, name: "", courtCode: "", admin: true }, false, {
        enrolled: true,
      }),
    },
    "admin-ohne-zweiten-faktor": {
      title: "Admin, zweiter Faktor noch nicht eingerichtet",
      status: noDesign,
      loaderData: page({ ...judgeValues, name: "", courtCode: "", admin: true }, false, {
        enrolled: false,
      }),
    },
    selbst: {
      title: "Das eigene Konto (Admin nicht abwählbar)",
      status: noDesign,
      loaderData: page(
        { name: admin.name, email: admin.email, courtCode: "F-TEST", admin: true },
        true,
      ),
    },
    "keine-rolle": {
      title: "Fehler: weder Gericht noch Admin",
      status: noDesign,
      loaderData: page(judgeValues),
      actionData: {
        values: { ...judgeValues, courtCode: "" },
        errors: { court: userFormMessages.noRole },
      },
    },
    "name-zu-lang": {
      title: "Fehler: Name zu lang",
      status: noDesign,
      loaderData: page(judgeValues),
      actionData: {
        values: { ...judgeValues, name: "J".repeat(201) },
        errors: { name: userFormMessages.name },
      },
    },
    "richter-entfernen": {
      title: "Rolle Richter:in entfernen? (Dialog)",
      status: {
        kind: "needs-design",
        reason: "KERN-Dialog wie „Person löschen?“, ohne Gefahrenfarbe",
      },
      loaderData: page({ ...judgeValues, admin: true }),
      actionData: {
        values: { ...judgeValues, courtCode: "", admin: true },
        errors: {},
        confirmRemoveJudge: "00000000-0000-4000-8000-000000000000",
      },
    },
  },
});
