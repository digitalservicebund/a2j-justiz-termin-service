import html from "html-template-tag";

import {
  formatResponseDeadline,
  formatResponseDeadlineDay,
} from "../../core/domain/time/format.ts";
import {
  Divider,
  Facts,
  Footer,
  Header,
  Layout,
  Warning,
  logoAttachment,
  renderFooterText,
  renderHeaderText,
} from "./email-parts.ts";

// Follows Figma node 2510-219038.
const SUBJECT = "Teilen Sie spätestens noch heute Ihre Verfügbarkeiten.";
const LINK = "Verfügbarkeiten angeben";

export type DeadlineReminderEmail = {
  aktenzeichen: string;
  // The name of the court. Older Terminanfragen have none.
  court: string | null;
  // The Rückmeldedatum, a Berlin day "YYYY-MM-DD": today.
  responseDeadline: string;
  // The guest's personal survey link.
  surveyUrl: string;
};

// "… damit das Court X darauf Rücksicht nehmen kann." Without a court, the court in general.
const heading = (court: string | null) =>
  `Geben Sie spätestens noch heute Ihre Verfügbarkeiten an, damit das ${court ?? "Gericht"} darauf Rücksicht nehmen kann.`;

function facts({ aktenzeichen, court, responseDeadline }: DeadlineReminderEmail) {
  return [
    ...(court ? ([["Gericht", court]] as const) : []),
    ["Aktenzeichen", aktenzeichen],
    ["Rückmeldung spätestens am", formatResponseDeadline(responseDeadline)],
  ] as const;
}

function renderText(email: DeadlineReminderEmail) {
  return [
    ...renderHeaderText(),
    "",
    heading(email.court),
    "",
    `${LINK}:`,
    email.surveyUrl,
    "",
    ...facts(email).map(([label, value]) => `${label}: ${value}`),
    "",
    "--",
    ...renderFooterText(),
    "",
  ].join("\n");
}

// Reminds a guest who has not answered yet, on the day of the Rückmeldedatum, with their personal
// survey link.
export function renderDeadlineReminderEmail(email: DeadlineReminderEmail) {
  const preheader = `Rückmeldung spätestens am ${formatResponseDeadlineDay(email.responseDeadline)}.`;
  return {
    subject: SUBJECT,
    text: renderText(email),
    html: Layout(
      { subject: SUBJECT, preheader },
      html`$${Header()} $${Divider("0 0 40px 0")}
        <tr>
          <td>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              $${Warning({ heading: heading(email.court), links: [{ label: LINK, url: email.surveyUrl }] })}
              $${Facts(facts(email))} $${Divider("8px 0 24px 0")} $${Footer()}
            </table>
          </td>
        </tr>`,
    ),
    attachments: [logoAttachment()],
  };
}
