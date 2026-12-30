// What PostHog may see of each route: every path in app/routes.ts, with a decision for each of its
// parameters. "remove" sends the name of the parameter instead of its value (/anfrage/:token),
// "keep" sends the value. Only keep fixed words, never a token, an id or anything a person entered.
// route-rules.test.ts fails for a route without a rule.
export type RouteRule = Record<string, "keep" | "remove">;

export const ROUTE_RULES: Record<string, RouteRule> = {
  "": {}, // the start page
  overview: {},
  kalender: {},
  "kalender-abonnieren": {},
  "overview/new": {},
  "overview/:appointmentId": { appointmentId: "remove" },
  "overview/:appointmentId/select": { appointmentId: "remove" },
  "overview/:appointmentId/select/filter": { appointmentId: "remove" },
  "overview/:appointmentId/select/startzeit": { appointmentId: "remove" },
  "overview/:appointmentId/select/confirm": { appointmentId: "remove" },
  "overview/:appointmentId/selected": { appointmentId: "remove" },
  "overview/:appointmentId/zeitfenster/:slotId": { appointmentId: "remove", slotId: "remove" },
  "overview/:appointmentId/zeitfenster/:slotId/rueckmeldungen": {
    appointmentId: "remove",
    slotId: "remove",
  },
  "overview/:appointmentId/verfahrensbeteiligte/:participantId": {
    appointmentId: "remove",
    participantId: "remove",
  },
  "overview/:appointmentId/verfahrensbeteiligte/:participantId/angaben": {
    appointmentId: "remove",
    participantId: "remove",
  },
  "overview/:appointmentId/verfahrensbeteiligte/:participantId/erv.pdf": {
    appointmentId: "remove",
    participantId: "remove",
  },
  "overview/:appointmentId/terminanfrage.ics": { appointmentId: "remove" },
  "overview/:appointmentId/zusammenfassung.pdf": { appointmentId: "remove" },
  "overview/:appointmentId/confirm": { appointmentId: "remove" },
  "overview/:appointmentId/created": { appointmentId: "remove" },
  einstellungen: {},
  "einstellungen/sitzungstage/:sitzungstagId": { sitzungstagId: "remove" },
  einrichtung: {},
  "einrichtung/sitzungstage/:sitzungstagId": { sitzungstagId: "remove" },
  "einrichtung/rueckmeldedatum": {},
  "einrichtung/abgeschlossen": {},
  "anfrage/:token": { token: "remove" },
  "anfrage/:token/zeitfenster": { token: "remove" },
  "anfrage/:token/zusammenfassung": { token: "remove" },
  "anfrage/:token/abwesenheiten": { token: "remove" },
  "anfrage/:token/abwesenheiten/:absenceId": { token: "remove", absenceId: "remove" },
  "anfrage/:token/naechste-schritte": { token: "remove" },
  "anfrage/:token/terminblocker.ics": { token: "remove" },
  admin: {},
  "admin/users/neu/:kind": { kind: "keep" }, // "richter" or "admin"
  "admin/users/:userId": { userId: "remove" },
  "admin/domains/neu": {},
  "admin/zwei-faktor": {},
  "admin/zwei-faktor/einrichten": {},
  "admin/users/*": { "*": "remove" },
  "admin/users": {},
  "admin/domains/*": { "*": "remove" },
  "admin/domains": {},
  "cookie-einstellungen": {},
  "kitchen-sink": {},
  "kitchen-sink/:entryId/:stateId": { entryId: "keep", stateId: "keep" }, // fixture pages
  "kitchen-sink/e-mail/:entryId/:stateId": { entryId: "keep", stateId: "keep" },
  "kitchen-sink/pdf/:entryId/:stateId": { entryId: "keep", stateId: "keep" },
  "api/auth/*": { "*": "remove" },
  health: {},
  "health/database": {},
  "health/smtp": {},
  "health/rabbitmq": {},
  "api/calendars/:token/feed.ics": { token: "remove" },
};
