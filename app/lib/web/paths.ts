import { BASE_PATH } from "./base-path.ts";

// Where the pages of the app live, below BASE_PATH. Every link and redirect to a Terminanfrage or a
// survey is built here, so a URL changes in one place.

const segment = encodeURIComponent;

// Adds a query string. Given one, the "?" is always there, even for an empty search.
const withSearch = (path: string, search?: string) =>
  search === undefined ? path : `${path}?${search}`;

export const OVERVIEW_PATH = "/overview";

// The first page of a new Terminanfrage.
export const NEW_APPOINTMENT_PATH = "/overview/new";

// Stands for a time slot or a person of the proceeding that does not exist yet.
export const NEW_ITEM = "neu";

// The detail page of a published Terminanfrage. All other pages of one sit below it.
export const appointmentPath = (id: string) => `${OVERVIEW_PATH}/${segment(id)}`;

// A draft continues in the form, which reads it by its id.
export const draftPath = (id: string) => `${NEW_APPOINTMENT_PATH}?entwurf=${segment(id)}`;

// A new slot can start as a copy of an existing one.
export const slotPath = (id: string, slotId: string, copyOf?: string) =>
  withSearch(
    `${appointmentPath(id)}/zeitfenster/${segment(slotId)}`,
    copyOf ? `kopie=${segment(copyOf)}` : undefined,
  );

export const participantPath = (id: string, participantId: string) =>
  `${appointmentPath(id)}/verfahrensbeteiligte/${segment(participantId)}`;

// A new person is added with one way to reach them, which the query parameter "mit" names. An
// existing person's page needs none: what is stored decides.
export const CONTACT_METHODS = ["safe-id", "e-mail"] as const;
export type ContactMethod = (typeof CONTACT_METHODS)[number];
export const CONTACT_METHOD_PARAM = "mit";
export const newParticipantPath = (id: string, method: ContactMethod) =>
  withSearch(participantPath(id, NEW_ITEM), `${CONTACT_METHOD_PARAM}=${method}`);

// The invitation of a guest as a PDF, for the judge to send through the ERV.
export const ervInvitationPdfPath = (id: string, participantId: string) =>
  `${participantPath(id, participantId)}/erv.pdf`;

// The review of a draft before it is published, and the page after publishing it.
export const confirmDraftPath = (id: string) => `${appointmentPath(id)}/confirm`;
export const createdPath = (id: string) => `${appointmentPath(id)}/created`;

// What one person of a published Terminanfrage shared, and how everyone answered for one
// Zeitfenster. They sit below the pages that edit a person or a Zeitfenster of a draft.
export const personAnswersPath = (id: string, participantId: string) =>
  `${participantPath(id, participantId)}/angaben`;
export const slotAnswersPath = (id: string, slotId: string) =>
  `${appointmentPath(id)}/zeitfenster/${segment(slotId)}/rueckmeldungen`;

// Choosing the Termin of an open Terminanfrage, reviewing the choice, and the page after it. The
// choice can start with a Zeitfenster picked, named by the query parameter "zeitfenster".
export const selectPath = (id: string, search?: string) =>
  withSearch(`${appointmentPath(id)}/select`, search);
// The filters of "Zeitfenster überprüfen" and the Startzeit of one window. Both carry the filters
// in the search, see review.schema.ts.
export const reviewFilterPath = (id: string, search?: string) =>
  withSearch(`${appointmentPath(id)}/select/filter`, search);
export const startTimePath = (id: string, search: string) =>
  withSearch(`${appointmentPath(id)}/select/startzeit`, search);
export const confirmSelectionPath = (id: string, search: string) =>
  withSearch(`${appointmentPath(id)}/select/confirm`, search);
export const selectedPath = (id: string) => `${appointmentPath(id)}/selected`;

// The survey a guest answers, and its pages.
export const surveyPath = (token: string, search?: string) =>
  withSearch(`/anfrage/${segment(token)}`, search);
export const smallerWindowPagePath = (token: string, search: string) =>
  withSearch(`${surveyPath(token)}/zeitfenster`, search);
export const surveySummaryPath = (token: string, search: string) =>
  withSearch(`${surveyPath(token)}/zusammenfassung`, search);
export const surveyResultPath = (token: string, participantId: string) =>
  `${surveyPath(token)}/naechste-schritte?teilnehmer=${segment(participantId)}`;

// The optional step after answering: the guest's Abwesenheiten, and the page to add one (NEW_ITEM)
// or change one. A new one is a single day ("tag") or a range of days ("zeitraum").
export const surveyAbsencesPath = (token: string, participantId: string) =>
  `${surveyPath(token)}/abwesenheiten?teilnehmer=${segment(participantId)}`;
