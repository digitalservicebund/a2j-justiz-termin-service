import html from "html-template-tag";

import { formatInstant } from "../../core/domain/time/format.ts";
import type { TimeRange } from "../../core/domain/time/time-range.ts";
import { createGuestCalendar, TERMIN_CALENDAR_CONTENT_TYPE } from "../calendar/termin-calendar.ts";
import {
  COLOR,
  Divider,
  FONT,
  Footer,
  Header,
  Layout,
  TextRow,
  logoAttachment,
  renderFooterText,
  renderHeaderText,
  textStyle,
} from "./email-parts.ts";

const HINT = "Halten Sie sich den Termin unverbindlich bis zur Ladung frei.";
const ATTACHMENT_HINT =
  "Im Anhang dieser E-Mail finden Sie die Kalenderdatei, um den Termin direkt in Ihren Kalender zu übernehmen.";
export const TERMIN_SELECTED_CALENDAR_FILENAME = "termin.ics";

// KERN's success colours (turquois 600 and 050), written out for mail clients.
const SUCCESS = { border: "#007155", background: "#cdf2e4" };

export type TerminSelectedEmail = {
  aktenzeichen: string;
  // The name of the court. Older Terminanfragen have none.
  court: string | null;
  // The Termin the judge chose.
  termin: TimeRange;
  // For the UID of the calendar event: one event per guest and Terminanfrage.
  appointmentId: string;
  participantId: string;
};

const announcement = (court: string | null) =>
  `${court ?? "Das Gericht"} hat einen Termin ausgewählt.`;

// The green box at the top, after KERN's success alert: the heading in a tinted band, the hint
// below it.
function SuccessBox(title: string) {
  return html`<tr>
    <td style="padding:0 0 40px 0;">
      <table
        role="presentation"
        width="100%"
        cellpadding="0"
        cellspacing="0"
        border="0"
        style="border:2px solid ${SUCCESS.border};border-radius:4px;border-collapse:separate;"
      >
        <tr>
          <td
            bgcolor="${SUCCESS.background}"
            style="background-color:${SUCCESS.background};padding:16px 24px 16px 24px;border-bottom:1px solid ${SUCCESS.border};"
          >
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td valign="top" style="padding:4px 12px 0 0;">
                  <div
                    style="width:24px;height:24px;border-radius:12px;background-color:${SUCCESS.border};color:${COLOR.white};font-family:${FONT};font-size:16px;line-height:24px;text-align:center;font-weight:bold;"
                  >
                    &#10003;
                  </div>
                </td>
                <td style="$${textStyle(24, 32, COLOR.text, true)}">${title}</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 24px 16px 24px;$${textStyle(18, 24, COLOR.text)}">${HINT}</td>
        </tr>
      </table>
    </td>
  </tr>`;
}

function Field(label: string, value: string) {
  return html`<p style="$${textStyle(16, 24, COLOR.muted)}">${label}</p>
    <p style="padding:8px 0 0 0;$${textStyle(24, 32, COLOR.text, true)}">${value}</p>`;
}

function Fields({ court, aktenzeichen }: TerminSelectedEmail, termin: string) {
  return html`<tr>
      <td style="padding:0 0 24px 0;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr>
            $${
              court
                ? html`<td class="stack" valign="top" style="padding:0 40px 16px 0;">
                    $${Field("Gericht", court)}
                  </td>`
                : ""
            }
            <td class="stack" valign="top" style="padding:0 0 16px 0;">
              $${Field("Aktenzeichen", aktenzeichen)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:0 0 32px 0;">$${Field("Termin", termin)}</td>
    </tr>`;
}

function Content(email: TerminSelectedEmail, termin: string) {
  return html`<tr>
    <td>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        $${SuccessBox(announcement(email.court))} $${Fields(email, termin)}
        $${TextRow({ children: html`${ATTACHMENT_HINT}`, padding: "0 0 48px 0", size: 18, color: COLOR.text })}
        $${Divider("0 0 24px 0")} $${Footer()}
      </table>
    </td>
  </tr>`;
}

function renderText({ aktenzeichen, court }: TerminSelectedEmail, termin: string) {
  return [
    ...renderHeaderText(),
    "",
    announcement(court),
    HINT,
    "",
    ...(court ? [`Gericht: ${court}`] : []),
    `Aktenzeichen: ${aktenzeichen}`,
    `Termin: ${termin}`,
    "",
    ATTACHMENT_HINT,
    "",
    "--",
    ...renderFooterText(),
    "",
  ].join("\n");
}

// Tells a guest which Termin the judge chose, with the Termin as a calendar file. The mail has no
// link: the survey is closed once the Termin is chosen.
export function renderTerminSelectedEmail(email: TerminSelectedEmail) {
  const subject = `${announcement(email.court)} ${email.aktenzeichen}.`;
  const termin = formatInstant(email.termin.start);
  return {
    subject,
    text: renderText(email, termin),
    html: Layout(
      { subject, preheader: HINT },
      html`$${Header()} $${Divider("0 0 40px 0")} $${Content(email, termin)}`,
    ),
    attachments: [
      logoAttachment(),
      {
        filename: TERMIN_SELECTED_CALENDAR_FILENAME,
        content: createGuestCalendar({
          aktenzeichen: email.aktenzeichen,
          court: email.court,
          kind: "termin",
          events: [
            {
              uid: `termin-${email.appointmentId}-${email.participantId}`,
              start: email.termin.start,
              end: email.termin.end,
            },
          ],
        }),
        contentType: TERMIN_CALENDAR_CONTENT_TYPE,
      },
    ],
  };
}
