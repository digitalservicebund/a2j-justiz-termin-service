import html from "html-template-tag";

import type { ResponseOverview } from "../../core/domain/availability.ts";
import type { FinishedReason } from "../../core/domain/notification-settings.ts";
import {
  createTerminCalendar,
  TERMIN_CALENDAR_CONTENT_TYPE,
  toCalendarSlot,
} from "../calendar/termin-calendar.ts";
import {
  COLOR,
  Divider,
  Facts,
  Footer,
  Header,
  Layout,
  TextRow,
  Warning,
  logoAttachment,
  renderFooterText,
  renderHeaderText,
  type EmailLink,
} from "./email-parts.ts";

const CALENDAR_FILENAME = "terminanfrage.ics";

export type SurveyFinishedEmail = {
  reason: FinishedReason;
  overview: ResponseOverview;
  // The name of the court. Older Terminanfragen have none.
  court: string | null;
  terminUrl: string;
  organizerEmail: string;
};

// What the mail says, apart from layout: kept as plain strings so the text and HTML versions agree.
// Follows Figma node 2874:128446.
function summarize({ overview, court, terminUrl }: SurveyFinishedEmail) {
  const { aktenzeichen } = overview;
  return {
    subject: `Alle Verfahrensbeteiligten haben ihre Verfügbarkeiten angegeben. ${aktenzeichen}.`,
    heading: "Alle haben ihre Verfügbarkeiten angegeben.",
    body: "Wählen Sie jetzt einen Termin aus, um die blockierten Zeitfenster wieder freizugeben.",
    links: [{ label: "Zeitfenster überprüfen", url: terminUrl }] as EmailLink[],
    calendarHint:
      "Der Kalenderanhang aktualisiert Ihre Einträge: Abgesagte Zeitfenster sind als abgesagt markiert, die übrigen zeigen den noch möglichen Zeitraum und wer verfügbar ist.",
    court,
  };
}

type Summary = ReturnType<typeof summarize>;

function Content(email: SurveyFinishedEmail, summary: Summary) {
  return html`<tr>
    <td>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        $${Warning(summary)}
        $${Facts([
          ...(summary.court ? ([["Gericht", summary.court]] as const) : []),
          ["Aktenzeichen", email.overview.aktenzeichen],
        ])}
        $${TextRow({ children: html`${summary.calendarHint}`, padding: "0 0 32px 0", size: 18, color: COLOR.muted })}
        $${Divider("0 0 24px 0")} $${Footer()}
      </table>
    </td>
  </tr>`;
}

function renderText(email: SurveyFinishedEmail, summary: Summary) {
  return [
    ...renderHeaderText(),
    "",
    summary.heading,
    "",
    summary.body,
    "",
    ...summary.links.flatMap(({ label, url }) => [`${label}:`, url, ""]),
    ...(summary.court ? [`Gericht: ${summary.court}`] : []),
    `Aktenzeichen: ${email.overview.aktenzeichen}`,
    "",
    summary.calendarHint,
    "",
    "--",
    ...renderFooterText(),
    "",
  ].join("\n");
}

// Tells the judge that the Terminanfrage is finished: every invited guest answered, or no window is
// left for all of them. The calendar file brings the judge's entries up to date, as the mail about
// each answer does.
export function renderSurveyFinishedEmail(email: SurveyFinishedEmail) {
  const summary = summarize(email);
  const { overview, terminUrl, organizerEmail } = email;
  return {
    subject: summary.subject,
    text: renderText(email, summary),
    html: Layout(
      { subject: summary.subject, preheader: summary.body },
      html`$${Header()} $${Divider("0 0 40px 0")} $${Content(email, summary)}`,
    ),
    attachments: [
      logoAttachment(),
      {
        filename: CALENDAR_FILENAME,
        content: createTerminCalendar({
          aktenzeichen: overview.aktenzeichen,
          court: summary.court,
          terminUrl,
          organizerEmail,
          sequence: overview.calendarSequence,
          slots: overview.slots.map(toCalendarSlot),
        }),
        contentType: TERMIN_CALENDAR_CONTENT_TYPE,
      },
    ],
  };
}