export const surveyAbsencePath = (
  token: string,
  participantId: string,
  absenceId: string,
  kind?: "tag" | "zeitraum",
) =>
  `${surveyPath(token)}/abwesenheiten/${segment(absenceId)}?teilnehmer=${segment(participantId)}${
    kind ? `&art=${kind}` : ""
  }`;

// Calendar files to download: the judge's events of one Terminanfrage, and the windows a guest
// said they are available in.
export const appointmentCalendarPath = (id: string) => `${appointmentPath(id)}/terminanfrage.ics`;
// The Zusammenfassung of one Terminanfrage, for the judge to file with the case.
export const appointmentSummaryPdfPath = (id: string) =>
  `${appointmentPath(id)}/zusammenfassung.pdf`;
export const surveyCalendarPath = (token: string, participantId: string) =>
  `${surveyPath(token)}/terminblocker.ics?teilnehmer=${segment(participantId)}`;

// The judge's calendar: the events of the feed from today on, by day.
export const CALENDAR_PATH = "/kalender";

// The page with the personal calendar link. A browser that opens the link itself is sent here.
export const CALENDAR_SUBSCRIBE_PATH = "/kalender-abonnieren";
export const OPENED_IN_BROWSER_PARAM = "browser";
export const calendarOpenedInBrowserPath = `${CALENDAR_SUBSCRIBE_PATH}?${OPENED_IN_BROWSER_PARAM}`;

// Every page in each of its states with fixture data, to compare with Figma.
const KITCHEN_SINK_PATH = "/kitchen-sink";
export const kitchenSinkStatePath = (entryId: string, stateId: string) =>
  `${KITCHEN_SINK_PATH}/${segment(entryId)}/${segment(stateId)}`;
// The preview of an e-mail in one of its variants.
export const kitchenSinkEmailPath = (entryId: string, stateId: string) =>
  `${KITCHEN_SINK_PATH}/e-mail/${segment(entryId)}/${segment(stateId)}`;
// A PDF of the app in one of its variants.
export const kitchenSinkPdfPath = (entryId: string, stateId: string) =>
  `${KITCHEN_SINK_PATH}/pdf/${segment(entryId)}/${segment(stateId)}`;

// The judge's settings, and the page of one Sitzungstag. NEW_ITEM stands for a new one.
export const SETTINGS_PATH = "/einstellungen";
export const sitzungstagPath = (id: string) => `${SETTINGS_PATH}/sitzungstage/${segment(id)}`;

// The setup (Einrichtung) a judge goes through after the first sign-in: the Verhandlungszeiten and
// Sitzungstage, the page of one Sitzungstag, the Rückmeldedatum, and the page at the end.
export const SETUP_PATH = "/einrichtung";
export const setupSitzungstagPath = (id: string) => `${SETUP_PATH}/sitzungstage/${segment(id)}`;
export const SETUP_RESPONSE_PATH = `${SETUP_PATH}/rueckmeldedatum`;
export const SETUP_DONE_PATH = `${SETUP_PATH}/abgeschlossen`;

// The administration: one page with the users and the allowed domains, the pages that add a
// judge, an administrator and a domain, and the page that edits a person. The former paths of the
// lists and of the domains' edit pages redirect to the administration.
export const ADMIN_PATH = "/admin";
const ADMIN_USERS_PATH = `${ADMIN_PATH}/users`;
const ADMIN_DOMAINS_PATH = `${ADMIN_PATH}/domains`;
export type NewUserKind = "richter" | "admin";
export const newUserPath = (kind: NewUserKind) => `${ADMIN_USERS_PATH}/${NEW_ITEM}/${kind}`;
export const editUserPath = (id: string) => `${ADMIN_USERS_PATH}/${segment(id)}`;
export const NEW_DOMAIN_PATH = `${ADMIN_DOMAINS_PATH}/${NEW_ITEM}`;
// The second factor that the administration asks for once per session (ADR 19): the page that asks
// for a code, and the page that sets up the authenticator app.
export const SECOND_FACTOR_PATH = `${ADMIN_PATH}/zwei-faktor`;
export const SECOND_FACTOR_SETUP_PATH = `${SECOND_FACTOR_PATH}/einrichten`;

// Where a person agrees to or declines the analysis of their usage, and changes that later. The
// parameter is set after saving, so the page can say so.
export const COOKIE_SETTINGS_PATH = "/cookie-einstellungen";
export const COOKIE_SETTINGS_SAVED_PARAM = "gespeichert";

// Full URLs, for links that leave the app: copied survey links, e-mails and calendar events.
export const appointmentUrl = (origin: string, id: string) =>
  `${origin}${BASE_PATH}${appointmentPath(id)}`;
export const surveyUrl = (origin: string, token: string) =>
  `${origin}${BASE_PATH}${surveyPath(token)}`;
export const selectUrl = (origin: string, id: string) => `${origin}${BASE_PATH}${selectPath(id)}`;
