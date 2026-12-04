import html from "html-template-tag";

import type { ResponseOverview } from "../../core/domain/availability.ts";
import { courtName } from "../../core/domain/court/court.ts";
import type { FinishedReason } from "../../core/domain/notification-settings.ts";
import {
  createTerminCalendar,
  TERMIN_CALENDAR_CONTENT_TYPE,
  toCalendarSlot,
} from "../calendar/termin-calendar.ts";
import {
  COLOR,
  Divider,
  FONT,
  Footer,
  Header,
  Layout,
  TextRow,
  escaped,
  logoAttachment,
  renderFooterText,
  renderHeaderText,
  textStyle,
} from "./email-parts.ts";

const CALENDAR_FILENAME = "terminumfrage.ics";

// KERN's warning colours, written out because mail clients do not support CSS variables.
const WARNING = { border: "#d58100", background: "#ffe7b6", icon: "#925400" };

type Link = { label: string; url: string };

export type SurveyFinishedEmail = {
  reason: FinishedReason;
  overview: ResponseOverview;
  terminUrl: string;
  // Where the judge starts a new Terminumfrage.
  newTerminUrl: string;
  organizerEmail: string;
};

// What the mail says, apart from layout: kept as plain strings so the text and HTML versions agree.
// "all-answered" follows Figma node 2874:128446; "no-window" has no design yet.
function summarize({ reason, overview, terminUrl, newTerminUrl }: SurveyFinishedEmail) {
  const { aktenzeichen } = overview;
  const court = courtName(overview.courtCode);
  if (reason === "all-answered") {
    return {
      subject: `Alle Verfahrensbeteiligten haben ihre Verfügbarkeiten angegeben. ${aktenzeichen}.`,
      heading: "Alle haben ihre Verfügbarkeiten angegeben.",
      body: "Wählen Sie jetzt einen Termin aus, um die blockierten Zeitfenster wieder freizugeben.",
      links: [{ label: "Zeitfenster überprüfen", url: terminUrl }] as Link[],
      calendarHint:
        "Der Kalenderanhang aktualisiert Ihre Einträge: Abgesagte Zeitfenster sind als abgesagt markiert, die übrigen zeigen den noch möglichen Zeitraum und wer verfügbar ist.",
      court,
    };
  }
  return {
    subject: `Kein Zeitfenster passt allen Verfahrensbeteiligten. ${aktenzeichen}.`,
    heading: "Kein Zeitfenster passt.",
    body: "Es gibt kein Zeitfenster mehr, das allen Verfahrensbeteiligten passt. Die Terminumfrage ist beendet. Starten Sie eine neue Terminumfrage mit anderen Zeitfenstern.",
    links: [
      { label: "Termin öffnen", url: terminUrl },
      { label: "Neue Terminumfrage starten", url: newTerminUrl },
    ] as Link[],
    calendarHint: "Der Kalenderanhang sagt die vorgeschlagenen Zeitfenster in Ihrem Kalender ab.",
    court,
  };
}

type Summary = ReturnType<typeof summarize>;

function ArrowLink({ label, url }: Link) {
  return html`<tr>
    <td style="padding:8px 0 0 0;">
      <a
        href="$${escaped(url)}"
        style="color:${COLOR.action};text-decoration:none;font-family:${FONT};font-size:18px;line-height:24px;"
        ><span aria-hidden="true">&#8594;&nbsp;</span
        ><span
          style="text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:3px;"
          >${label}</span
        ></a
      >
    </td>
  </tr>`;
}

// The warning box of the design: a coloured heading with a warning sign over the text and links.
function Warning(summary: Summary) {
  return html`<tr>
    <td style="padding:0 0 40px 0;">
      <table
        role="presentation"
        width="100%"
        cellpadding="0"
        cellspacing="0"
        border="0"
        style="border:2px solid ${WARNING.border};border-collapse:separate;"
      >
        <tr>
          <td
            bgcolor="${WARNING.background}"
            style="background-color:${WARNING.background};padding:16px 16px 16px 16px;border-bottom:1px solid ${WARNING.border};"
          >
            <p style="$${textStyle(21, 28, COLOR.text, true)}">
              <span aria-hidden="true" style="color:${WARNING.icon};">&#9888;&#65038;&nbsp;</span
              >${summary.heading}
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 16px 16px 16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              $${TextRow({ children: html`${summary.body}`, padding: "0 0 8px 0", size: 18, color: COLOR.text })}
              $${summary.links.map(ArrowLink).join("")}
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>`;
}

// A label over its value, as the design shows the court and the Aktenzeichen.
function Field(label: string, value: string, width: string) {
  return html`<td class="stack" valign="top" width="${width}" style="padding:0 16px 24px 0;">
    <p style="$${textStyle(14, 20, COLOR.muted)}">${label}</p>
    <p style="padding-top:8px;$${textStyle(21, 28, COLOR.text, true)}">${value}</p>
  </td>`;
}

function Fields(summary: Summary, aktenzeichen: string) {
  const fields = [
    ...(summary.court ? [Field("Gericht", summary.court, "50%")] : []),
    Field("Aktenzeichen", aktenzeichen, summary.court ? "50%" : "100%"),
  ];
  return html`<tr>
    <td>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          $${fields.join("")}
        </tr>
      </table>
    </td>
  </tr>`;
}

function Content(email: SurveyFinishedEmail, summary: Summary) {
  return html`<tr>
    <td>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        $${Warning(summary)} $${Fields(summary, email.overview.aktenzeichen)}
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

// Tells the judge that the Terminumfrage is finished: every invited guest answered, or no window is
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
