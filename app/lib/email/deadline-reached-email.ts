import html from "html-template-tag";

import { formatResponseDeadline } from "../../core/domain/time/format.ts";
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

// Follows Figma node 2509-212764.
const HEADING = "Das Rückmeldedatum liegt in der Vergangenheit.";
const BODY =
  "Es ist unwahrscheinlich, dass Verfahrensbeteiligte jetzt noch ihre Verfügbarkeiten angeben.";
const PREHEADER = `${BODY} Wählen Sie jetzt einen Termin aus, um die blockierten Zeitfenster für alle wieder freizugeben.`;
const LINK = "Zeitfenster überprüfen";

export type DeadlineReachedEmail = {
  aktenzeichen: string;
  // The name of the court. Older Terminanfragen have none.
  court: string | null;
  // The Rückmeldedatum, a Berlin day "YYYY-MM-DD", now over.
  responseDeadline: string;
  // Where the judge reviews the windows and chooses a Termin.
  selectUrl: string;
};

const subject = ({ aktenzeichen }: DeadlineReachedEmail) => `${HEADING} ${aktenzeichen}.`;

function facts({ aktenzeichen, court, responseDeadline }: DeadlineReachedEmail) {
  return [
    ...(court ? ([["Gericht", court]] as const) : []),
    ["Aktenzeichen", aktenzeichen],
    ["Rückmeldung spätestens am", formatResponseDeadline(responseDeadline)],
  ] as const;
}

function renderText(email: DeadlineReachedEmail) {
  return [
    ...renderHeaderText(),
    "",
    HEADING,
    "",
    BODY,
    "",
    `${LINK}:`,
    email.selectUrl,
    "",
    ...facts(email).map(([label, value]) => `${label}: ${value}`),
    "",
    "--",
    ...renderFooterText(),
    "",
  ].join("\n");
}

// Tells the judge, on the day after the Rückmeldedatum, that it is over and the windows can be
// reviewed to choose a Termin.
export function renderDeadlineReachedEmail(email: DeadlineReachedEmail) {
  return {
    subject: subject(email),
    text: renderText(email),
    html: Layout(
      { subject: subject(email), preheader: PREHEADER },
      html`$${Header()} $${Divider("0 0 40px 0")}
        <tr>
          <td>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              $${Warning({ heading: HEADING, body: BODY, links: [{ label: LINK, url: email.selectUrl }] })}
              $${Facts(facts(email))} $${Divider("8px 0 24px 0")} $${Footer()}
            </table>
          </td>
        </tr>`,
    ),
    attachments: [logoAttachment()],
  };
}
