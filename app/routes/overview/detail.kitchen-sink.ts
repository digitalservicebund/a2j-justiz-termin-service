import { formatInstant } from "~/core/domain/time/format";
import {
  appointmentCalendarPath,
  appointmentSummaryPdfPath,
  selectPath,
  surveyUrl,
} from "~/lib/web/paths";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { deadlineDiffers, figma } from "~/routes/kitchen-sink/fixtures";

import {
  appointment,
  appointmentId as id,
  judge,
  peopleAllShared,
  peopleWaiting,
  peopleWithInvitationProblems,
  peopleWithoutAnswers,
  windows,
} from "./answers.kitchen-sink-fixtures";
import type * as route from "./detail";
import OverviewDetail from "./detail";
import { describeStatus } from "./status";

const base = {
  user: judge,
  aktenzeichen: appointment.aktenzeichen,
  court: appointment.court,
  responseDeadline: appointment.responseDeadline,
  windows,
};

const calendarPath = appointmentCalendarPath(id);
const summaryPath = appointmentSummaryPdfPath(id);

const open = {
  ...base,
  state: "open" as const,
  progress: "noAnswers" as const,
  calendarPath,
  summaryPath,
  selectUrl: selectPath(id),
  surveyUrl: surveyUrl("https://example.com", "kitchen-sink-token"),
  people: peopleWithoutAnswers,
};

const upcomingSlot = {
  start: Temporal.Instant.from("2099-11-13T14:30:00Z"),
  end: Temporal.Instant.from("2099-11-13T16:00:00Z"),
};
const pastSlot = {
  start: Temporal.Instant.from("2001-11-12T12:30:00Z"),
  end: Temporal.Instant.from("2001-11-12T14:00:00Z"),
};

// What every state of the page has in common that differs from Figma.
const common = [
  deadlineDiffers,
  "Zeitfenster-Tabelle mit Wochentag im Datum",
  "Seitenleiste mit zusätzlichem Punkt „Kalender“",
  "„Keine Rückmeldung“ großgeschrieben",
  "Button „Zusammenfassung als PDF herunterladen“ unter den Zeitfenstern (Figma hat ihn nicht)",
].join("; ");

// The survey link sits below the banner in every open state but the first, where Figma has it in
// the banner.
const linkBelowBanner =
  "Anfrage-Link mit Button „Link zur Terminanfrage kopieren“ unter dem Banner (Figma zeigt ihn nicht)";

export const overviewDetailEntry = kitchenSinkEntry<typeof route>({
  id: "terminanfrage",
  title: "Terminanfrage",
  path: "/overview/:appointmentId",
  figma: figma("2874-128502"),
  Component: OverviewDetail,
  states: {
    offen: {
      title: "Offen, noch keine Rückmeldung",
      figma: figma("2874-128502"),
      status: {
        kind: "differs",
        reason: `„Verfügbarkeiten“ statt des Tippfehlers „Verfügbarkeitenen“; „Keine Rückmeldung“ statt „Keine Verfügbarkeiten geteilt“ für Personen, die noch nicht geantwortet haben (wie in den Frames mit Termin); ohne JavaScript ist der Anfrage-Link ein Textfeld mit Kopier-Hinweis; ${common}`,
      },
      loaderData: open,
    },
    "offen-teilweise": {
      title: "Offen, einige haben geantwortet",
      status: {
        kind: "needs-design",
        reason:
          "Figma hat keinen Frame, in dem nur einige geantwortet haben: Banner „Die Terminanfrage ist aktiv …“ mit „Zeitfenster überprüfen“",
      },
      loaderData: { ...open, progress: "waiting", people: peopleWaiting },
    },
    "rueckmeldedatum-erreicht": {
      title: "Rückmeldedatum erreicht",
      figma: figma("2874-128517"),
      status: { kind: "differs", reason: `${linkBelowBanner}; ${common}` },
      loaderData: { ...open, progress: "deadlineReached", people: peopleWaiting },
    },
    "alle-geteilt": {
      title: "Alle haben ihre Verfügbarkeiten geteilt",
      figma: figma("2874-128539"),
      status: {
        kind: "differs",
        reason: `Hat Vorrang vor „Rückmeldedatum erreicht“, da auf niemanden mehr gewartet wird; Personen über den allgemeinen Link zählen nicht mit; ${linkBelowBanner}; ${common}`,
      },
      loaderData: { ...open, progress: "allShared", people: peopleAllShared },
    },
    "offen-ohne-rueckmeldedatum": {
      title: "Offen, ohne Rückmeldedatum (Terminanfrage von vor dem Rückmeldedatum)",
      status: { kind: "needs-design" },
      loaderData: { ...open, responseDeadline: null },
    },
    "einladung-problem": {
      title: "Einladung nicht gesendet, Person nicht eingeladen",
      status: {
        kind: "differs",
        reason:
          "Figma hat keine Spalte für die Einladung: Badge „Einladung nicht gesendet“ oder „Nicht eingeladen“ unter der Adresse, „Erneut senden“ in der Spalte „Aktionen“; der Verlauf der Einladungen und „PDF für ERV“ stehen auf der Seite der Person",
      },
      loaderData: { ...open, people: peopleWithInvitationProblems },
    },
    "einladung-fehlgeschlagen": {
      title: "Erneut senden fehlgeschlagen",
      status: { kind: "needs-design" },
      loaderData: { ...open, people: peopleWithInvitationProblems },
      actionData: { notSent: "Person B" },
    },
    "ohne-verfahrensbeteiligte": {
      title: "Offen, ohne Verfahrensbeteiligte",
      status: { kind: "needs-design" },
      loaderData: { ...open, people: [] },
    },
    termin: {
      title: "Termin bestätigt",
      figma: figma("2874-128507"),
      status: {
        kind: "differs",
        reason: `Termin steht fest: Text des Kalender-Akkordeons nennt keine vorgeschlagenen Zeitfenster; ${common}`,
      },
      loaderData: {
        ...base,
        state: "confirmed",
        calendarPath,
        summaryPath,
        past: false,
        badge: describeStatus({ status: "confirmed", confirmedSlot: upcomingSlot }),
        termin: formatInstant(upcomingSlot.start),
        people: peopleWaiting,
      },
    },
    "termin-vergangen": {
      title: "Termin vorbei",
      figma: figma("2874-128512"),
      status: { kind: "differs", reason: common },
      loaderData: {
        ...base,
        state: "confirmed",
        calendarPath,
        summaryPath,
        past: true,
        badge: describeStatus({ status: "confirmed", confirmedSlot: pastSlot }),
        termin: formatInstant(pastSlot.start),
        people: peopleWaiting,
      },
    },
  },
});
