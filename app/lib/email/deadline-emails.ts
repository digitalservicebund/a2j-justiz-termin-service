import html from "html-template-tag";

import { formatResponseDeadline } from "../../core/domain/time/format.ts";
import {
  Divider,
  Footer,
  Header,
  Layout,
  logoAttachment,
  renderFooterText,
  renderHeaderText,
} from "./email-parts.ts";
import { Fields, Warning, fieldsText, type NoticeField, type NoticeLink } from "./notice-parts.ts";

// The two mails about the Rückmeldedatum: the reminder to the guests on the deadline day (Figma
// node 2971:148263) and the note to the judge on the day after it (Figma node 2929:133901).

type Termin = {
  aktenzeichen: string;
  // The name of the court. Older Terminanfragen have none.
  court: string | null;
  // The Rückmeldedatum, a Berlin day "YYYY-MM-DD".
  responseDeadline: string;
};

export type DeadlineReminderEmail = Termin & { surveyUrl: string };
export type DeadlineReachedEmail = Termin & { terminUrl: string };

type Notice = {
  subject: string;
  preheader: string;
  heading: string;
  body: string | null;
  links: NoticeLink[];
  fields: NoticeField[];
};

const fieldsOf = ({ aktenzeichen, court, responseDeadline }: Termin): NoticeField[] => [
  ...(court ? [{ label: "Gericht", value: court }] : []),
  { label: "Aktenzeichen", value: aktenzeichen },
  { label: "Rückmeldung spätestens am", value: formatResponseDeadline(responseDeadline) },
];

function render(notice: Notice) {
  const text = [
    ...renderHeaderText(),
    "",
    notice.heading,
    "",
    ...(notice.body ? [notice.body, ""] : []),
    ...notice.links.flatMap(({ label, url }) => [`${label}:`, url, ""]),
    ...fieldsText(notice.fields),
    "",
    "--",
    ...renderFooterText(),
    "",
  ].join("\n");
  const content = html`<tr>
    <td>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        $${Warning(notice)} $${Fields(notice.fields)} $${Divider("8px 0 24px 0")} $${Footer()}
      </table>
    </td>
  </tr>`;
  return {
    subject: notice.subject,
    text,
    html: Layout(
      { subject: notice.subject, preheader: notice.preheader },
      html`$${Header()} $${Divider("0 0 40px 0")} $${content}`,
    ),
    attachments: [logoAttachment()],
  };
}

// Asks a guest who has not answered yet to give their availability on the last day.
export function renderDeadlineReminderEmail(email: DeadlineReminderEmail) {
  const fields = fieldsOf(email);
  return render({
    subject: "Teilen Sie spätestens noch heute Ihre Verfügbarkeiten.",
    preheader: `Rückmeldung spätestens am ${formatResponseDeadline(email.responseDeadline)}.`,
    heading: `Geben Sie spätestens noch heute Ihre Verfügbarkeiten an, damit ${email.court ? `das ${email.court}` : "das Gericht"} darauf Rücksicht nehmen kann.`,
    body: null,
    links: [{ label: "Verfügbarkeiten angeben", url: email.surveyUrl }],
    fields,
  });
}

// Tells the judge that the deadline is over while guests have still not answered.
export function renderDeadlineReachedEmail(email: DeadlineReachedEmail) {
  const body =
    "Es ist unwahrscheinlich, dass Verfahrensbeteiligte jetzt noch ihre Verfügbarkeiten angeben.";
  return render({
    subject: `Das Rückmeldedatum wurde erreicht. ${email.aktenzeichen}.`,
    preheader: `${body} Wählen Sie jetzt einen Termin aus, um die blockierten Zeitfenster für alle wieder freizugeben.`,
    heading: "Das Rückmeldedatum wurde erreicht.",
    body,
    links: [{ label: "Zeitfenster überprüfen", url: email.terminUrl }],
    fields: fieldsOf(email),
  });
}
