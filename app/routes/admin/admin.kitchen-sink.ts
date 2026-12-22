import type { AuthUser } from "~/core/domain/user";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { figma, judge } from "~/routes/kitchen-sink/fixtures";

import type * as route from "./admin";
import Admin from "./admin";
import type { ListOptions } from "./admin-lists";
import { domainDialogId, personDialogId } from "./dialog-ids";

export const admin: AuthUser = {
  id: "kitchen-sink-admin",
  name: "Admin A",
  email: "admin.a@example.com",
  // Like every administrator after migration 0029, also a judge.
  roles: ["admin", "richter"],
};

// Fake courts, so the court fields of the administration show no real court names. Testgericht is
// the court of our own, offered first.
export const courtGroups = [
  { label: "Test", courts: [{ code: "F-TEST", name: "Testgericht" }] },
  {
    label: "Bundesland X",
    courts: [
      { code: "X1001", name: "Court X" },
      { code: "X1002", name: "Court Y" },
    ],
  },
  { label: "Bundesland Z", courts: [{ code: "Z1001", name: "Court Z" }] },
];

const defaults: ListOptions = {
  userSort: "admin-zuerst",
  role: "alle",
  court: "alle",
  domainSort: "a-z",
};

const team = [
  {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    roles: ["admin" as const, "richter" as const],
    court: "Testgericht",
  },
  {
    // An administrator who is no judge, so without a court.
    id: "user-b",
    name: "",
    email: "admin.b@example.com",
    roles: ["admin" as const],
    court: null,
  },
  {
    id: judge.id,
    name: judge.name,
    email: judge.email,
    roles: ["richter" as const],
    court: "Court X",
  },
  {
    id: "user-c",
    name: "Judge C",
    email: "judge.c.with.a.long.address@court-z.example.com",
    roles: ["richter" as const],
    court: "Court Z",
  },
];

const domains = [
  { domain: "court-x.example.com", court: "Court X" },
  { domain: "example.com", court: "Testgericht" },
];

// The roles are independent since migration 0029, which Figma does not show yet.
const roles =
  "Einleitung „Personen können beide Rollen haben.“ statt „Die Rolle „Admin“ überschreibt …“; " +
  "die Rolle heißt „Richter:in“ statt „Gericht“, wie auf dem Button „Richter:in hinzufügen“; " +
  "„Rolle“ nennt beide Rollen („Admin, Richter:in“), „Gericht“ zeigt „–“ für Admins ohne Gericht; " +
  "Stift „bearbeiten“ neben dem Papierkorb";

const columns =
  "Spalten so breit wie ihr Inhalt statt gleich breit; Adressen brechen nur nach „@“ oder „.“ um; " +
  "Einleitung der Domains wie im neueren Frame „Admin-Empty“; " +
  roles;

export const adminEntry = kitchenSinkEntry<typeof route>({
  id: "administration",
  title: "Administration",
  path: "/admin",
  figma: figma("2672-106834"),
  Component: Admin,
  states: {
    liste: {
      title: "Personen und Domains",
      status: { kind: "differs", reason: columns },
      loaderData: { user: admin, options: defaults, hasUsers: true, users: team, domains },
    },
    leer: {
      title: "Keine Personen, keine Domains",
      figma: figma("2833-291977"),
      status: {
        kind: "differs",
        reason:
          "Einleitung „Personen können beide Rollen haben.“ statt „Die Rolle „Admin“ überschreibt …“; " +
          "Rolle „Richter:in“ statt „Gericht“ bei den Domains; " +
          "graue Blöcke „Sie haben keine … hinzugefügt.“, wo Figma nichts zeigt",
      },
      loaderData: { user: admin, options: defaults, hasUsers: false, users: [], domains: [] },
    },
    "filter-leer": {
      title: "Kein Treffer für den Filter",
      status: {
        kind: "needs-design",
        reason:
          "Der Filter bleibt, damit er sich ändern lässt; ein grauer Block statt der leeren Tabelle",
      },
      loaderData: {
        user: admin,
        options: { ...defaults, role: "richter" },
        hasUsers: true,
        users: [],
        domains,
      },
    },
    sortiert: {
      title: "Sortiert und gefiltert",
      status: { kind: "differs", reason: columns },
      loaderData: {
        user: admin,
        options: {
          userSort: "e-mail-z-a",
          role: "richter",
          court: "echte",
          domainSort: "z-a",
        },
        hasUsers: true,
        users: [team[3]!, team[2]!],
        domains: domains.toReversed(),
      },
    },
    // The dialogs open from the trash icons; the link to the state opens one through its id.
    "person-loeschen": {
      title: "Person löschen? (Dialog)",
      status: {
        kind: "needs-design",
        reason: "KERN-Dialog nach dem Muster der a2j-kommunikationsplattform",
      },
      fragment: personDialogId(judge.id),
      loaderData: { user: admin, options: defaults, hasUsers: true, users: team, domains },
    },
    "domain-loeschen": {
      title: "Domain löschen? (Dialog)",
      status: {
        kind: "needs-design",
        reason: "KERN-Dialog nach dem Muster der a2j-kommunikationsplattform",
      },
      fragment: domainDialogId(domains[0]!.domain),
      loaderData: { user: admin, options: defaults, hasUsers: true, users: team, domains },
    },
  },
});
