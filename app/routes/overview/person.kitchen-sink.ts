import { formatInstant } from "~/core/domain/time/format";
import { ervInvitationPdfPath } from "~/lib/web/paths";
import { kitchenSinkEntry } from "~/routes/kitchen-sink/entry";
import { deadlineDiffers, figma } from "~/routes/kitchen-sink/fixtures";

import {
  appointment,
  appointmentId,
  judge,
  personA,
  personB,
  personD,
  windows,
} from "./answers.kitchen-sink-fixtures";
import { invitationLabel } from "./invitation";
import type * as route from "./person";
import PersonAnswers from "./person";

const at = formatInstant(Temporal.Instant.from("2099-10-01T08:15:00Z"));

// The Zeitfenster with the status of the person, in the order of the table.
const answered = (...statuses: string[]) =>
  windows.map(({ key, date, time }, index) => ({
    id: key,
    date,
    time,
    status: statuses[index] ?? "Keine Rückmeldung",
  }));

const base = {
  user: judge,
  appointment,
  person: personA,
  slots: answered("Verfügbar", "Nicht verfügbar", "Nicht verfügbar", "Verfügbar"),
  absences: [
    { id: "a1", label: "22. Dezember 2099 bis 10. Januar 2100" },
    { id: "a2", label: "1. bis 7. Februar 2100" },
    { id: "a3", label: "19. Februar 2100" },
  ],
  invitations: [{ label: invitationLabel("email", "sent"), state: "sent" as const, at }],
  ervPdf: null,
};

const differs = [
  "Abschnitt „Einladung“ mit dem Verlauf der Einladungen (Figma hat keinen)",
  "E-Mail-Adresse unter dem Namen als großer fetter Text, nicht als Überschrift",
  "Zeitfenster-Tabelle mit Wochentag im Datum",
  deadlineDiffers,
].join("; ");

export const personAnswersEntry = kitchenSinkEntry<typeof route>({
  id: "verfahrensbeteiligte-angaben",
  title: "Verfahrensbeteiligte: geteilte Angaben",
  path: "/overview/:appointmentId/verfahrensbeteiligte/:participantId/angaben",
  figma: figma("3023-146373"),
  Component: PersonAnswers,
  states: {
    geteilt: {
      title: "Verfügbarkeiten und Abwesenheiten geteilt",
      figma: figma("3023-146373"),
      status: { kind: "differs", reason: differs },
      loaderData: base,
    },
    eingeschraenkt: {
      title: "Nur in einem Teil eines Zeitfensters verfügbar",
      status: {
        kind: "needs-design",
        reason:
          "Wer ein Zeitfenster eingeschränkt hat, steht als „Verfügbar von 11:00 bis 13:00“ in der Spalte „Status“",
      },
      loaderData: {
        ...base,
        slots: answered("Verfügbar von 11:00 bis 13:00", "Nicht verfügbar", "Verfügbar"),
        absences: [],
      },
    },
    "keine-rueckmeldung": {
      title: "Noch keine Rückmeldung, ERV-Einladung nicht zugestellt",
      status: {
        kind: "needs-design",
        reason:
          "„Keine Rückmeldung“ bei jedem Zeitfenster, Hinweis „Keine Abwesenheiten geteilt.“; „Erneut senden“ und „PDF für ERV“ im Abschnitt „Einladung“",
      },
      loaderData: {
        ...base,
        person: personB,
        slots: answered(),
        absences: [],
        invitations: [
          { label: invitationLabel("erv", "failed"), state: "failed", at, resend: "erv" },
        ],
        ervPdf: ervInvitationPdfPath(appointmentId, personB.id),
      },
    },
    "erneut-senden-fehlgeschlagen": {
      title: "Erneut senden fehlgeschlagen",
      status: { kind: "needs-design" },
      fragment: "einladung",
      loaderData: {
        ...base,
        person: personB,
        slots: answered(),
        absences: [],
        invitations: [
          { label: invitationLabel("erv", "failed"), state: "failed", at, resend: "erv" },
        ],
        ervPdf: ervInvitationPdfPath(appointmentId, personB.id),
      },
      actionData: { notSent: "DE.Justiz.00000000-0000-0000-0000-000000000000.0000" },
    },
    "allgemeiner-link": {
      title: "Über den allgemeinen Link geantwortet",
      status: {
        kind: "needs-design",
        reason:
          "Statt der Kontaktdaten „Hat über den allgemeinen Link geantwortet.“; keine Einladung",
      },
      loaderData: { ...base, person: personD, invitations: null },
    },
  },
});
